/** WCAG A and AA checks with axe on every kind of screen, and the reduced-motion reveal. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { asked, pastTopic } from "./helpers.ts";

/**
 * The host screen is read from the sofa: nothing under 28 px on the 1920 stage, nothing cut
 * off, and no text straight on the track or the sky, whose colours change with the lighting.
 */
async function readable(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const found: string[] = [];
    const stage = document.querySelector(".stage");
    if (!stage) return found;
    for (const el of stage.querySelectorAll<HTMLElement>("*")) {
      const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join("").trim();
      if (!text || el.closest(".visually-hidden") || el.getClientRects().length === 0) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 27.9) found.push(`${size}px "${text.slice(0, 30)}"`);
      let plated = false;
      for (let n: HTMLElement | null = el; n && n !== stage && !plated; n = n.parentElement) {
        const color = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
        plated = color !== null && Number(color[3] ?? 1) >= 0.9;
      }
      if (!plated) found.push(`no solid plate under "${text.slice(0, 30)}"`);
    }
    const bounds = stage.getBoundingClientRect();
    const floor = stage.querySelector(".controls")?.getBoundingClientRect().top ?? bounds.bottom;
    for (const el of stage.querySelectorAll<HTMLElement>(".controls button, .awards li, .podium-actions button, .start")) {
      const box = el.getBoundingClientRect();
      const limit = el.closest(".controls") ? bounds.bottom : floor;
      if (box.right > bounds.right + 1 || box.left < bounds.left - 1 || box.bottom > limit + 1) {
        found.push(`cut off: "${el.textContent!.slice(0, 30)}"`);
      }
    }
    return found;
  });
  expect.soft(problems.map((p) => `${where}: ${p}`)).toEqual([]);
}

async function scan(page: Page, where: string) {
  if (where.startsWith("host")) await readable(page, where);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const found = result.violations.map((v) => `${where}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
  expect.soft(found).toEqual([]);
}

/** The stadium has four lightings; a screen must hold up in each. */
async function everyLight(page: Page, where: string) {
  const stage = page.locator(".stage");
  const own = (await stage.getAttribute("data-light"))!;
  for (const light of ["morning", "day", "evening", "night"]) {
    await stage.evaluate((el, value) => el.setAttribute("data-light", value), light);
    await scan(page, `${where} (${light})`);
  }
  await stage.evaluate((el, value) => el.setAttribute("data-light", value), own);
}

test("screens pass WCAG AA checks, also with reduced motion", async ({ browser }) => {
  // Many screens, each scanned, some in four lightings.
  test.setTimeout(200_000);
  const hostContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" });
  const host = await hostContext.newPage();
  await host.goto("/");
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  await scan(host, "host lobby");

  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phone = await phoneContext.newPage();
  await phone.goto(`/liity/${code}`);
  await scan(phone, "phone join");
  await phone.getByRole("button", { name: "Muokkaa hahmoa" }).click();
  await scan(phone, "phone editor");
  await phone.getByRole("button", { name: "Tallenna" }).click();
  await phone.getByLabel("Nimesi").fill("Aino");
  await phone.getByRole("button", { name: "Mukaan", exact: true }).click();
  await phone.getByText("Olet mukana!").waitFor();
  await scan(phone, "phone lobby");
  await scan(host, "host lobby with a player");

  await host.getByRole("button", { name: "5", exact: true }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();
  await host.getByRole("heading", { name: "Näin hypätään" }).waitFor();
  await scan(host, "host intro");
  await scan(phone, "phone intro");
  await host.keyboard.press("Space"); // skip the lesson
  await host.getByText("Harjoituskierros").first().waitFor();
  await host.keyboard.press("Space"); // open answering
  await phone.getByLabel("Vastauksesi").waitFor();
  await host.keyboard.press("Space"); // end answering
  await phone.getByRole("button", { name: "Taputa!" }).waitFor();
  await scan(phone, "phone clapping");
  await host.keyboard.press("Space"); // finish the show
  await host.getByRole("heading", { name: "Riman tuntumassa" }).waitFor();
  await scan(host, "host line by the bar");
  await host.keyboard.press("Space");
  await host.locator(".topic-screen").waitFor();
  await scan(host, "host topic");
  await scan(phone, "phone golden offer");
  await phone.getByRole("button", { name: "Käytä kultahyppy" }).click();
  await phone.getByText("Kultahyppy käytössä!").waitFor();
  await scan(phone, "phone golden armed");
  await host.locator(".question-screen").waitFor();
  await scan(host, "host question");
  await scan(phone, "phone question");
  await phone.getByLabel("Vastauksesi").waitFor();
  await scan(host, "host answering");
  const answers = await asked(host);
  await phone.getByLabel("Vastauksesi").fill(answers.low);
  await phone.getByRole("button", { name: "Lähetä" }).click();
  await phone.getByRole("alert").waitFor();
  await scan(phone, "phone rejected");
  await phone.getByLabel("Vastauksesi").fill(answers.typo);
  await phone.getByRole("button", { name: "Lähetä" }).click();
  await phone.getByText("Tarkoititko:").waitFor();
  await scan(phone, "phone confirm");
  await phone.getByRole("button", { name: answers.best }).click();

  // With reduced motion the athletes do not run or somersault.
  await host.locator(".jumper").first().waitFor();
  const animation = await host.locator(".jumper .jumper-body").first().evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
  await host.getByText("Paras mahdollinen").waitFor({ timeout: 20_000 });
  await everyLight(host, "host reveal");
  await scan(phone, "phone result");
  await host.keyboard.press("Space");
  await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  await everyLight(host, "host scoreboard");
  for (let round = 2; round <= 5; round++) {
    await host.keyboard.press("Space");
    if (round === 2) {
      // The only player is last, and chooses.
      await phone.getByRole("heading", { name: "Valitse aihe" }).waitFor();
      await scan(host, "host topic choosing");
      await scan(phone, "phone topic choosing");
    }
    await pastTopic(host);
    await host.getByText(`Kierros ${round}/5`).waitFor();
    await host.keyboard.press("Space"); // open answering
    await phone.getByLabel("Vastauksesi").waitFor();
    await host.keyboard.press("Space"); // end answering
    await host.locator(".reveal").waitFor();
    await host.keyboard.press("Space"); // finish the show
    await host.getByText("Paras mahdollinen").waitFor();
    await host.keyboard.press("Space");
    await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  }
  await host.keyboard.press("Space");
  await host.getByRole("heading", { name: "Palkintokoroke" }).waitFor();
  await scan(host, "host podium");
  await scan(phone, "phone podium");
});
