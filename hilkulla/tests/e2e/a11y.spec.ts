/** WCAG A and AA checks with axe on every kind of screen, and the reduced-motion reveal. */
import { expect, test } from "@playwright/test";
import { everyLight, scan } from "./checks.ts";
import { asked, pastTopic } from "./helpers.ts";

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
