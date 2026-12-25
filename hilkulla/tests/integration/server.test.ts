/** A real server and real sockets: the whole game, what phones receive, and coming back. */
import { io, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomAvatar } from "../../shared/avatar.ts";
import { DEFAULT_SETTINGS, type HostView, type PlayerView, type SubmitReply } from "../../shared/protocol.ts";
import type { Content } from "../../server/core/content.ts";
import { createApp } from "../../server/src/app.ts";
import { loadContent } from "../../server/src/data-loader.ts";

const all = loadContent();
/** One known question, so the test knows which answers are right. */
const content: Content = { datasets: all.datasets, questions: all.questions.filter((q) => q.id === "area-classic") };
const logged: string[][] = [];

let app: Awaited<ReturnType<typeof createApp>>;
let url: string;
const sockets: Socket[] = [];

beforeAll(async () => {
  app = await createApp({
    content, port: 0, host: "127.0.0.1", log: (fields) => logged.push(fields),
    addresses: () => [{ address: "192.168.1.10", label: "test" }],
  });
  url = `http://127.0.0.1:${app.port}`;
});

afterAll(async () => {
  for (const s of sockets) s.disconnect();
  await app.close();
});

class Client {
  socket: Socket;
  /** Everything this client has been sent, as text. */
  received: string[] = [];
  view: any = null;
  private waiters: (() => void)[] = [];

  constructor(readonly token = Math.random().toString(36).slice(2).padEnd(24, "x")) {
    this.socket = io(url, { transports: ["websocket"], reconnection: false });
    sockets.push(this.socket);
    this.socket.onAny((event, payload) => {
      this.received.push(JSON.stringify([event, payload]));
      if (event === "host:view" || event === "player:view") this.view = payload;
      this.waiters.splice(0).forEach((w) => w());
    });
  }

  async call(event: string, payload: unknown = {}): Promise<any> {
    const ack = await this.socket.timeout(3000).emitWithAck(event, payload);
    this.received.push(JSON.stringify(["ack", event, ack]));
    return ack;
  }

  async until(predicate: (view: any) => boolean): Promise<any> {
    const deadline = Date.now() + 5000;
    while (!this.view || !predicate(this.view)) {
      if (Date.now() > deadline) throw new Error(`timeout; last view ${JSON.stringify(this.view)?.slice(0, 600)}`);
      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
        setTimeout(resolve, 100);
      });
    }
    return this.view;
  }

  submit = async (text: string): Promise<SubmitReply> =>
    (await this.call("player:submit", { round: this.view.question.id, text })).reply;
}

const avatar = randomAvatar(() => 0.3);

async function room(names: string[]) {
  const host = new Client();
  const created = await host.call("host:create");
  const players: Client[] = [];
  for (const name of names) {
    const p = new Client();
    expect((await p.call("player:join", { code: created.code, token: p.token, name, avatar })).ok).toBe(true);
    players.push(p);
  }
  await host.until((v: HostView) => v.players.length === names.length);
  // These tests start at the first question; the practice round has tests of its own.
  await command(host, { type: "settings", settings: { ...DEFAULT_SETTINGS, practice: false } });
  return { host, players, code: created.code as string, hostToken: created.hostToken as string };
}

const command = (host: Client, cmd: object) => host.call("host:command", cmd);

/** Starts the game and goes past the first topic, to the question. */
async function begin(host: Client) {
  await command(host, { type: "start" });
  await command(host, { type: "next" });
}

describe("a game over the network", () => {
  it("plays a round without leaking anything to the phones before the reveal", async () => {
    const { host, players: [a, b, c] } = await room(["Aino", "Bertta", "Cecilia"]);
    expect((await host.until((v: HostView) => v.phase === "lobby")).join.url).toContain("192.168.1.10");
    await begin(host);
    await command(host, { type: "next" });
    await a!.until((v: PlayerView) => v.phase === "answering");
    await b!.until((v: PlayerView) => v.phase === "answering");
    await c!.until((v: PlayerView) => v.phase === "answering");

    expect(await b!.submit("Japani")).toEqual({ kind: "accepted", name: "Japani" });
    expect(await c!.submit("Suomi")).toMatchObject({ kind: "rejected", name: "Suomi" });
    expect(await c!.submit("Egypti")).toEqual({ kind: "accepted", name: "Egypti" });
    expect(await a!.submit("Saska")).toMatchObject({ kind: "confirm" });

    const hostText = () => host.received.join("\n");
    // The host shows who has answered, not what.
    await host.until((v: HostView) => v.players.filter((p) => p.status === "done").length === 2);
    expect(hostText()).not.toContain("Japani");

    const forA = () => a!.received.join("\n");
    for (const secret of ["Japani", "Egypti", "Suomi", "377\u00a0930", "357\u00a0114", "Zimbabwe", "Venäjä"]) {
      expect(forA(), secret).not.toContain(secret);
    }

    const option = a!.view.answer.options[0];
    expect(option.name).toBe("Saksa");
    await a!.call("player:confirm", { round: a!.view.question.id, entityId: option.id });

    // Everyone is done: the reveal starts, and phones still know nothing until it is over.
    const reveal = await host.until((v: HostView) => v.phase === "reveal");
    expect(reveal.reveal.jumps.map((j: any) => j.name)).toEqual(["Egypti", "Japani", "Saksa"]);
    expect(reveal.reveal.rejected.map((r: any) => r.name)).toEqual(["Suomi"]);
    await a!.until((v: PlayerView) => v.phase === "reveal");
    expect(a!.view.result).toBeNull();
    for (const secret of ["Japani", "357\u00a0114", "Zimbabwe"]) expect(forA()).not.toContain(secret);

    await command(host, { type: "next" });
    const result = await a!.until((v: PlayerView) => v.result !== null);
    expect(result.result).toMatchObject({ name: "Saksa", value: "357\u00a0114\u00a0km²", difference: "+7\u00a0114\u00a0km²" });
    expect(result.result.breakdown.total).toBe(1200);
    expect(result.me.rank).toBe(1);

    await command(host, { type: "next" });
    const board = await host.until((v: HostView) => v.phase === "scoreboard");
    expect(board.standings.map((s: any) => s.name)).toEqual(["Aino", "Bertta", "Cecilia"]);
  });

  it("passes the crowd's claps to the host in bundles, and only during the reveal", async () => {
    const { host, players: [a, b] } = await room(["Aino", "Bertta"]);
    await begin(host);
    const heard = () => host.received.filter((m) => m.startsWith('["host:claps"')).map((m) => JSON.parse(m)[1]);
    a!.socket.emit("player:clap", { n: 3 });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(heard()).toEqual([]);

    await command(host, { type: "next" });
    await command(host, { type: "next" });
    await host.until((v: HostView) => v.phase === "reveal");
    const views = () => host.received.filter((m) => m.startsWith('["host:view"')).length;
    await new Promise((resolve) => setTimeout(resolve, 100));
    const before = views();
    a!.socket.emit("player:clap", { n: 3 });
    b!.socket.emit("player:clap", { n: 2 });
    a!.socket.emit("player:clap", { n: 999 }); // not a believable count
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(heard().reduce((sum, c) => sum + c.taps, 0)).toBe(5);
    expect(Math.max(...heard().map((c) => c.players))).toBe(2);
    // Clapping does not send the whole game state around.
    expect(views()).toBe(before);
    // A phone that hammers away is cut off.
    for (let i = 0; i < 100; i++) a!.socket.emit("player:clap", { n: 20 });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(heard().reduce((sum, c) => sum + c.taps, 0)).toBeLessThanOrEqual(5 + 6 * 20);
  });

  it("tells a phone its result when its jump has been seen, not before", async () => {
    const { host, players: [a, b] } = await room(["Aino", "Bertta"]);
    await begin(host);
    await command(host, { type: "next" });
    await a!.until((v: PlayerView) => v.phase === "answering");
    await b!.until((v: PlayerView) => v.phase === "answering");
    await a!.submit("Saksa");
    await b!.submit("Venäjä");
    await a!.until((v: PlayerView) => v.phase === "reveal");
    const started = Date.now();
    expect(a!.view.result).toBeNull();
    // Two jumps: Russia first, Germany last. Each phone hears on its own, without the host doing anything.
    await b!.until((v: PlayerView) => v.result !== null);
    const first = Date.now() - started;
    expect(a!.view.result).toBeNull();
    await a!.until((v: PlayerView) => v.result !== null);
    expect(Date.now() - started).toBeGreaterThan(first + 500);
    expect(a!.view.result).toMatchObject({ name: "Saksa", final: false });
  }, 20_000);

  it("gives a returning phone its place, points and the running phase", async () => {
    const { host, players: [a, b], code } = await room(["Aino", "Bertta"]);
    await begin(host);
    await command(host, { type: "next" });
    await a!.until((v: PlayerView) => v.phase === "answering");
    await a!.submit("Saksa");
    const id = a!.view.me.id;
    a!.socket.disconnect();
    await host.until((v: HostView) => v.players.some((p) => !p.connected));

    const again = new Client(a!.token);
    const ack = await again.call("player:join", { code, token: again.token, name: "Aino", avatar });
    expect(ack).toEqual({ ok: true, playerId: id });
    const view = await again.until((v: PlayerView) => v.phase === "answering");
    expect(view.answer).toMatchObject({ state: "accepted", accepted: "Saksa" });

    await b!.until((v: PlayerView) => v.phase === "answering");
    await b!.submit("Japani");
    await command(host, { type: "next" });
    const after = await again.until((v: PlayerView) => v.result !== null);
    expect(after.me.score).toBeGreaterThan(1000);
  });

  it("lets only the browser that made the room steer it", async () => {
    const { players: [a], code, hostToken } = await room(["Aino"]);
    expect(await a!.call("host:command", { type: "start" })).toEqual({ ok: false, error: "forbidden" });
    const stranger = new Client();
    expect((await stranger.call("host:resume", { code, hostToken: "x".repeat(32) })).ok).toBe(false);
    expect((await stranger.call("host:command", { type: "start" })).ok).toBe(false);
    const owner = new Client();
    expect((await owner.call("host:resume", { code, hostToken })).ok).toBe(true);
  });

  it("validates what arrives", async () => {
    const { host, code } = await room(["Aino"]);
    const p = new Client();
    expect((await p.call("player:join", { code, token: "short", name: "X", avatar })).error).toBe("invalid");
    expect((await p.call("player:join", { code, token: p.token, name: "   ", avatar })).error).toBe("invalid");
    expect((await p.call("player:join", { code, token: p.token, name: "Aino", avatar })).error).toBe("name-taken");
    expect((await p.call("player:join", { code: "ZZZZ", token: p.token, name: "Y", avatar })).error).toBe("not-found");
    expect((await host.call("host:command", { type: "nonsense" })).error).toBe("invalid");
  });

  it("keeps a kicked player out and logs unknown spellings", async () => {
    const { host, players: [a, b], code } = await room(["Aino", "Bertta"]);
    await begin(host);
    await command(host, { type: "next" });
    await a!.until((v: PlayerView) => v.phase === "answering");
    expect((await a!.submit("Qwertymaa")).kind).toBe("notFound");
    expect(logged.at(-1)).toEqual(["tuntematon", "countries", "area-classic", "Qwertymaa"]);
    await command(host, { type: "kick", playerId: b!.view.me.id });
    await host.until((v: HostView) => v.players.length === 1);
    expect((await b!.call("player:join", { code, token: b!.token, name: "Bertta", avatar })).error).toBe("kicked");

    await a!.submit("Saksa");
    await host.until((v: HostView) => v.phase === "reveal");
    await command(host, { type: "next" });
    const done = await host.until((v: HostView) => v.reveal?.done === true);
    expect(done.unrecognized).toEqual([]);
  });

  it("limits how fast one player can guess", async () => {
    const { host, players: [a] } = await room(["Aino", "Bertta"]);
    await begin(host);
    await command(host, { type: "next" });
    await a!.until((v: PlayerView) => v.phase === "answering");
    const replies = [];
    for (let i = 0; i < 12; i++) replies.push(await a!.call("player:submit", { round: a!.view.question.id, text: `zzz${i}` }));
    expect(replies.some((r) => r.error === "rate")).toBe(true);
  });
});
