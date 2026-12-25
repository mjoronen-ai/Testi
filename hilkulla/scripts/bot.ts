/** A headless player for the load test and the screenshots. */
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { randomAvatar, type Avatar } from "../shared/avatar.ts";
import type { PlayerView, SubmitReply } from "../shared/protocol.ts";

export class Bot {
  readonly socket: Socket;
  readonly token = randomBytes(18).toString("base64url");
  readonly name: string;
  readonly avatar: Avatar;
  view: PlayerView | null = null;
  onView: ((view: PlayerView) => void) | null = null;

  constructor(url: string, name: string, avatar: Avatar = randomAvatar(Math.random)) {
    this.name = name;
    this.avatar = avatar;
    this.socket = io(url, { transports: ["websocket"] });
    this.socket.on("player:view", (view: PlayerView) => {
      this.view = view;
      this.onView?.(view);
    });
  }

  private async call(event: string, payload: unknown): Promise<any> {
    return this.socket.timeout(5000).emitWithAck(event, payload);
  }

  async join(code: string): Promise<void> {
    const ack = await this.call("player:join", { code, token: this.token, name: this.name, avatar: this.avatar });
    if (!ack.ok) throw new Error(`${this.name}: liittyminen epäonnistui (${ack.error})`);
  }

  async submit(text: string): Promise<SubmitReply | null> {
    const round = this.view?.question?.id;
    if (round === undefined) return null;
    const ack = await this.call("player:submit", { round, text });
    return ack.ok ? (ack.reply as SubmitReply) : null;
  }

  private topicSeen = "";

  /** Picks a topic when it is this bot's turn, and calls the golden jump now and then. */
  handleTopic(view: PlayerView, goldenChance = 0.15) {
    const { topic } = view;
    if (!topic) return;
    const step = `${topic.number} ${topic.category ?? "?"}`;
    if (step === this.topicSeen) return;
    this.topicSeen = step;
    if (topic.options) void this.call("player:topic", { category: topic.options[0] }).catch(() => {});
    else if (topic.golden === "open" && Math.random() < goldenChance) this.golden(true);
  }

  golden(on: boolean) {
    void this.call("player:golden", { on }).catch(() => {});
  }

  /** Claps a few times a second until told to stop. */
  clapAlong(): () => void {
    const id = setInterval(() => this.socket.emit("player:clap", { n: 1 + Math.floor(Math.random() * 3) }), 280);
    return () => clearInterval(id);
  }

  close() {
    this.socket.disconnect();
  }
}

const NAMES = [
  "Aino", "Eero", "Helmi", "Leo", "Venla", "Onni", "Sofia", "Elias", "Lilja", "Väinö", "Isla", "Oliver",
  "Aada", "Noel", "Olivia", "Eino", "Pihla", "Toivo", "Kerttu", "Aatos", "Ellen", "Vilho", "Hilla", "Otso",
  "Linnea", "Arttu", "Siiri", "Joona", "Emma", "Niilo", "Iida", "Aleksi", "Sanni", "Rasmus", "Minea", "Paavo",
  "Jenni", "Santeri", "Kaisla", "Mikael", "Nelli", "Veeti", "Ronja", "Lauri", "Tuulia", "Oskari", "Saana",
  "Matias", "Alisa", "Kasper",
];

export const botName = (i: number) => NAMES[i % NAMES.length]! + (i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : "");

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
