/** Screenshots of every phase on the host (1920×1080) and on a phone (390×844). */
import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { createApp } from "../server/src/app.ts";
import { loadContent } from "../server/src/data-loader.ts";
import { rootDir } from "../server/src/paths.ts";
import { pastTopic } from "../tests/e2e/helpers.ts";
import { revealTimeline, SUSPENSE_MS } from "../shared/reveal.ts";
import { Bot, botName, sleep } from "./bot.ts";

const root = rootDir();
const out = path.join(root, "screenshots");
const all = loadContent();

async function server(questionId: string, thresholds: number[]) {
  const question = all.questions.find((q) => q.id === questionId)!;
  const app = await createApp({
    content: { datasets: all.datasets, questions: [{ ...question, thresholds }] },
    port: 0, host: "127.0.0.1", clientDir: path.join(root, "dist/client"), log: () => {},
    addresses: () => [{ address: "192.168.1.23", label: "Wi-Fi" }],
  });
  return { app, url: `http://127.0.0.1:${app.port}` };
}

async function openHost(browser: Browser, url: string) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error("host:", e.message));
  page.on("console", (m) => m.type() === "error" && console.error("host:", m.text()));
  await page.goto(url);
  const code = (await page.getByTestId("room-code").textContent())!.trim();
  return { page, code };
}

async function openPhone(browser: Browser, url: string, code: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on("pageerror", (e) => console.error("phone:", e.message));
  page.on("console", (m) => m.type() === "error" && console.error("phone:", m.text()));
  await page.goto(`${url}/liity/${code}`);
  return page;
}

async function shot(page: Page, name: string) {
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  console.log(name);
}

const next = (host: Page) => host.keyboard.press("Space");

async function answer(phone: Page, text: string) {
  await phone.getByLabel("Vastauksesi").fill(text);
  await phone.getByRole("button", { name: "Lähetä" }).click();
}

async function joinBots(url: string, code: string, count: number, from = 0) {
  const bots = Array.from({ length: count }, (_, i) => new Bot(url, botName(from + i)));
  for (const bot of bots) await bot.join(code);
  return bots;
}

/** Waits for moments in the reveal, counted from when it appeared. */
function revealClock(rejected: number, groups: number) {
  const timeline = revealTimeline(rejected, groups);
  const start = Date.now();
  const at = async (ms: number) => sleep(Math.max(0, start + ms - Date.now()));
  return { timeline, at };
}

async function showDone(host: Page) {
  await host.getByText("Paras mahdollinen").waitFor();
  await sleep(700);
}

/** The tutorial, the practice round and what only a reveal shows. */
async function lesson(host: Page, phone: Page, bots: Bot[]) {
  await host.getByRole("heading", { name: "Näin hypätään" }).waitFor();
  await sleep(6000);
  await shot(host, "40-host-intro-far");
  await shot(phone, "41-phone-intro");
  await sleep(10_000);
  await shot(host, "42-host-intro-knock");
  await next(host);
  await host.getByText("Harjoituskierros").first().waitFor();
  await sleep(300);
  await shot(host, "43-host-practice-question");
  await next(host);
  await phone.getByLabel("Vastauksesi").waitFor();
  const answers = ["Saksa", "Japani", "Japani", "Brasilia", "Egypti", "Venäjä", "Norja"];
  for (const [i, bot] of bots.entries()) await bot.submit(answers[i]!);
  await answer(phone, "Suomi");
  await phone.getByRole("alert").waitFor();
  await next(host);
  await host.locator(".reveal").waitFor();
  await sleep(1200);
  await shot(phone, "44-phone-clap");
  const stop = bots.map((bot) => bot.clapAlong());
  await sleep(2600);
  await shot(host, "45-host-practice-reveal");
  await shot(phone, "46-phone-practice-result-early");
  stop.forEach((s) => s());
  await next(host);
  await sleep(4600);
  await shot(host, "47-host-line");
  await shot(phone, "48-phone-practice-result");
  await next(host);
}

/** Turns the lesson off, where a screenshot is of something else. */
const noLesson = (host: Page) => host.getByRole("button", { name: "Harjoitushyppy" }).click();

async function fullGame(browser: Browser) {
  const { app, url } = await server("area-classic", [350000]);
  const { page: host, code } = await openHost(browser, url);
  await shot(host, "01-host-lobby-empty");

  const phone = await openPhone(browser, url, code);
  await phone.getByLabel("Nimesi").fill("Miina");
  await shot(phone, "02-phone-join");
  await phone.getByRole("button", { name: "Muokkaa hahmoa" }).click();
  await shot(phone, "03-phone-editor");
  await phone.getByRole("button", { name: "Tallenna" }).click();
  await phone.getByRole("button", { name: "Mukaan", exact: true }).click();
  await phone.getByText("Olet mukana!").waitFor();
  await shot(phone, "04-phone-lobby");

  const bots = await joinBots(url, code, 7);
  await host.getByText("8 pelaajaa").waitFor();
  await shot(host, "05-host-lobby");

  await host.getByRole("button", { name: "5", exact: true }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();
  await lesson(host, phone, bots);
  await pastTopic(host);
  await sleep(600);
  await shot(host, "06-host-question");
  await shot(phone, "07-phone-question");

  await phone.getByLabel("Vastauksesi").waitFor();
  const answers = ["Saksa", "Japani", "Japani", "Brasilia", "Egypti", "Venäjä", "Norja"];
  for (const [i, bot] of bots.slice(0, 5).entries()) await bot.submit(answers[i]!);
  await bots[6]!.submit("Norja");
  await sleep(500);
  await shot(host, "08-host-answering");
  await shot(phone, "09-phone-answering");

  await phone.getByLabel("Vastauksesi").click();
  await phone.setViewportSize({ width: 390, height: 480 });
  await answer(phone, "Suomi");
  await phone.getByRole("alert").waitFor();
  await shot(phone, "10-phone-rejected-keyboard");
  await answer(phone, "Ranka");
  await phone.getByText("Tarkoititko").waitFor();
  await shot(phone, "11-phone-confirm-keyboard");
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.getByRole("button", { name: "Ranska" }).click();
  await phone.getByText("Ranska hyväksyttiin!").waitFor();
  await shot(phone, "12-phone-accepted");

  await bots[5]!.submit("Ruotsi");
  await bots[6]!.submit("Jemen");

  await host.locator(".reveal").waitFor();
  // rejected: Norja, Ruotsi, Suomi ...; groups: the accepted values.
  const { timeline, at } = revealClock(2, 7);
  await at(timeline.rejectAt[0]! + 560);
  await shot(host, "13-host-reveal-knock");
  await shot(phone, "14-phone-reveal-watch");
  await at(timeline.jumpAt[1]! + 520);
  await shot(host, "15-host-reveal-jump");
  await at(timeline.jumpAt.at(-1)! - SUSPENSE_MS / 2);
  await shot(host, "16-host-reveal-suspense");
  await showDone(host);
  await shot(host, "17-host-reveal-done");
  await shot(phone, "18-phone-result");

  await next(host);
  await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  await sleep(300);
  await shot(host, "19-host-scoreboard");
  await shot(phone, "20-phone-scoreboard");

  for (let round = 2; round <= 5; round++) {
    await next(host);
    await pastTopic(host);
    await next(host);
    await phone.getByLabel("Vastauksesi").waitFor();
    // Only answers that clear the bar, so that everyone is done and the reveal starts.
    const cleared = ["Saksa", "Japani", "Brasilia", "Egypti", "Venäjä", "Kanada", "Kiina"];
    for (const [i, bot] of bots.entries()) await bot.submit(cleared[(i + round) % cleared.length]!);
    await answer(phone, "Saksa");
    await host.locator(".reveal").waitFor();
    await next(host);
    await host.getByText("Paras mahdollinen").waitFor();
    await next(host);
    await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  }
  await next(host);
  await host.getByRole("heading", { name: "Palkintokoroke" }).waitFor();
  await sleep(800);
  await shot(host, "21-host-podium");
  await shot(phone, "22-phone-podium");

  for (const bot of bots) bot.close();
  await phone.context().close();
  await host.context().close();
  await app.close();
}

async function limbo(browser: Browser) {
  const { app, url } = await server("area-max", [50000]);
  const { page: host, code } = await openHost(browser, url);
  const bots = await joinBots(url, code, 5);
  await noLesson(host);
  await host.getByRole("button", { name: "Aloita peli" }).click();
  await pastTopic(host);
  await next(host);
  await sleep(400);
  const answers = ["Slovakia", "Malta", "Latvia", "Monaco", "Slovakia"];
  for (const [i, bot] of bots.entries()) await bot.submit(answers[i]!);
  await bots[2]!.submit("Viro");
  await host.locator(".reveal").waitFor();
  const { timeline, at } = revealClock(1, 4);
  await at(timeline.jumpAt[1]! + 500);
  await shot(host, "23-host-limbo-pass");
  await showDone(host);
  await shot(host, "24-host-limbo-done");
  for (const bot of bots) bot.close();
  await host.context().close();
  await app.close();
}

async function crowd(browser: Browser) {
  const { app, url } = await server("area-classic", [350000]);
  const { page: host, code } = await openHost(browser, url);
  const bots = await joinBots(url, code, 50);
  await host.getByText("50 pelaajaa").waitFor();
  await sleep(500);
  await shot(host, "25-host-lobby-50");
  await noLesson(host);
  await host.getByRole("button", { name: "20 s" }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();
  await pastTopic(host);
  await next(host);
  await sleep(400);
  const answers = [
    "Saksa", "Japani", "Ranska", "Espanja", "Egypti", "Brasilia", "Venäjä", "Kanada", "Kiina", "Intia",
    "Turkki", "Chile", "Sambia", "Peru", "Mali", "Niger", "Tšad", "Iran", "Suomi", "Norja", "Puola", "Italia",
  ];
  for (const [i, bot] of bots.slice(0, 40).entries()) await bot.submit(answers[i % answers.length]!);
  await sleep(600);
  await shot(host, "26-host-answering-50");
  await sleep(10_000);
  await shot(host, "49-host-answering-urgent-50");
  for (const [i, bot] of bots.slice(40).entries()) await bot.submit(answers[i]!);
  await next(host); // those rejected could still retry; end the round for them
  await host.locator(".reveal").waitFor();
  const { timeline, at } = revealClock(4, 18);
  const stop = bots.map((bot) => bot.clapAlong());
  await at(timeline.jumpAt[9]! + 200);
  await shot(host, "27-host-reveal-50");
  await showDone(host);
  await shot(host, "28-host-reveal-50-done");
  stop.forEach((s) => s());
  await sleep(3500);
  await shot(host, "50-host-line-50");
  await next(host);
  await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  await sleep(300);
  await shot(host, "29-host-scoreboard-50");
  for (const bot of bots) bot.close();
  await host.context().close();
  await app.close();
}

/** The longest names and biggest figures in the data, and a bar that is a year. */
async function longNames(browser: Browser) {
  const rounds: { id: string; bar: number; answers: string[]; name: string }[] = [
    {
      id: "film-classic", bar: 1_000_000_000, name: "30-films",
      answers: [
        "Taru sormusten herrasta: Kuninkaan paluu", "Harry Potter ja kuoleman varjelukset, osa 2",
        "Pirates of the Caribbean: Kuolleen miehen kirstu", "Jurassic World: Kaatunut valtakunta", "Avengers: Endgame",
      ],
    },
    {
      id: "eu-since", bar: 1990, name: "31-years",
      answers: ["Suomi", "Ruotsi", "Kroatia", "Puola", "Romania"],
    },
    {
      id: "municipality-area-min", bar: 1000, name: "32-municipalities",
      answers: ["Inari", "Sodankylä", "Kittilä", "Rovaniemi", "Kuusamo"],
    },
  ];
  for (const round of rounds) {
    const { app, url } = await server(round.id, [round.bar]);
    const { page: host, code } = await openHost(browser, url);
    const phone = await openPhone(browser, url, code);
    await phone.getByLabel("Nimesi").fill("Maksimiliaaninen");
    await phone.getByRole("button", { name: "Mukaan", exact: true }).click();
    await phone.getByText("Olet mukana!").waitFor();
    const bots = await joinBots(url, code, 4);
    await noLesson(host);
    await host.getByRole("button", { name: "Aloita peli" }).click();
    await pastTopic(host);
    await next(host);
    await phone.getByLabel("Vastauksesi").waitFor();
    for (const [i, bot] of bots.entries()) await bot.submit(round.answers[i + 1]!);
    if (round.id === "film-classic") {
      // The longest choice list there is, and the message for a name from another list.
      await answer(phone, "Saimaa");
      await answer(phone, "Norja");
      await phone.getByRole("alert").waitFor();
      await shot(phone, "33-phone-other-list");
      await answer(phone, "Star Wars");
      await phone.getByText("Mikä osa?").waitFor();
      await shot(phone, "34-phone-series");
      await phone.getByRole("button", { name: "Ei, kirjoitan uudelleen" }).click();
    }
    await answer(phone, round.answers[0]!);
    await host.locator(".reveal").waitFor();
    await next(host);
    await showDone(host);
    await shot(host, `${round.name}-host`);
    await shot(phone, `${round.name}-phone`);
    for (const bot of bots) bot.close();
    await phone.context().close();
    await host.context().close();
    await app.close();
  }
}

/** Two players through a whole evening: the four lightings, the exact hit and the moving board. */
async function looks(browser: Browser) {
  const { app, url } = await server("eu-since", [1995]);
  const { page: host, code } = await openHost(browser, url);
  const phone = await openPhone(browser, url, code);
  await phone.getByLabel("Nimesi").fill("Miina");
  await phone.getByRole("button", { name: "Muokkaa hahmoa" }).click();
  await phone.getByRole("button", { name: "Tuuletus" }).click();
  await phone.getByRole("button", { name: "Pyörähdys" }).click();
  await shot(phone, "60-phone-editor-cheer");
  await phone.getByRole("button", { name: "Tallenna" }).click();
  await phone.getByRole("button", { name: "Mukaan", exact: true }).click();
  await phone.getByText("Olet mukana!").waitFor();
  const bots = await joinBots(url, code, 1);
  await noLesson(host);
  await host.getByRole("button", { name: "Aloita peli" }).click();

  const lit = new Map([[1, "morning"], [4, "day"], [8, "evening"], [10, "night"]]);
  for (let round = 1; round <= 10; round++) {
    await pastTopic(host);
    const light = lit.get(round);
    if (light) {
      await sleep(1400);
      await shot(host, `61-host-question-${light}`);
    }
    await next(host);
    await phone.getByLabel("Vastauksesi").waitFor();
    if (round === 1) await shot(host, "62-host-answering-2");
    // Suomi joined in 1995: exactly at the bar, the best there is.
    await answer(phone, round % 2 ? "Suomi" : "Puola");
    if (round === 1) await shot(phone, "63-phone-runway");
    await bots[0]!.submit(round % 2 ? "Puola" : "Suomi");
    await host.locator(".reveal").waitFor();
    const { timeline, at } = revealClock(0, 2);
    if (light) {
      await at(timeline.jumpAt[1]! + timeline.bestMs * 0.58);
      await shot(host, `64-host-best-${light}`);
      await showDone(host);
      await shot(host, `65-host-reveal-${light}`);
      if (round === 1) await shot(phone, "66-phone-result-cleared");
      if (round === 4) await shot(phone, "67-phone-result-second");
    } else {
      await next(host);
      await host.getByText("Paras mahdollinen").waitFor();
    }
    await next(host);
    await host.getByRole("heading", { name: "Tilanne" }).waitFor();
    if (round === 2) {
      await sleep(250);
      await shot(host, "68-host-scoreboard-before");
      await sleep(1000);
      await shot(host, "69-host-scoreboard-moving");
      await sleep(1500);
      await shot(host, "70-host-scoreboard-after");
    }
    await next(host);
  }
  await host.getByRole("heading", { name: "Palkintokoroke" }).waitFor();
  await sleep(900);
  await shot(host, "71-host-podium-2");
  for (const bot of bots) bot.close();
  await phone.context().close();
  await host.context().close();
  await app.close();
}

execSync("npx vite build --logLevel warn", { cwd: root, stdio: "inherit" });
/** Choosing a topic, and the golden jump from the offer to the last chance. */
async function topics(browser: Browser) {
  const questions = ["eu-since", "area-classic"].map((id, i) => ({
    ...all.questions.find((q) => q.id === id)!,
    thresholds: [[1995, 350_000][i]!],
  }));
  const app = await createApp({
    content: { datasets: all.datasets, questions },
    port: 0, host: "127.0.0.1", clientDir: path.join(root, "dist/client"), log: () => {},
    addresses: () => [{ address: "192.168.1.23", label: "Wi-Fi" }],
  });
  const url = `http://127.0.0.1:${app.port}`;
  const { page: host, code } = await openHost(browser, url);
  const phone = await openPhone(browser, url, code);
  await phone.getByLabel("Nimesi").fill("Miina");
  await phone.getByRole("button", { name: "Mukaan", exact: true }).click();
  await phone.getByText("Olet mukana!").waitFor();
  const bots = await joinBots(url, code, 7);
  await host.getByText("8 pelaajaa").waitFor();
  await noLesson(host);
  await host.getByRole("button", { name: "5", exact: true }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();

  await host.locator(".topic-screen").waitFor();
  await sleep(700);
  await shot(host, "80-host-topic-drawn");
  await shot(phone, "81-phone-golden-offer");
  await phone.getByRole("button", { name: "Käytä kultahyppy" }).click();
  bots[0]!.golden(true);
  await sleep(500);
  await shot(phone, "82-phone-golden-armed");
  await shot(host, "83-host-topic-golden");
  await host.locator(".question-screen").waitFor();
  await sleep(400);
  await shot(host, "84-host-question-golden");
  await next(host);
  await phone.getByLabel("Vastauksesi").waitFor();
  await shot(phone, "85-phone-answering-golden");
  // Cleared by one of each pair, whichever question came up; the phone stays without points.
  for (const [i, bot] of bots.entries()) {
    const [eu, area] = i === 0 ? ["Suomi", "Saksa"] : ["Puola", "Japani"];
    await bot.submit(eu!);
    await bot.submit(area!);
  }
  await next(host);
  await host.locator(".reveal").waitFor();
  const { timeline, at } = revealClock(2, 2);
  await at(timeline.jumpAt.at(-1)! + timeline.bestMs * 0.45);
  await shot(host, "86-host-golden-jump");
  await next(host);
  await host.getByText("Paras mahdollinen").waitFor();
  await sleep(500);
  await shot(host, "87-host-golden-done");
  await next(host);
  await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  await next(host);
  await phone.getByRole("heading", { name: "Valitse aihe" }).waitFor();
  await sleep(500);
  await shot(host, "88-host-topic-choosing");
  await shot(phone, "89-phone-topic-choosing");
  await phone.getByRole("button", { name: "Maantiede" }).click();
  await sleep(700);
  await shot(host, "90-host-topic-chosen");
  await shot(phone, "91-phone-golden-used");

  // On to round four, the last with golden jumps, and five, which is doubled anyway.
  const onTo = async (round: number) => {
    const label = host.locator(".topic-screen").getByText(`Kierros ${round}/5`);
    for (let i = 0; i < 40 && (await label.count()) === 0; i++) {
      await next(host);
      await sleep(300);
    }
    // Draw the topic if somebody is choosing, but stay on the topic screen.
    if ((await host.locator(".topic-options").count()) > 0) await next(host);
    await sleep(600);
    if ((await label.count()) === 0) throw new Error(`lost the topic of round ${round}`);
  };
  await onTo(4);
  await shot(host, "92-host-topic-last-chance");
  await onTo(5);
  await shot(host, "93-host-topic-double");
  for (const bot of bots) bot.close();
  await phone.context().close();
  await host.context().close();
  await app.close();
}

// Names after the command limit the run to those parts, keeping the other pictures.
const scenes = { fullGame, limbo, crowd, longNames, looks, topics };
const wanted = process.argv.slice(2);
if (wanted.length === 0) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const [name, scene] of Object.entries(scenes)) if (wanted.length === 0 || wanted.includes(name)) await scene(browser);
} finally {
  await browser.close();
}
process.exit(0);
