import type { Page } from "@playwright/test";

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
