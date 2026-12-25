/** Fifty phones clapping at once must not make the show on the host stutter. */
import { expect, test } from "@playwright/test";
import { Bot, botName } from "../../scripts/bot.ts";
import { pastTopic } from "./helpers.ts";

test("the reveal stays smooth while fifty phones clap", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const host = await context.newPage();
  await host.goto("/");
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const bots = Array.from({ length: 50 }, (_, i) => new Bot(baseURL!, botName(i)));
  for (const bot of bots) await bot.join(code);
  await expect(host.getByText("50 pelaajaa")).toBeVisible();
  await host.getByRole("button", { name: "Harjoitushyppy" }).click();
  await host.getByRole("button", { name: "Luonnontiede" }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();
  await pastTopic(host);
  await host.keyboard.press("Space");
  const answers = ["Saksa", "Japani", "Ranska", "Egypti", "Venäjä", "Brasilia", "Kanada", "Kiina", "Suomi", "Norja"];
  await expect.poll(() => bots.every((b) => b.view?.phase === "answering")).toBe(true);
  await Promise.all(bots.map((bot, i) => bot.submit(answers[i % answers.length]!)));
  await host.keyboard.press("Space"); // some were rejected and could still retry
  await host.locator(".reveal").waitFor();

  const stops = bots.map((bot) => bot.clapAlong());
  // Time between painted frames during four seconds of the show.
  const gaps = await host.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const out: number[] = [];
        let last = performance.now();
        const end = last + 4000;
        const frame = (now: number) => {
          out.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(frame);
          else resolve(out);
        };
        requestAnimationFrame(frame);
      }),
  );
  stops.forEach((stop) => stop());
  for (const bot of bots) bot.close();

  const sorted = [...gaps].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!;
  console.log(`${gaps.length} ruutua neljässä sekunnissa, mediaani ${at(0.5).toFixed(1)} ms, 95 % ${at(0.95).toFixed(1)} ms`);
  // A test machine paints without a graphics card, so the bar is "no visible stutter", not 60 Hz.
  expect(at(0.5)).toBeLessThan(34);
  expect(at(0.95)).toBeLessThan(70);
});
