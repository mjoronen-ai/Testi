import { expect, type Browser, type Page } from "@playwright/test";

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

export async function openHost(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const host = await context.newPage();
  const errors: string[] = [];
  host.on("pageerror", (e) => errors.push(e.message));
  await host.goto("/");
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  return { context, host, code, errors };
}

export async function openPhone(browser: Browser, code: string, name: string) {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await page.goto(`/liity/${code}`);
  await page.getByLabel("Nimesi").fill(name);
  await page.getByRole("button", { name: "Mukaan", exact: true }).click();
  await expect(page.getByText("Olet mukana!")).toBeVisible();
  return { context, page };
}

export async function answer(page: Page, text: string) {
  await page.getByLabel("Vastauksesi").fill(text);
  await page.getByRole("button", { name: "Lähetä" }).click();
}

export const next = (host: Page) => host.keyboard.press("Space");

/** From the topic on to its question. A press draws the topic first if somebody was choosing. */
export async function pastTopic(host: Page) {
  const topic = host.locator(".topic-screen");
  await topic.waitFor();
  while (await topic.count()) {
    await host.keyboard.press("Space");
    await host.waitForTimeout(250);
  }
  await host.locator(".question-screen").waitFor();
}

/** The fixture has two questions, one per topic; which comes up is the game's and the players' choice. */
const ANSWERS = {
  countries: { low: "Suomi", ok: "Japani", best: "Saksa", typo: "Saska" },
  elements: { low: "happi", ok: "rauta", best: "kalsium", typo: "kalsiun" },
};

/** Answers that fit the question now on the host screen. */
export async function asked(host: Page) {
  const text = (await host.locator(".question, .reveal-question").textContent())!;
  return text.includes("pinta-ala") ? ANSWERS.countries : ANSWERS.elements;
}
