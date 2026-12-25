/** One game room: the pure game plus sockets, timers and identities. */
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Socket } from "socket.io";
import type { Avatar } from "../../shared/avatar.ts";
import type { Claps, HostCommand, SubmitReply } from "../../shared/protocol.ts";
import type { Content } from "../core/content.ts";
import * as G from "../core/game.ts";
import { fold, normalize } from "../core/normalize.ts";
import { nextResultAt } from "../core/order.ts";
import { hostView, playerView, type RoomInfo } from "../core/views.ts";
import type { LanAddress } from "./network.ts";
import { Bucket } from "./rate-limit.ts";
import type { LogLine } from "./unrecognized-log.ts";

export interface RoomDeps {
  content: Content;
  log: LogLine;
  publicUrl: string | null;
  /** The port phones connect to (the Vite port during development). */
  joinPort: () => number;
  addresses: () => LanAddress[];
}

/** Claps are gathered for this long before the host hears of them. */
const CLAP_BATCH_MS = 150;

export type JoinResult =
  | { ok: true; playerId: string }
  | { ok: false; error: "full" | "name-taken" | "kicked" };

const sameToken = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class Room {
  readonly hostToken = randomBytes(24).toString("base64url");
  readonly game = G.createGame(randomBytes(4).readUInt32LE());
  private address: string | null = null;
  private readonly hosts = new Set<Socket>();
  private readonly sockets = new Map<string, Socket>();
  private readonly tokens = new Map<string, string>();
  private readonly banned = new Set<string>();
  private readonly submitLimits = new Map<string, Bucket>();
  private readonly clapLimits = new Map<string, Bucket>();
  private readonly clappers = new Set<string>();
  private taps = 0;
  private clapTimer: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;
  private resultTimer: NodeJS.Timeout | undefined;
  private flushQueued = false;
  private closed = false;
  /** When the last socket left; null while somebody is there. */
  emptySince: number | null = Date.now();

  constructor(
    readonly code: string,
    private readonly deps: RoomDeps,
  ) {}

  isHost(token: string): boolean {
    return sameToken(token, this.hostToken);
  }

  addHost(socket: Socket) {
    this.hosts.add(socket);
    this.emptySince = null;
    this.changed();
  }

  join(socket: Socket, token: string, name: string, avatar: Avatar): JoinResult {
    if (this.banned.has(token)) return { ok: false, error: "kicked" };
    let playerId = this.tokens.get(token);
    if (playerId && this.game.players.has(playerId)) {
      // Coming back: same place, same points. The newest connection wins.
      G.updateProfile(this.game, playerId, name, avatar);
      const old = this.sockets.get(playerId);
      if (old && old !== socket) old.emit("player:gone", { reason: "replaced" });
      G.setConnected(this.game, this.deps.content, playerId, true, Date.now());
    } else {
      playerId = `p${randomBytes(6).toString("base64url")}`;
      const added = G.addPlayer(this.game, playerId, name, avatar);
      if (added !== "ok") return { ok: false, error: added };
      this.tokens.set(token, playerId);
    }
    this.sockets.set(playerId, socket);
    this.emptySince = null;
    this.changed();
    return { ok: true, playerId };
  }

  disconnect(socket: Socket, playerId: string | undefined) {
    this.hosts.delete(socket);
    if (playerId && this.sockets.get(playerId) === socket) {
      this.sockets.delete(playerId);
      G.setConnected(this.game, this.deps.content, playerId, false, Date.now());
    }
    if (this.hosts.size === 0 && this.sockets.size === 0) this.emptySince = Date.now();
    this.changed();
  }

  profile(playerId: string, name: string, avatar: Avatar) {
    const result = G.updateProfile(this.game, playerId, name, avatar);
    this.changed();
    return result;
  }

  leave(playerId: string) {
    this.forget(playerId);
    this.changed();
  }

  private forget(playerId: string) {
    G.removePlayer(this.game, this.deps.content, playerId, Date.now());
    this.sockets.delete(playerId);
    for (const [token, id] of this.tokens) if (id === playerId) this.tokens.delete(token);
  }

  private mayAnswer(playerId: string): boolean {
    let bucket = this.submitLimits.get(playerId);
    if (!bucket) this.submitLimits.set(playerId, (bucket = new Bucket(8, 2)));
    return bucket.take();
  }

  chooseTopic(playerId: string, category: string): boolean {
    const chosen = G.chooseTopic(this.game, playerId, category, Date.now());
    if (chosen) this.changed();
    return chosen;
  }

  golden(playerId: string, on: boolean): boolean {
    if (!this.mayAnswer(playerId)) return false;
    const done = G.setGolden(this.game, playerId, on);
    if (done) this.changed();
    return done;
  }

  submit(playerId: string, round: number, text: string): SubmitReply | "rate" {
    if (!this.mayAnswer(playerId)) return "rate";
    const reply = G.submit(this.game, this.deps.content, playerId, round, text, Date.now());
    if (reply.kind === "notFound") this.note("tuntematon", text);
    if (reply.kind === "otherDataset") this.note("toisessa aineistossa", text);
    this.changed();
    return reply;
  }

  confirm(playerId: string, round: number, entityId: string | null): SubmitReply | "rate" {
    if (!this.mayAnswer(playerId)) return "rate";
    const text = this.game.round?.answers.get(playerId)?.pending?.text;
    const reply = G.confirm(this.game, this.deps.content, playerId, round, entityId, Date.now());
    if (reply.kind === "declined" && text) this.note("hylätty ehdotus", text);
    this.changed();
    return reply;
  }

  /** Claps travel on their own, not with the game state: there can be two hundred a second. */
  clap(playerId: string, n: number) {
    // Those who have dropped out of the raise contest sit in the stand while the others answer.
    const contender = this.game.phase === "answering" ? this.game.round?.raise?.contenders.get(playerId) : undefined;
    if (this.game.phase !== "reveal" && !(contender && contender.outAt !== null)) return;
    let bucket = this.clapLimits.get(playerId);
    if (!bucket) this.clapLimits.set(playerId, (bucket = new Bucket(5, 4)));
    if (!bucket.take()) return;
    this.taps += n;
    this.clappers.add(playerId);
    this.clapTimer ??= setTimeout(() => {
      const claps: Claps = { taps: this.taps, players: this.clappers.size };
      this.taps = 0;
      this.clappers.clear();
      this.clapTimer = undefined;
      for (const socket of this.hosts) socket.emit("host:claps", claps);
    }, CLAP_BATCH_MS);
  }

  private note(kind: string, text: string) {
    const question = this.game.round?.question;
    if (question) this.deps.log([kind, question.dataset, question.id, text]);
  }

  /** Name search for the host when matching an unrecognised answer by hand. */
  search(query: string): { id: string; name: string }[] {
    const round = this.game.round;
    if (this.game.phase !== "reveal" || !round) return [];
    const key = fold(normalize(query));
    if (!key) return [];
    const hits: { id: string; name: string; rank: number }[] = [];
    for (const e of this.deps.content.datasets.get(round.question.dataset)!.dataset.entities) {
      let rank = 9;
      for (const spelling of [e.name, ...e.aliases, ...(e.also ?? [])]) {
        const s = fold(normalize(spelling));
        if (s.startsWith(key)) rank = Math.min(rank, 0);
        else if (s.includes(key)) rank = Math.min(rank, 1);
      }
      if (rank < 9) hits.push({ id: e.id, name: e.name, rank });
    }
    return hits
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "fi"))
      .slice(0, 8)
      .map(({ id, name }) => ({ id, name }));
  }

  command(cmd: HostCommand) {
    const { game } = this;
    const { content } = this.deps;
    const now = Date.now();
    switch (cmd.type) {
      case "start": G.start(game, content, now); break;
      case "next": G.next(game, content, now); break;
      case "pause": G.pause(game, now); break;
      case "resume": G.resume(game, now); break;
      case "extend": G.extend(game); break;
      case "skip": G.skip(game, content, now); break;
      case "toLobby": G.toLobby(game); break;
      case "settings": if (game.phase === "lobby") game.settings = cmd.settings; break;
      case "address":
        if (this.deps.addresses().some((a) => a.address === cmd.address)) this.address = cmd.address;
        break;
      case "kick": {
        const socket = this.sockets.get(cmd.playerId);
        for (const [token, id] of this.tokens) if (id === cmd.playerId) this.banned.add(token);
        this.forget(cmd.playerId);
        socket?.emit("player:gone", { reason: "kicked" });
        break;
      }
      case "merge": {
        const item = game.round?.unrecognized.find((u) => u.id === cmd.unrecognizedId);
        if (G.merge(game, content, cmd.unrecognizedId, cmd.entityId) && item) {
          this.note("yhdistetty", `${item.text} -> ${cmd.entityId}`);
        }
        break;
      }
    }
    this.changed();
  }

  private info(): RoomInfo {
    const { publicUrl } = this.deps;
    const addresses = publicUrl ? [] : this.deps.addresses();
    const address = publicUrl ? null : (addresses.find((a) => a.address === this.address) ?? addresses[0])?.address ?? null;
    const base = publicUrl ?? `http://${address ?? "localhost"}:${this.deps.joinPort()}`;
    return {
      code: this.code,
      now: Date.now(),
      join: { url: `${base.replace(/\/+$/, "")}/liity/${this.code}`, addresses, address },
    };
  }

  /** Re-arms the phase timer and tells everyone, once per tick of the event loop. */
  private changed() {
    if (this.closed) return;
    clearTimeout(this.timer);
    const { deadline } = this.game;
    if (deadline !== null) {
      this.timer = setTimeout(() => {
        G.tick(this.game, this.deps.content, Date.now());
        this.changed();
      }, Math.max(0, deadline - Date.now()) + 5);
    }
    this.armResults();
    if (this.flushQueued) return;
    this.flushQueued = true;
    setImmediate(() => this.flush());
  }

  /** Tells the phones again when the next jumper's own result may be shown to them. */
  private armResults() {
    clearTimeout(this.resultTimer);
    const at = nextResultAt(this.game, this.deps.content, Date.now());
    if (at === null) return;
    this.resultTimer = setTimeout(() => {
      this.flushPlayers(this.info());
      this.armResults();
    }, Math.max(0, at - Date.now()) + 5);
  }

  private flush() {
    this.flushQueued = false;
    if (this.closed) return;
    const room = this.info();
    if (this.hosts.size > 0) {
      const view = hostView(this.game, this.deps.content, room);
      for (const socket of this.hosts) socket.emit("host:view", view);
    }
    this.flushPlayers(room);
  }

  private flushPlayers(room: RoomInfo) {
    for (const [playerId, socket] of this.sockets) {
      const view = playerView(this.game, this.deps.content, playerId, room);
      if (view) socket.emit("player:view", view);
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearTimeout(this.resultTimer);
    clearTimeout(this.clapTimer);
    for (const socket of [...this.hosts, ...this.sockets.values()]) socket.emit("player:gone", { reason: "closed" });
  }
}
