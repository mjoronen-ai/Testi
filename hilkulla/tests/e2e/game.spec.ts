import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { asked, pastTopic } from "./helpers.ts";

const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function openHost(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const host = await context.newPage();
  const errors: string[] = [];
  host.on("pageerror", (e) => errors.push(e.message));
  await host.goto("/");
  const code = (await host.getByTestId("room-code").textContent())!.trim();
  return { context, host, code, errors };
}

async function openPhone(browser: Browser, code: string, name: string) {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  await page.goto(`/liity/${code}`);
  await page.getByLabel("Nimesi").fill(name);
  await page.getByRole("button", { name: "Mukaan", exact: true }).click();
  await expect(page.getByText("Olet mukana!")).toBeVisible();
  return { context, page };
}

async function answer(page: Page, text: string) {
  await page.getByLabel("Vastauksesi").fill(text);
  await page.getByRole("button", { name: "Lähetä" }).click();
}

const next = (host: Page) => host.keyboard.press("Space");

test("a whole game with one host and three phones", async ({ browser }) => {
  const { host, code, errors } = await openHost(browser);
  const phones: { context: BrowserContext; page: Page }[] = [];
  for (const name of ["Aino", "Bertta", "Cecilia"]) phones.push(await openPhone(browser, code, name));
  const [aino, bertta, cecilia] = phones.map((p) => p.page) as [Page, Page, Page];

  await expect(host.getByText("3 pelaajaa")).toBeVisible();
  await host.getByRole("button", { name: "5", exact: true }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();

  // A new room starts with the lesson and a round without points.
  await expect(host.getByRole("heading", { name: "Näin hypätään" })).toBeVisible();
  await expect(aino.getByText("Katso päälaitetta: näin peli toimii.")).toBeVisible();
  await next(host);
  await expect(host.getByText("Harjoituskierros").first()).toBeVisible();
  const practice = await asked(host);
  await expect(aino.getByLabel("Vastauksesi")).toBeVisible();
  await answer(aino, practice.ok);
  await next(host);
  await expect(host.locator(".reveal")).toBeVisible();
  // The phone is a seat in the stand while the others jump.
  await bertta.getByRole("button", { name: "Taputa!" }).click();
  await next(host);
  await expect(aino.getByText("Harjoitus – pisteitä ei lasketa.")).toBeVisible();
  await expect(host.getByRole("heading", { name: "Riman tuntumassa" })).toBeVisible();
  await next(host);

  // The game draws the first topic. Aino calls the golden jump while it is up.
  await expect(host.locator(".topic-screen")).toBeVisible();
  await aino.getByRole("button", { name: "Käytä kultahyppy" }).click();
  await expect(aino.getByText("Kultahyppy käytössä!")).toBeVisible();
  await expect(host.getByText("1 kultahyppy", { exact: false })).toBeVisible();
  await expect(bertta.getByRole("button", { name: "Käytä kultahyppy" })).toBeVisible();

  await expect(host.locator(".question-screen")).toBeVisible();
  await expect(host.getByText("Kierros 1/5")).toBeVisible();
  const { low, ok, best, typo } = await asked(host);
  await expect(aino.getByText("Lue kysymys. Kohta saa vastata.")).toBeVisible();
  await expect(aino.getByText("Kultahyppy – pisteet tuplana")).toBeVisible();
  // Answering opens by itself after four seconds.
  await expect(aino.getByLabel("Vastauksesi")).toBeVisible();

  // Rejected, then a new attempt that is accepted.
  await answer(bertta, low);
  await expect(bertta.getByRole("alert")).toContainText(`${low} ei yllä riman yli.`);
  await answer(bertta, ok);
  await expect(bertta.getByText(`${ok} hyväksyttiin!`)).toBeVisible();

  // A phone drops out mid-round and comes back to the same place.
  await cecilia.close();
  await expect(host.locator(".athlete.away")).toHaveCount(1);
  const back = await phones[2]!.context.newPage();
  await back.goto(`/liity/${code}`);
  await expect(back.getByLabel("Vastauksesi")).toBeVisible();
  await expect(host.locator(".athlete.away")).toHaveCount(0);

  // The same answer, given later.
  await back.waitForTimeout(1200);
  await answer(back, ok.toLowerCase());
  await expect(back.getByText(`${ok} hyväksyttiin!`)).toBeVisible();

  // A typo is confirmed.
  await answer(aino, typo);
  await expect(aino.getByText("Tarkoititko:")).toBeVisible();
  await aino.getByRole("button", { name: best }).click();

  // Everyone is done, so the reveal starts without waiting for the clock.
  await expect(host.locator(".reveal")).toBeVisible();
  await next(host); // skip the show
  await expect(host.getByText("Paras mahdollinen")).toBeVisible();
  // The best answer there is, doubled by the golden jump.
  await expect(aino.locator(".gained")).toContainText("2 400");
  await expect(aino.locator(".breakdown")).toContainText("Kultahyppy");
  await expect(aino.getByText("Sijasi 1/3")).toBeVisible();
  const points = async (p: Page) => Number((await p.locator(".gained").textContent())!.replace(/\D/g, ""));
  expect(await points(back)).toBeLessThan(1000);
  // Bertta had one rejection on the way to the same answer, so is last.
  expect(await points(bertta)).toBeLessThan(await points(back));

  await next(host);
  await expect(host.getByRole("heading", { name: "Tilanne" })).toBeVisible();

  // The last in the standings chooses the next topic on their phone.
  await next(host);
  await expect(bertta.getByRole("heading", { name: "Valitse aihe" })).toBeVisible();
  await expect(aino.getByText("Bertta valitsee aihetta…")).toBeVisible();
  await bertta.getByRole("button", { name: "Maantiede" }).click();
  await expect(host.getByText("Bertta valitsi")).toBeVisible();
  await expect(host.getByRole("heading", { name: "Maantiede" })).toBeVisible();
  // The golden jump is spent.
  await expect(aino.getByText("Kultahyppysi on jo käytetty.")).toBeVisible();

  // The remaining rounds are hurried through.
  for (let round = 2; round <= 5; round++) {
    if (round > 2) await next(host);
    await pastTopic(host);
    await expect(host.getByText(`Kierros ${round}/5`)).toBeVisible();
    const answers = await asked(host);
    await next(host);
    await expect(aino.getByLabel("Vastauksesi")).toBeVisible();
    await answer(aino, answers.best);
    await expect(aino.getByText(`${answers.best} hyväksyttiin!`)).toBeVisible();
    await next(host);
    await expect(host.locator(".reveal")).toBeVisible();
    await next(host);
    await expect(host.getByText("Paras mahdollinen")).toBeVisible();
    await next(host);
    await expect(host.getByRole("heading", { name: "Tilanne" })).toBeVisible();
  }
  await next(host);
  await expect(host.getByRole("heading", { name: "Palkintokoroke" })).toBeVisible();
  await expect(aino.getByText("Sijoituit 1.")).toBeVisible();

  // A new game with the same people, in one press.
  await host.getByRole("button", { name: "Uusi peli samalla porukalla" }).click();
  await expect(host.locator(".topic-screen")).toBeVisible();
  await expect(host.getByText("Kierros 1/5")).toBeVisible();
  expect(errors).toEqual([]);
});
