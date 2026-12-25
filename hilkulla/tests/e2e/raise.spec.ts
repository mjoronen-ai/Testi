/** A ten-round game: practice, golden jump, topic choice and the raise contest, with a phone that drops. */
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { everyLight, scan } from "./checks.ts";
import { answer, asked, next, openHost, openPhone, pastTopic } from "./helpers.ts";

// A long game, and the contest's screens are scanned on the way.
test.setTimeout(200_000);

test("the raise contest, with a phone that drops out of it", async ({ browser }) => {
  const { host, code, errors } = await openHost(browser);
  const phones: { context: BrowserContext; page: Page }[] = [];
  for (const name of ["Aino", "Bertta", "Cecilia"]) phones.push(await openPhone(browser, code, name));
  const [aino, bertta, cecilia] = phones.map((p) => p.page) as [Page, Page, Page];

  await host.getByRole("button", { name: "10", exact: true }).click();
  await host.getByRole("button", { name: "Aloita peli" }).click();

  // The practice round.
  await expect(host.getByRole("heading", { name: "Näin hypätään" })).toBeVisible();
  await next(host);
  await expect(host.getByText("Harjoituskierros").first()).toBeVisible();
  await next(host);
  await expect(aino.getByLabel("Vastauksesi")).toBeVisible();
  await next(host);
  await expect(host.locator(".reveal")).toBeVisible();
  await next(host);
  await expect(host.getByRole("heading", { name: "Riman tuntumassa" })).toBeVisible();
  await next(host);

  /** One ordinary round, hurried through from its question to the standings. */
  async function hurry(round: number) {
    await expect(host.getByText(`Kierros ${round}/10`)).toBeVisible();
    await next(host);
    await expect(aino.getByLabel("Vastauksesi")).toBeVisible();
    const answers = await asked(host);
    await answer(aino, answers.best);
    // Cecilia scores in the first round, so that Bertta alone is last and chooses next.
    if (round === 1) {
      await answer(cecilia, answers.ok);
      await expect(cecilia.getByText(`${answers.ok} hyväksyttiin!`)).toBeVisible();
    }
    await next(host);
    await expect(host.locator(".reveal")).toBeVisible();
    await next(host);
    await expect(host.getByText("Paras mahdollinen")).toBeVisible();
    await next(host);
    await expect(host.getByRole("heading", { name: "Tilanne" })).toBeVisible();
    await next(host);
  }

  // Round 1 with a golden jump, round 2 with a topic chosen on a phone.
  await bertta.getByRole("button", { name: "Käytä kultahyppy" }).click();
  await expect(host.getByText("1 kultahyppy", { exact: false })).toBeVisible();
  await pastTopic(host);
  await hurry(1);
  await expect(bertta.getByRole("heading", { name: "Valitse aihe" })).toBeVisible();
  await bertta.getByRole("button", { name: "Maantiede" }).click();
  await expect(host.getByText("Bertta valitsi")).toBeVisible();
  await pastTopic(host);
  await hurry(2);
  for (const round of [3, 4]) {
    await pastTopic(host);
    await hurry(round);
  }

  // The fifth round is the contest: no topic, five bars.
  await expect(host.locator(".raise-intro")).toBeVisible();
  await expect(host.getByRole("heading", { name: "Korotuskisa!" })).toBeVisible();
  await expect(aino.getByRole("heading", { name: "Korotuskisa!" })).toBeVisible();
  await scan(host, "host raise intro");
  await scan(aino, "phone raise intro");
  await next(host);

  const jumps = host.locator(".raise-jumps");
  const answering = (level: number) => expect(aino.getByText(`Rima ${level}/5`, { exact: false })).toBeVisible();
  const out = "Putosit. Siirry katsomoon taputtamaan!";

  // Height 1.
  await answering(1);
  await answer(aino, "Saksa");
  await answer(bertta, "Suomi");
  await expect(bertta.getByRole("alert")).toContainText("Vielä 2 hutia, niin putoat.");
  await scan(bertta, "phone raise miss");
  await answer(bertta, "Japani");
  await scan(host, "host raise answering");
  await answer(cecilia, "Saksa");
  await expect(jumps).toBeVisible();
  await expect(host.locator(".lane.ok")).toHaveCount(3);
  await expect(aino.getByText("✓ Yli! +100 p")).toBeVisible();

  // Height 2: Cecilia's phone drops, comes back in time and jumps.
  await answering(2);
  await cecilia.close();
  await expect(host.locator(".athlete.away")).toHaveCount(1);
  await answer(aino, "Saksa");
  await expect(aino.getByRole("alert")).toContainText("Saksa on jo käytetty.");
  await answer(aino, "Turkki");
  await answer(bertta, "Ruotsi");
  await expect(bertta.getByRole("alert")).toContainText("Seuraava huti pudottaa.");
  await answer(bertta, "Turkki");
  // The height waits for the phone that is missing.
  await expect(jumps).toBeHidden();
  let back = await phones[2]!.context.newPage();
  await back.goto(`/liity/${code}`);
  await answer(back, "Turkki");
  await expect(jumps).toBeVisible();
  await expect(host.locator(".lane.ok")).toHaveCount(3);

  // Height 3: the phone drops for good, and Bertta misses for the third time.
  await answering(3);
  await back.close();
  await expect(host.locator(".athlete.away")).toHaveCount(1);
  await answer(aino, "Egypti");
  await answer(bertta, "Puola");
  await expect(bertta.getByText(out)).toBeVisible();
  await expect(bertta.getByRole("button", { name: "Taputa!" })).toBeVisible();
  await expect(host.locator(".raise-bench .avatar")).toHaveCount(1);
  await scan(bertta, "phone raise out");
  await next(host); // time is up
  await expect(jumps).toBeVisible();
  // Held still while it is checked, in all four lightings.
  await host.waitForTimeout(1900);
  await host.keyboard.press("p");
  await scan(aino, "phone raise jumped");
  await everyLight(host, "host raise jumps");
  await host.keyboard.press("p");
  await expect(host.locator(".lane.ok")).toHaveCount(1);
  await expect(host.locator(".lane.fail")).toHaveCount(2);

  // Back after the time ran out: in the stand.
  await answering(4);
  back = await phones[2]!.context.newPage();
  await back.goto(`/liity/${code}`);
  await expect(back.getByText(out)).toBeVisible();
  await back.getByRole("button", { name: "Taputa!" }).click();
  await expect(host.locator(".raise-bench .avatar")).toHaveCount(2);
  await answer(aino, "Iran");
  await expect(jumps).toBeVisible();
  await expect(host.locator(".lane")).toHaveCount(1);

  // Height 5, and the contest is over.
  await answering(5);
  await answer(aino, "Venäjä");
  await expect(jumps).toBeVisible();
  await expect(host.getByText("Kisa on ohi!")).toBeVisible();

  await expect(host.getByRole("heading", { name: "Tilanne" })).toBeVisible();
  await expect(aino.getByText("Ylitit 5/5 rimaa")).toBeVisible();
  await scan(aino, "phone raise summary");
  await expect(aino.locator(".gained")).toContainText("1 200");
  await expect(bertta.getByText("Ylitit 2/5 rimaa")).toBeVisible();
  await expect(bertta.locator(".gained")).toContainText("250");
  await expect(back.locator(".gained")).toContainText("250");

  // And on to an ordinary round with a topic again.
  await next(host);
  await pastTopic(host);
  await expect(host.getByText("Kierros 6/10")).toBeVisible();
  expect(errors).toEqual([]);
});
