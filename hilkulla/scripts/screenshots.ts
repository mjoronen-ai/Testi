/** Screenshots of every phase on the host (1920×1080) and on a phone (390×844). */
import { execSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { chromium, type Browser, type Page } from "@playwright/test";
import { createApp } from "../server/src/app.ts";
import { loadContent } from "../server/src/data-loader.ts";
import { rootDir } from "../server/src/paths.ts";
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
  await host.getByText("Kierros 1/5").waitFor();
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
    await host.getByText(`Kierros ${round}/5`).waitFor();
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
  await host.getByText("Kierros 1/10").waitFor();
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
  await host.getByText("Kierros 1/10").waitFor();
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
    await host.getByText("Kierros 1/10").waitFor();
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

execSync("npx vite build --logLevel warn", { cwd: root, stdio: "inherit" });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  await fullGame(browser);
  await limbo(browser);
  await crowd(browser);
  await longNames(browser);
} finally {
  await browser.close();
}
process.exit(0);
