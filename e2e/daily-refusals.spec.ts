import type { Page } from "@playwright/test";
import { DAY_MS, dayAt, dayStartMs } from "../src/challenge/challenge-day";
import { CHALLENGE_REVISION } from "../src/challenge/challenge-rules";
import { button, keepChallenge, openMenu, press } from "./support/app";
import {
  apiWithJumps,
  apiWithYesterdaysJump,
  hold,
  OTHER_PLAYER_KEY,
  refuse,
  serveChallenge,
} from "./support/challenge-server";
import { attemptsLeft, goOn, startAttempt } from "./support/challenge-jump";
import {
  nameField,
  openChallenge,
  openChallengeCalendar,
  openData,
  rows,
  said,
  startButton,
} from "./support/challenge-screen";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playJump } from "./support/jump";

// The server here is the page's router, which a service worker would answer past: blocked, and hidden from the page,
// which otherwise meets a registration that gives nothing.
test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

test.describe("when the server refuses", () => {
  test.use({ expectedProblems: /status of (404|409|500|503)/ });

  test("a start from a game too old, the focus goes to what is said of it", async ({ page, traits }) => {
    await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await refuse(page, "attempt", "otherRevision");
    await press(startButton(page), traits);
    await expect(
      page.getByText("Ta wersja gry jest starsza niż wyzwanie. Wyzwanie ruszy po aktualizacji gry."),
    ).toBeFocused();
    await expect(attemptsLeft(page, 3)).toHaveCount(0);
  });

  test("a start on a full day, no attempts are promised", async ({ page, traits }) => {
    await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await expect(attemptsLeft(page, 3)).toBeVisible();
    await nameField(page).fill("Ala");
    await refuse(page, "attempt", "dayFull");
    await press(startButton(page), traits);
    await expect(said(page, "Na dziś serwer nie przyjmuje już nowych prób.")).toBeVisible();
    await expect(attemptsLeft(page, 3)).toHaveCount(0);
  });

  test("a start with no attempt left, the focus goes to the note that says so", async ({ page, traits }) => {
    const { api } = await serveChallenge(page);
    await openMenu(page);
    await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Ala", days: [], pending: null });
    await openChallenge(page, traits);
    await expect(attemptsLeft(page, 3)).toBeVisible();
    // Used up meanwhile, as from another tab.
    const day = dayAt(Date.now());
    for (const n of [1, 2, 3]) {
      const attempt = `00000000-0000-4000-8000-00000000000${n}`;
      await api.start(OTHER_PLAYER_KEY, day, attempt);
      await api.post("use", OTHER_PLAYER_KEY, { day, attempt });
    }
    await press(startButton(page), traits);
    await expect(page.getByText("Dzisiejsze próby są już wykorzystane.")).toBeFocused();
  });

  /** Opens the challenge with "Jussi" in the table and a kept jump under "Ala", which goes once the call lets it. */
  async function openWithAnotherName(page: Page, traits: DeviceTraits): Promise<() => void> {
    const day = dayAt(Date.now());
    const seeded = { key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayStartMs(day) ?? 0 };
    const { api } = await serveChallenge(page, await apiWithJumps([seeded]));
    await page.route("**/api/challenge/jump", async (route) => {
      await api.post("name", OTHER_PLAYER_KEY, { day, name: "Ala" });
      await route.fulfill({ json: { distanceM: 10, points: 5, fell: false, place: 1, attemptsLeft: 1 } });
    });
    const sendJump = await hold(page, "jump");
    await openMenu(page);
    const attempt = "00000000-0000-4000-8000-000000000002";
    const pending = { day, attempt, name: "Ala", inputs: "", revision: CHALLENGE_REVISION };
    await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Ala", days: [day], pending });
    await openChallenge(page, traits);
    return sendJump;
  }

  test("a name that the kept jump has brought already, the focus goes to what is said of it", async ({
    page,
    traits,
  }) => {
    const sendJump = await openWithAnotherName(page, traits);
    await refuse(page, "name", "failed");
    const answerName = await hold(page, "name");
    await press(button(page, "Zmień imię"), traits);
    sendJump();
    await expect(rows(page)).toContainText("Ala");
    await expect(button(page, "Pytam serwer…")).toBeVisible();
    answerName();
    await expect(page.getByText("Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.")).toBeFocused();
    await expect(button(page, "Zmień imię")).toHaveCount(0);
  });

  test("nothing, a kept jump that brings the name leaves the focus on the field", async ({ page, traits }) => {
    const sendJump = await openWithAnotherName(page, traits);
    await button(page, "Zmień imię").focus();
    sendJump();
    await expect(rows(page)).toContainText("Ala");
    await expect(nameField(page)).toBeFocused();
  });

  test("a name for results deleted meanwhile, the table shows that they are gone", async ({ page, traits }) => {
    const day = dayAt(Date.now());
    const seeded = { key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayStartMs(day) ?? 0 };
    const { api } = await serveChallenge(page, await apiWithJumps([seeded]));
    await openMenu(page);
    await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Jussi", days: [day], pending: null });
    await openChallenge(page, traits);
    await expect(rows(page)).toHaveCount(1);
    // As from another tab.
    await api.post("forget", OTHER_PLAYER_KEY, { day });
    await nameField(page).fill("Ala");
    await press(button(page, "Zmień imię"), traits);
    await expect(rows(page)).toHaveCount(0);
    await expect(button(page, "Zmień imię")).toHaveCount(0);
  });

  test("a jump, a device with another date than the server says so too", async ({ page, traits }) => {
    await page.addInitScript((ms) => {
      const now = Date.now.bind(Date);
      Date.now = () => now() + ms;
    }, DAY_MS);
    await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    await refuse(page, "jump", "alreadySent");
    await playJump(page, traits);
    await goOn(page, traits);
    await expect(said(page, "Ta próba ma już zapisany skok.")).toBeVisible();
  });

  test("the calendar and the kept data stand when the table cannot be loaded", async ({ page, traits }) => {
    await serveChallenge(page);
    await openMenu(page);
    await keepChallenge(page, {
      key: OTHER_PLAYER_KEY,
      name: "Ala",
      days: [dayAt(Date.now())],
      pending: null,
    });
    await refuse(page, "today", "failed");
    await openChallenge(page, traits);
    await expect(said(page, "Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.")).toBeVisible();
    await expect(button(page, "Kalendarz")).toBeVisible();
    await expect(button(page, "twoje dane")).toBeVisible();
    await openData(page, traits);
    await expect(button(page, "Usuń moje wyniki")).toBeVisible();
  });

  test("a replay, it is said in a region that was there before", async ({ page, traits }) => {
    await serveChallenge(page, await apiWithYesterdaysJump());
    await openMenu(page);
    await openChallengeCalendar(page, traits);
    await press(button(page, "Poprzedni"), traits);
    await expect(rows(page)).toContainText("Jussi");
    const region = page.getByRole("region", { name: "Tabela" }).getByRole("status");
    await expect(region).toHaveCount(1);
    await refuse(page, "*/replay/*", "failed");
    await press(button(page, "Obejrzyj skok: 1. Jussi"), traits);
    await expect(region).toHaveText("Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.");
  });
});
