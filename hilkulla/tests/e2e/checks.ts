/** Accessibility checks on a screen as it is: axe, and what a TV needs on top of it. */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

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

export async function scan(page: Page, where: string) {
  if (where.startsWith("host")) await readable(page, where);
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const found = result.violations.map((v) => `${where}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
  expect.soft(found).toEqual([]);
}

/** The stadium has four lightings; a screen must hold up in each. */
export async function everyLight(page: Page, where: string) {
  const stage = page.locator(".stage");
  const own = (await stage.getAttribute("data-light"))!;
  for (const light of ["morning", "day", "evening", "night"]) {
    await stage.evaluate((el, value) => el.setAttribute("data-light", value), light);
    await scan(page, `${where} (${light})`);
  }
  await stage.evaluate((el, value) => el.setAttribute("data-light", value), own);
}
