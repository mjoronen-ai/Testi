/** The host's controls and fixing a spelling the game did not know. */
import { expect, test, type Browser, type Page } from "@playwright/test";
import { pastTopic } from "./helpers.ts";

async function phone(browser: Browser, code: string, name: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(`/liity/${code}`);
  await page.getByLabel("Nimesi").fill(name);
  await page.getByRole("button", { name: "Mukaan", exact: true }).click();
  await expect(page.getByText("Olet mukana!")).toBeVisible();
  return page;
}

async function answer(page: Page, text: string) {
  await page.getByLabel("Vastauksesi").fill(text);
  await page.getByRole("button", { name: "Lähetä" }).click();
}

test("pause, extra time, skip, mute, remove a player and merge a spelling", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const host = await context.newPage();
  await host.goto("/");
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  const aino = await phone(browser, code, "Aino");
  const eero = await phone(browser, code, "Eero");

  await host.getByRole("button", { name: "Pelaajat (2)" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "Poista Eero" }).click();
  await host.getByRole("button", { name: "Sulje" }).click();
  await expect(eero.getByText("Sinut poistettiin pelistä.")).toBeVisible();
  await expect(host.getByText("1 pelaaja", { exact: true })).toBeVisible();

  await host.getByRole("button", { name: "5", exact: true }).click();
  await host.getByRole("button", { name: "Harjoitushyppy" }).click();
  // Countries only, so that the answers below fit the question.
  await host.getByRole("button", { name: "Luonnontiede" }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();
  await pastTopic(host);
  await expect(aino.getByLabel("Vastauksesi")).toBeVisible();

  await host.getByRole("button", { name: /Tauko/ }).click();
  await expect(aino.getByText("Tauolla")).toBeVisible();
  await host.getByRole("button", { name: /Jatka/ }).click();
  await expect(aino.getByText("Tauolla")).toBeHidden();

  const seconds = async () => Number(await host.locator(".timebar-number").textContent());
  const before = await seconds();
  await host.getByRole("button", { name: "+15 s" }).click();
  await expect.poll(seconds).toBeGreaterThan(before + 10);

  await host.getByRole("button", { name: /Ohita kysymys/ }).click();
  await expect(host.getByText("Lue kysymys!")).toBeVisible();
  await expect(host.getByText("Kierros 1/5")).toBeVisible();

  await host.getByRole("button", { name: /Äänet pois/ }).click();
  await expect(host.getByRole("button", { name: /Äänet päälle/ })).toBeVisible();

  await expect(aino.getByLabel("Vastauksesi")).toBeVisible();
  await answer(aino, "Teutonia");
  await expect(aino.getByRole("alert")).toContainText("Tätä ei löydy listalta");
  await host.keyboard.press("Space");
  await expect(host.locator(".reveal")).toBeVisible();
  await host.keyboard.press("Space");
  await expect(host.getByText("Tunnistamattomat")).toBeVisible();
  await host.getByRole("button", { name: "Yhdistä" }).click();
  await host.getByPlaceholder("Hae kohdetta…").fill("Saks");
  await host.getByRole("button", { name: "Saksa", exact: true }).click();
  await expect(aino.locator(".gained")).toContainText("1 200");
});
