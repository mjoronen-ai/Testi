/**
 * npm run bots -- 30            load test: own server, 30 bots, a ten-round game, timings
 * npm run bots -- 30 ABCD       30 bots join room ABCD on a running server and play along
 * npm run bots -- 30 ABCD --url http://192.168.1.10:3000
 */
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { io } from "socket.io-client";
import { raiseRoundFor } from "../server/core/raise.ts";
import { createApp } from "../server/src/app.ts";
import { loadContent } from "../server/src/data-loader.ts";
import type { HostView, PlayerView } from "../shared/protocol.ts";
import { Bot, botName, sleep } from "./bot.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { url: { type: "string", default: "http://localhost:3000" } },
});
const count = Math.min(50, Math.max(1, Number(positionals[0]) || 30));
const code = positionals[1]?.toUpperCase();
const content = loadContent();
/** Long enough to have a raise contest in the middle. */
const ROUNDS = 10;

/** Any entity of the asked kind; some will clear the bar and some will not. */
function guess(view: PlayerView): string {
  const dataset = [...content.datasets.values()].find((d) => d.dataset.name === view.question?.dataset)?.dataset;
  const entities = dataset?.entities ?? [];
  const known = entities.filter((e) => e.familiarity > 1);
  const pool = known.length > 10 ? known : entities;
  return pool[Math.floor(Math.random() * pool.length)]?.name ?? "Saksa";
}

/** Answers every question after a moment, retrying once or twice when rejected. */
function play(bot: Bot, delayMs: () => number, timings: number[]) {
  let answered = -1;
  bot.onView = async (view) => {
    bot.handleTopic(view);
    const round = view.question?.id;
    // Who has dropped out of the raise contest has nothing to answer.
    if (view.phase !== "answering" || !view.answer || round === undefined || round === answered) return;
    answered = round;
    await sleep(delayMs());
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = performance.now();
      const reply = await bot.submit(guess(view)).catch(() => null);
      timings.push(performance.now() - before);
      if (reply?.kind !== "rejected" && reply?.kind !== "used") break;
      await sleep(300 + Math.random() * 500);
    }
  };
}

const percentile = (list: number[], p: number) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
};
const ms = (value: number) => `${value.toFixed(1)} ms`;

async function join(url: string, room: string, timings: number[], delayMs: () => number) {
  const bots: Bot[] = [];
  for (let i = 0; i < count; i++) {
    const bot = new Bot(url, `${botName(i)}${code ? " (bot)" : ""}`.slice(0, 16));
    play(bot, delayMs, timings);
    await bot.join(room);
    bots.push(bot);
  }
  return bots;
}

async function joinRunningGame(room: string) {
  const bots = await join(values.url, room, [], () => 1500 + Math.random() * 8000);
  console.log(`${bots.length} bottia mukana huoneessa ${room}. Lopeta painamalla Ctrl+C.`);
  await new Promise<void>((resolve) => process.once("SIGINT", resolve));
  for (const bot of bots) bot.close();
}

async function loadTest() {
  const app = await createApp({ content, port: 0, host: "127.0.0.1", log: () => {} });
  const url = `http://127.0.0.1:${app.port}`;
  const host = io(url, { transports: ["websocket"] });
  let view = null as HostView | null;
  let messages = 0;
  host.on("host:view", (next: HostView) => {
    view = next;
    messages++;
  });
  const call = (event: string, payload: unknown = {}) => host.timeout(5000).emitWithAck(event, payload);
  const until = async (ready: (v: HostView) => boolean, what: string) => {
    const deadline = Date.now() + 15_000;
    while (!view || !ready(view)) {
      if (Date.now() > deadline) throw new Error(`Aikakatkaisu: ${what}`);
      await sleep(5);
    }
    return view;
  };
  const command = (cmd: object) => call("host:command", cmd);

  // The event loop's lag tells whether the server (same process) is keeping up.
  const lag: number[] = [];
  let last = performance.now();
  const probe = setInterval(() => {
    const now = performance.now();
    lag.push(Math.max(0, now - last - 20));
    last = now;
  }, 20);

  const created = await call("host:create");
  const timings: number[] = [];
  const joinStart = performance.now();
  const bots = await join(url, created.code, timings, () => Math.random() * 1500);
  await until((v) => v.players.length === count, "liittyminen");
  console.log(`${count} bottia liittyi ${ms(performance.now() - joinStart)} aikana.`);

  await command({
    type: "settings",
    settings: { rounds: ROUNDS, answerSeconds: 20, difficulty: "mixed", categories: [], doubleLast: true, practice: false },
  });
  await command({ type: "start" });
  const phaseChange: number[] = [];

  /** The raise contest: heights until the last one, or until every bot has dropped out. */
  async function contest(round: number) {
    await until((v) => v.phase === "question" && v.raise !== null, "korotuskisa");
    await command({ type: "next" });
    let heights = 0;
    while (view!.phase !== "scoreboard") {
      await until((v) => v.phase === "answering" && v.raise!.level === heights, `rima ${heights + 1}`);
      await Promise.race([until((v) => v.phase === "reveal", "hypyt").catch(() => {}), sleep(5000)]);
      if (view!.phase === "answering") await command({ type: "next" });
      await until((v) => v.phase === "reveal", "hypyt");
      const stops = bots.map((bot) => bot.clapAlong());
      await sleep(1000);
      stops.forEach((stop) => stop());
      await command({ type: "next" });
      heights++;
      await until((v) => v.phase === "scoreboard" || (v.phase === "answering" && v.raise!.level === heights), "seuraava rima");
    }
    console.log(`Kierros ${round}/${ROUNDS} valmis (korotuskisa, ${heights} rimaa).`);
  }

  for (let round = 1; round <= ROUNDS; round++) {
    if (round === raiseRoundFor(ROUNDS)) {
      await contest(round);
      await command({ type: "next" });
      continue;
    }
    // Give the bots a moment with the topic, then go on to the question.
    await until((v) => v.phase === "topic", `aihe ${round}`);
    await sleep(500);
    if (view!.topic?.category === null) await command({ type: "next" });
    await until((v) => v.topic?.category != null, "aihe näkyvissä");
    await sleep(500);
    await command({ type: "next" });
    await until((v) => v.phase === "question" && v.question?.number === round, `kysymys ${round}`);
    const before = performance.now();
    await command({ type: "next" });
    await until((v) => v.phase === "answering", "vastausaika");
    while (bots.some((b) => b.view?.phase !== "answering")) await sleep(2);
    phaseChange.push(performance.now() - before);
    // Bots that used up their tries keep the round open; give the others time, then end it.
    await Promise.race([until((v) => v.phase === "reveal", "paljastus").catch(() => {}), sleep(5000)]);
    if (view!.phase === "answering") await command({ type: "next" });
    await until((v) => v.phase === "reveal", "paljastus");
    // Everybody claps for a moment: that must not slow anything else down.
    const stops = bots.map((bot) => bot.clapAlong());
    await sleep(1000);
    stops.forEach((stop) => stop());
    await command({ type: "next" }); // to the end of the show
    await command({ type: "next" });
    await until((v) => v.phase === "scoreboard", "tilanne");
    console.log(`Kierros ${round}/${ROUNDS} valmis.`);
    await command({ type: "next" });
  }
  await until((v) => v.phase === "podium", "palkintokoroke");
  clearInterval(probe);

  console.log(`\nVastauksia ${timings.length}, isännälle ${messages} tilapäivitystä.`);
  console.log(`Vastauksen kuittaus:       mediaani ${ms(percentile(timings, 0.5))}, 95 % ${ms(percentile(timings, 0.95))}, pisin ${ms(percentile(timings, 1))}`);
  console.log(`Vaiheenvaihto kaikille:    pisin ${ms(percentile(phaseChange, 1))}`);
  console.log(`Palvelimen viive (silmukka): 95 % ${ms(percentile(lag, 0.95))}, pisin ${ms(percentile(lag, 1))}`);
  const smooth = percentile(timings, 0.95) < 200 && percentile(phaseChange, 1) < 500 && timings.length >= count * (ROUNDS - 1);
  console.log(smooth ? "\nPeli pysyi sulavana." : "\nPeli EI pysynyt sulavana.");

  for (const bot of bots) bot.close();
  host.disconnect();
  await app.close();
  if (!smooth) process.exitCode = 1;
}

if (code) await joinRunningGame(code);
else await loadTest();
process.exit(process.exitCode ?? 0);
