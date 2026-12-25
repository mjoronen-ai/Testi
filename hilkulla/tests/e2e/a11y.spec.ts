/** WCAG A and AA checks with axe on every kind of screen, and the reduced-motion reveal. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function scan(page: Page, where: string) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const found = result.violations.map((v) => `${where}: ${v.id} (${v.impact}) ${v.nodes.map((n) => n.target.join(" ")).slice(0, 4).join(" | ")}`);
  expect.soft(found).toEqual([]);
}

test("screens pass WCAG AA checks, also with reduced motion", async ({ browser }) => {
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
  await host.getByText("Kierros 1/5").waitFor();
  await scan(host, "host question");
  await scan(phone, "phone question");
  await phone.getByLabel("Vastauksesi").waitFor();
  await scan(host, "host answering");
  await phone.getByLabel("Vastauksesi").fill("Suomi");
  await phone.getByRole("button", { name: "Lähetä" }).click();
  await phone.getByRole("alert").waitFor();
  await scan(phone, "phone rejected");
  await phone.getByLabel("Vastauksesi").fill("Saska");
  await phone.getByRole("button", { name: "Lähetä" }).click();
  await phone.getByText("Tarkoititko:").waitFor();
  await scan(phone, "phone confirm");
  await phone.getByRole("button", { name: "Saksa" }).click();

  // With reduced motion the athletes do not run or somersault.
  await host.locator(".jumper").first().waitFor();
  const animation = await host.locator(".jumper .jumper-body").first().evaluate((el) => getComputedStyle(el).animationName);
  expect(animation).toBe("none");
  await host.getByText("Paras mahdollinen").waitFor({ timeout: 20_000 });
  await scan(host, "host reveal");
  await scan(phone, "phone result");
  await host.keyboard.press("Space");
  await host.getByRole("heading", { name: "Tilanne" }).waitFor();
  await scan(host, "host scoreboard");
  for (let round = 2; round <= 5; round++) {
    await host.keyboard.press("Space");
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
