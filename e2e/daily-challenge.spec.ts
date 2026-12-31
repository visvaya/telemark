import type { Page } from "@playwright/test";
import { BLOCKED_PARTS } from "../src/challenge/blocked-words";
import { DAY_MS, dayAt, dayStartMs } from "../src/challenge/challenge-day";
import { playerKeyFrom } from "../src/challenge/challenge-client";
import { CHALLENGE_REVISION } from "../src/challenge/challenge-rules";
import {
  backToMenu,
  builtInHill,
  button,
  challengeTableHere,
  jumpCanvas,
  keepChallenge,
  openHillList,
  openMenu,
  openPastChallengeDay,
  press,
  reloadGame,
  storedSave,
  TEXT,
  unfoldCalendar,
} from "./support/app";
import {
  apiWithJumps,
  apiWithYesterdaysJump,
  hold,
  OTHER_PLAYER_KEY,
  refuse,
  serveChallenge,
} from "./support/challenge-server";
import { attemptsLeft, goOn, keepAJump, OFFLINE, startAttempt, WAITING } from "./support/challenge-jump";
import {
  calendarDays,
  heading,
  nameField,
  openChallenge,
  openChallengeCalendar,
  rows,
  said,
  startButton,
} from "./support/challenge-screen";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { aimBeforeStart, letGo, runTo } from "./support/frame-gate";
import { centerOf, nearTheEdge, playJump, startWithMouse, startWithTouch, stopNearTheEdge } from "./support/jump";
import { CHALLENGE_KEY } from "../src/storage/save-store";

const BACK_TO_CHALLENGE = "Wróć do wyzwania dnia";
/** Past the edge of the takeoff by this much, the attempt is used. */
const PAST_EDGE_M = -3;

// The server here is the page's router, which a service worker would answer past: blocked, and hidden from the page,
// which otherwise meets a registration that gives nothing.
test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

/** Opens the kept data of the challenge, which starts folded. */
async function openData(page: Page, traits: DeviceTraits): Promise<void> {
  const fold = button(page, /twoje dane/i);
  if ((await fold.getAttribute("aria-expanded")) === "false") await press(fold, traits);
}
const storedChallenge = (page: Page) => storedSave(page, CHALLENGE_KEY);

async function leaveTheGate(page: Page, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? startWithTouch(page, await centerOf(button(page, TEXT.leftPad))) : startWithMouse(page));
}

/** The menu over the jump: by key on a computer, where the mouse belongs to the jumper while one is under way. */
async function openMenuOfJump(page: Page, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? press(button(page, TEXT.pause), traits) : page.keyboard.press("Escape"));
}

/** Leaves the jump by its menu, which says what that costs. */
async function leaveJump(page: Page, traits: DeviceTraits, cost: string): Promise<void> {
  await openMenuOfJump(page, traits);
  await expect(page.getByText(cost, { exact: true })).toBeVisible();
  await expect(button(page, BACK_TO_CHALLENGE)).toHaveAccessibleDescription(cost);
  await letGo(page);
  await press(button(page, BACK_TO_CHALLENGE), traits);
  await expect(heading(page)).toBeVisible();
}

/** One attempt left in the air, which uses it up. */
async function useAttempt(page: Page, traits: DeviceTraits): Promise<void> {
  await startAttempt(page, traits);
  await aimBeforeStart(page, "edge", PAST_EDGE_M);
  await leaveTheGate(page, traits);
  await runTo(page, "edge", PAST_EDGE_M);
  await leaveJump(page, traits, "Próba jest już zużyta: po wyjściu ten skok przepadnie.");
}

test("a whole jump of the challenge goes into the table under the player's name", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await expect(attemptsLeft(page, 3)).toBeVisible();

  // Without a name the button says what is missing and hands over the field.
  await press(startButton(page), traits);
  await expect(page.getByText("Do skoku potrzebne jest imię do tabeli.")).toBeVisible();
  await expect(nameField(page)).toBeFocused();

  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  const outcome = await playJump(page, traits);
  await goOn(page, traits);

  await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
  await expect(said(page, /^Wynik skoku: /)).toBeVisible();
  await expect(heading(page)).toHaveAccessibleDescription(/Miejsce w tabeli: 1\./);
  await expect(page.locator(".challenge-best-distance")).toContainText(outcome.distance ?? "");
  await expect(attemptsLeft(page, 2)).toBeVisible();
  await press(button(page, "Tabela dnia"), traits);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("Ala");
  await expect(rows(page)).toContainText(outcome.distance ?? "");
  // The jumps of the day are not watched while it lasts.
  await expect(rows(page).getByRole("button")).toHaveCount(0);
  // All rows are shown: no action that would change nothing is offered, and going back is the main action.
  await expect(button(page, "Moje miejsce")).toHaveCount(0);
  await expect(button(page, "Od początku")).toHaveCount(0);
  await expect(button(page, "Cała tabela")).toHaveCount(0);
  await expect(button(page, "Wstecz")).toHaveClass(/main-action/);

  // Coming back from the table leads to the result, with the copy and the attempts still there.
  await press(button(page, "Wstecz"), traits);
  await expect(page.locator(".challenge-best-distance")).toBeVisible();
  await expect(button(page, "Kopiuj wynik")).toBeVisible();
  await expect(page.locator(".challenge-attempts")).toBeVisible();
  // Leaving the result for the day's screen keeps it away when the challenge is opened again.
  await press(button(page, "Wróć do wyzwania dnia"), traits);
  await expect(nameField(page)).toBeVisible();
  await expect(page.locator(".challenge-best-distance")).toHaveCount(0);
  await expect(button(page, "Kalendarz")).toBeVisible();
  await backToMenu(page, traits);
  await openChallenge(page, traits);
  await expect(page.locator(".challenge-best-distance")).toHaveCount(0);
  await expect(attemptsLeft(page, 2)).toBeVisible();
});

test("a name the table would not show starts no attempt", async ({ page, traits }) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  const [refused = ""] = BLOCKED_PARTS;
  await nameField(page).fill(refused);
  await press(startButton(page), traits);

  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveAccessibleDescription("To imię nie może trafić do tabeli: potrzebne jest inne.");
  await expect(nameField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(jumpCanvas(page)).toHaveCount(0);
  expect(net.posts).toEqual([]);

  // Another name is not the one refused.
  await nameField(page).fill("Ala");
  await expect(nameField(page)).toHaveAttribute("aria-invalid", "false");
  await expect(nameField(page)).toHaveAccessibleDescription("");
});

test("leaving on the inrun costs nothing and leaving in the air costs the attempt", async ({ page, traits }) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");

  await startAttempt(page, traits);
  await stopNearTheEdge(page);
  await leaveTheGate(page, traits);
  await nearTheEdge(page);
  await leaveJump(page, traits, "Wyjście przed progiem nie zużywa próby.");
  await expect(attemptsLeft(page, 3)).toBeVisible();

  await useAttempt(page, traits);
  await expect(attemptsLeft(page, 2)).toBeVisible();
  // The attempt left on the inrun was still open: the server was asked for one start only.
  expect(net.posts.filter((post) => post.action === "attempt")).toHaveLength(1);
});

test("a day has three attempts and no more", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  for (const left of [2, 1]) {
    await useAttempt(page, traits);
    await expect(attemptsLeft(page, left)).toBeVisible();
  }
  await useAttempt(page, traits);
  await expect(page.getByText("Dzisiejsze próby są już wykorzystane.")).toBeVisible();
  await expect(startButton(page)).toHaveCount(0);
  // Nothing left to name: no jump of the day is in the table.
  await expect(nameField(page)).toHaveCount(0);
});

test("a name in the table is changed without a jump, and tells players of one name apart", async ({ page, traits }) => {
  const dayMs = dayStartMs(dayAt(Date.now())) ?? 0;
  const api = await apiWithJumps([
    { key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayMs },
    { key: playerKeyFrom(new Uint8Array(32).fill(8)), name: "Ala", startMs: dayMs },
  ]);
  // The other attempts are used as well: the name can be changed when there is no jump left to bring it.
  for (const attempt of ["00000000-0000-4000-8000-000000000002", "00000000-0000-4000-8000-000000000003"]) {
    await api.start(OTHER_PLAYER_KEY, dayAt(dayMs), attempt);
    await api.post("use", OTHER_PLAYER_KEY, { day: dayAt(dayMs), attempt });
  }
  const { net } = await serveChallenge(page, api);
  await openMenu(page);
  await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Jussi", days: [dayAt(dayMs)], pending: null });
  await openChallenge(page, traits);
  const change = button(page, "Zmień imię");
  const own = page.locator("tr.challenge-own-row");
  await expect(own).toContainText("Jussi");
  const last = await own.locator(".challenge-name-text").evaluate((element) => {
    const style = getComputedStyle(element);
    return { color: style.color, fontSize: style.fontSize };
  });
  const rowSize = await own.locator(".challenge-distance").evaluate((element) => getComputedStyle(element).fontSize);
  expect(last.color, "the name of the player's row takes the row's colour").toBe("rgb(64, 232, 236)");
  expect(last.fontSize, "the name of the player's row is the table's size").toBe(rowSize);
  await expect(change).toHaveCount(0);

  const [refused = ""] = BLOCKED_PARTS;
  await nameField(page).fill(refused);
  await press(change, traits);
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveAttribute("aria-invalid", "true");
  expect(net.posts).toEqual([]);

  await nameField(page).fill("Ala");
  await press(change, traits);
  await expect(own).toContainText(/Ala\s+[0-9A-F]{3}/);
  await expect(page.locator("tr.challenge-row:not(.challenge-own-row)")).toContainText(/Ala\s+[0-9A-F]{3}/);
  await expect(change).toHaveCount(0);
  await expect(page.getByText("Imię w tabeli jest zmienione.")).toBeFocused();
  await expect(page.getByText("Dzisiejsze próby są już wykorzystane.")).toBeVisible();
  expect(net.posts).toEqual([{ action: "name", body: { day: dayAt(dayMs), name: "Ala" } }]);
  expect(await storedChallenge(page)).toMatchObject({ name: "Ala" });

  // With the results goes what was said of the name in them.
  await openData(page, traits);
  await press(button(page, "Usuń moje wyniki"), traits);
  await press(button(page, "Na pewno usunąć twoje wyniki?"), traits);
  await expect(own).toHaveCount(0);
  await expect(page.getByText("Imię w tabeli jest zmienione.")).toHaveCount(0);
});

test("a kept jump arrives before the name is changed, as it brings its own", async ({ page, traits }) => {
  const dayMs = dayStartMs(dayAt(Date.now())) ?? 0;
  const day = dayAt(dayMs);
  await serveChallenge(page, await apiWithJumps([{ key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayMs }]));
  const arrived: string[] = [];
  const result = { distanceM: 10, points: 5, fell: false, place: 1, attemptsLeft: 1 };
  await page.route("**/api/challenge/jump", (route) => {
    arrived.push("jump");
    return route.fulfill({ json: result });
  });
  const release = await hold(page, "jump");
  await page.route("**/api/challenge/name", (route) => {
    arrived.push("name");
    return route.fallback();
  });
  await openMenu(page);
  const attempt = "00000000-0000-4000-8000-000000000002";
  const pending = { day, attempt, name: "Jussi", inputs: "", revision: CHALLENGE_REVISION };
  await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Jussi", days: [day], pending });
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await press(button(page, "Zmień imię"), traits);
  await expect(button(page, "Pytam serwer…")).toBeVisible();
  release();
  await expect(rows(page)).toContainText("Ala");
  expect(arrived).toEqual(["jump", "name"]);
});

test("the jumps of a past day can be watched, and the way back is to that day", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());

  await openMenu(page);
  await keepChallenge(page, {
    key: OTHER_PLAYER_KEY,
    name: "Jussi",
    days: [dayAt(Date.now() - DAY_MS)],
    pending: null,
  });
  await openChallengeCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toContainText("Jussi");
  const own = page.locator("tr.challenge-own-row");
  await expect(own, "the player's own row is marked on a past day").toContainText("Jussi");
  await expect(own.getByRole("img", { name: "twój wiersz" })).toBeVisible();
  await expect(page.getByText("Ten dzień już się skończył.")).toBeVisible();
  await expect(startButton(page)).toHaveCount(0);
  await press(button(page, "Obejrzyj skok: 1. Jussi"), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await press(page.locator(".replay-controls").getByRole("button", { name: BACK_TO_CHALLENGE }), traits);
  await expect(heading(page)).toBeVisible();
  await expect(rows(page)).toContainText("Jussi");
  await expect(button(page, "Następny")).toHaveAttribute("aria-disabled", "false");
});

test("a clock a day ahead adds no day to the calendar on the way back from a replay", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await page.clock.install({ time: Date.now() + DAY_MS });
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await press(button(page, "Obejrzyj skok: 1. Jussi"), traits);
  await press(page.locator(".replay-controls").getByRole("button", { name: BACK_TO_CHALLENGE }), traits);
  await expect(rows(page)).toContainText("Jussi");
  // Today of the server and the 30 days before it.
  await expect(calendarDays(page)).toHaveCount(31);
});

test("the player's results are deleted on a second press, and the used attempt stays used", async ({
  page,
  traits,
}) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await useAttempt(page, traits);

  await challengeTableHere(page);
  await openData(page, traits);
  await press(button(page, "Usuń moje wyniki"), traits);
  await press(button(page, "Na pewno usunąć twoje wyniki?"), traits);
  await expect(page.getByText("Wyniki są usunięte. Wykorzystane dziś próby zostają wykorzystane.")).toBeVisible();
  await expect(nameField(page)).toHaveValue("");
  await expect(button(page, "Usuń moje wyniki")).toHaveCount(0);
  await expect(attemptsLeft(page, 2)).toBeVisible();
  expect(net.posts.filter((post) => post.action === "forget").map((post) => post.body)).toEqual([
    { day: dayAt(Date.now()) },
  ]);
  expect(await storedChallenge(page)).toMatchObject({ name: "", days: [], pending: null });
});

test.describe("without the server", () => {
  // What the browsers log for a request that found no network.
  test.use({ expectedProblems: /ERR_INTERNET_DISCONNECTED/ });

  test("the challenge says so, and the rest of the game works", async ({ page, traits }) => {
    const { net } = await serveChallenge(page);
    net.down = true;
    await openMenu(page);
    await openChallenge(page, traits);
    await expect(page.getByText("Brak połączenia", { exact: true })).toBeVisible();

    net.down = false;
    const release = await hold(page, "today");
    await press(button(page, "Spróbuj ponownie"), traits);
    // While it asks, the screen says so, and the button stays with its focus.
    await expect(said(page, "Wczytuję tabelę…")).toBeVisible();
    await expect(button(page, "Spróbuj ponownie")).toHaveAttribute("aria-disabled", "true");
    await expect(button(page, "Spróbuj ponownie")).toBeFocused();
    release();
    await expect(attemptsLeft(page, 3)).toBeVisible();
    await expect(heading(page)).toBeFocused();

    await backToMenu(page, traits);
    await openHillList(page, traits);
    await expect(builtInHill(page)).toBeVisible();
  });

  test("the calendar and the kept data stand without a table, and the results can be deleted", async ({
    page,
    traits,
  }) => {
    const { net } = await serveChallenge(page);
    net.down = true;
    await openMenu(page);
    await keepChallenge(page, {
      key: OTHER_PLAYER_KEY,
      name: "Ala",
      days: [dayAt(Date.now())],
      pending: null,
    });
    await openChallenge(page, traits);
    await expect(page.getByText("Brak połączenia", { exact: true })).toBeVisible();
    await expect(button(page, "Kalendarz")).toBeVisible();
    await expect(button(page, "twoje dane")).toBeVisible();
    await openData(page, traits);
    await expect(button(page, "Usuń moje wyniki")).toBeVisible();
  });

  test("a finished jump waits, also over a reload, and goes out once the network is back", async ({
    context,
    page,
    traits,
  }) => {
    const { net } = await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    net.down = true;
    await playJump(page, traits);
    await goOn(page, traits);
    await expect(page.getByText(WAITING, { exact: true })).toBeVisible();
    await press(button(page, "Wyślij ponownie"), traits);
    await expect(page.getByText(WAITING, { exact: true })).toBeVisible();

    await reloadGame(page);
    // The screen sends the jump as it opens. Only once that has failed is the word of the browser what sends it below.
    const sentAgain = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/challenge/jump"));
    await openChallenge(page, traits);
    await sentAgain;
    await expect(page.getByText(WAITING, { exact: true })).toBeVisible();
    await expect(button(page, "Wyślij ponownie")).not.toHaveAttribute("aria-disabled", "true");

    net.down = false;
    // The browser's own word that the network is back sends it, with no press.
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
    await expect(rows(page)).toContainText("Ala");
    expect(await storedChallenge(page)).toMatchObject({ pending: null });
  });

  test("a kept jump goes out as the game starts, without a visit to the challenge", async ({ page, traits }) => {
    await keepAJump(page, traits);
    await reloadGame(page);
    await expect.poll(() => storedChallenge(page)).toMatchObject({ pending: null });
  });

  test("a jump sent again after leaving the result is announced on the day's screen", async ({ page, traits }) => {
    await keepAJump(page, traits);
    await press(button(page, "Wróć do wyzwania dnia"), traits);
    await expect(button(page, "Kalendarz")).toBeVisible();
    await expect(button(page, "twoje dane")).toBeVisible();
    await press(button(page, "Wyślij ponownie"), traits);
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
  });

  test("the focus stays on the heading when the table arrives after its screen", async ({ page, traits }) => {
    await keepAJump(page, traits);
    const release = await hold(page, "today");
    await press(button(page, "Tabela dnia"), traits);
    await expect(button(page, "Wstecz")).toBeVisible();
    await expect(heading(page)).toBeFocused();
    release();
    await expect(page.locator(".challenge-table-screen")).toBeVisible();
    await expect(heading(page)).toBeFocused();
  });

  test("the button that sends again stays with the focus while it sends", async ({ page, traits }) => {
    await keepAJump(page, traits);
    const release = await hold(page, "jump");
    await press(button(page, "Wyślij ponownie"), traits);
    await expect(button(page, "Wyślij ponownie")).toHaveAttribute("aria-disabled", "true");
    await expect(button(page, "Wyślij ponownie")).toBeFocused();
    release();
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeFocused();
  });

  test("the focus stays with that button when the network's return sends the jump", async ({
    context,
    page,
    traits,
  }) => {
    await keepAJump(page, traits);
    const release = await hold(page, "jump");
    await button(page, "Wyślij ponownie").focus();
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(button(page, "Wyślij ponownie")).toHaveAttribute("aria-disabled", "true");
    await expect(button(page, "Wyślij ponownie")).toBeFocused();
    release();
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeFocused();
  });

  test("a jump sent again while another day is looked at is told there", async ({ page, traits }) => {
    await keepAJump(page, traits);
    await press(button(page, "Wróć do wyzwania dnia"), traits);
    await unfoldCalendar(page, traits);
    await press(button(page, "Poprzedni"), traits);
    // Today's table stays until the other day's is here.
    await expect(startButton(page)).toHaveCount(0);
    await press(button(page, "Wyślij ponownie"), traits);
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeFocused();
    // On that day only: the place is one in the table of the jump's own day.
    await press(button(page, "Poprzedni"), traits);
    await expect(said(page, "Miejsce w tabeli: 1.")).toHaveCount(0);
  });

  test.describe("and with a refusal", () => {
    // The page's router refuses the jump in place of the server, which then does not know its attempt (404).
    test.use({ expectedProblems: /ERR_INTERNET_DISCONNECTED|status of (404|410)/ });

    test("of the kept jump, it is read before the next attempt starts", async ({ page, traits }) => {
      const net = await keepAJump(page, traits);
      await refuse(page, "jump", "expired");
      await press(button(page, "Tabela dnia"), traits);
      await press(button(page, "Wstecz"), traits);
      await expect(page.locator(".challenge-best-distance")).toBeVisible();
      await press(startButton(page), traits);
      await expect(said(page, "Skoku nie dało się zapisać: od startu próby minęło ponad 15 minut.")).toBeVisible();
      expect(net.posts.filter((post) => post.action === "attempt")).toHaveLength(1);
      // The refused jump is no attempt of the day any more: the next one takes its number, alone and the best.
      await page.unroute("**/api/challenge/jump");
      await startAttempt(page, traits);
      await playJump(page, traits);
      await goOn(page, traits);
      const attempts = page.locator(".challenge-attempts tbody tr");
      await expect(attempts).toHaveCount(1);
      await expect(attempts).toContainText("1 najlepsza");
    });
  });

  test("a jumper who waits on the gate too long is told so without the server", async ({ page, traits }) => {
    await page.addInitScript(() => {
      const now = Date.now.bind(Date);
      Date.now = () => now() + Number(Reflect.get(globalThis, "aheadMs") ?? 0);
    });
    const { net } = await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    net.down = true;
    net.aheadMs = 14 * 60_000;
    await page.evaluate(() => Reflect.set(globalThis, "aheadMs", 14 * 60_000));
    await expect(heading(page)).toBeVisible();
    await expect(said(page, /Próba nie została zużyta\./)).toBeVisible();
  });

  test("the day of an attempt is kept though the answer to its start is lost", async ({ page, traits }) => {
    await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await page.route("**/api/challenge/attempt", (route) => route.abort("internetdisconnected"));
    await press(startButton(page), traits);
    await expect(said(page, OFFLINE)).toBeVisible();
    expect(await storedChallenge(page)).toMatchObject({ days: [dayAt(Date.now())] });
  });

  test("a table that does not come again leaves the name and the jump in place", async ({ page, traits }) => {
    await serveChallenge(page);
    await openMenu(page);
    await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Ala", days: [dayAt(Date.now())], pending: null });
    await openChallenge(page, traits);
    await expect(startButton(page)).toBeVisible();
    await page.route("**/api/challenge/today", (route) => route.abort("internetdisconnected"));
    await openData(page, traits);
    await press(button(page, "Usuń moje wyniki"), traits);
    await press(button(page, "Na pewno usunąć twoje wyniki?"), traits);

    await expect(said(page, OFFLINE)).toBeVisible();
    await expect(button(page, "Spróbuj ponownie")).toBeVisible();
    await expect(nameField(page)).toBeVisible();
    await expect(startButton(page)).toBeVisible();
  });
});

test("a change of day is said, and the button pressed stays on the screen", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await expect(startButton(page)).toBeVisible();
  // Nothing is said of the day the screen opens on.
  await expect(said(page, "Dziś:")).toHaveCount(0);

  const release = await hold(page, dayAt(Date.now() - DAY_MS));
  await press(button(page, "Poprzedni"), traits);
  await expect(said(page, "Wczytuję tabelę…")).toHaveCount(1);
  // The table before stays until the new one is here, so the page keeps its height.
  await expect(page.getByRole("region", { name: "Tabela" })).toBeVisible();
  await expect(button(page, "Poprzedni")).toBeInViewport();
  release();
  await expect(rows(page)).toContainText("Jussi");
  const past = await page.getByRole("heading", { level: 2 }).first().innerText();
  await expect(said(page, past)).toHaveCount(1);
  await expect(button(page, "Poprzedni")).toBeInViewport();

  await press(button(page, "Następny"), traits);
  await expect(said(page, "Dziś:")).toHaveCount(1);
  await expect(button(page, "Następny")).toBeInViewport();
});

test("a day already said is not said again when its table is asked for anew", async ({ page, traits }) => {
  await openPastChallengeDay(page, traits);
  const past = await page.getByRole("heading", { level: 2 }).first().innerText();
  await expect(said(page, past)).toHaveCount(1);
  await openData(page, traits);
  await press(button(page, "Usuń moje wyniki"), traits);
  await press(button(page, "Na pewno usunąć twoje wyniki?"), traits);
  await expect(rows(page)).toHaveCount(0);
  await expect(said(page, past)).toHaveCount(0);
});

test("the table of a new day leaves the focus on its heading", async ({ page, traits }) => {
  // The page's own clock, so that the test can bring the end of the day.
  await page.clock.install();
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await expect(startButton(page)).toBeVisible();
  const fold = page.getByRole("region", { name: "Tabela" }).getByRole("button", { name: /^Tabela/ });
  await fold.focus();

  net.aheadMs = DAY_MS;
  await page.clock.fastForward(DAY_MS);
  await expect(said(page, "Tamten dzień się skończył: poniżej jest nowa skocznia.")).toBeVisible();
  await expect(fold).toBeFocused();
});

test("the jumps of a day can be watched as soon as the server gives them", async ({ page, traits }) => {
  // Five minutes past midnight, for the page and the server: the jumps of the day before are given from 0:15.
  const MINUTE_MS = 60_000;
  const atMs = (dayStartMs(dayAt(Date.now())) ?? 0) + 5 * MINUTE_MS;
  const { net } = await serveChallenge(page, await apiWithYesterdaysJump());
  net.aheadMs = atMs - Date.now();
  await page.clock.install({ time: atMs });
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await expect(rows(page)).toHaveCount(1);
  const watch = rows(page).getByRole("button");
  await expect(watch).toHaveCount(0);
  const later = page.getByText("Skoki z tego dnia można obejrzeć 15 minut po jego zakończeniu.");
  await expect(later).toBeVisible();

  net.aheadMs += 11 * MINUTE_MS;
  await page.clock.fastForward(11 * MINUTE_MS);
  await expect(watch).toHaveCount(1);
  await expect(later).toHaveCount(0);
});

test("the results are not deleted while a start is still being asked for", async ({ page, traits }) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Ala", days: [], pending: null });
  await openChallenge(page, traits);
  await openData(page, traits);
  const forget = button(page, "Usuń moje wyniki");
  const release = await hold(page, "attempt");
  await press(startButton(page), traits);
  await expect(forget).toHaveAttribute("aria-disabled", "true");
  // Both presses of a deletion, sent to the button itself: one by the pointer would wait until it is available.
  await forget.dispatchEvent("click");
  await forget.dispatchEvent("click");
  release();
  await expect(jumpCanvas(page)).toBeVisible();
  expect(net.posts.map((post) => post.action)).toEqual(["attempt"]);
});

test("the end of a day is said once", async ({ page, traits }) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await expect(startButton(page)).toBeVisible();
  const ended = said(page, "Tamten dzień się skończył: poniżej jest nowa skocznia.");
  const lookBack = async () => {
    await press(button(page, "Poprzedni"), traits);
    await expect(startButton(page)).toHaveCount(0);
    await press(button(page, "Następny"), traits);
    await expect(startButton(page)).toBeVisible();
  };

  net.aheadMs = DAY_MS;
  await lookBack();
  await expect(ended).toHaveCount(1);
  await lookBack();
  await expect(ended).toHaveCount(0);
});

test("a day that ends before the way back from the result is said to be over", async ({ page, traits }) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  await playJump(page, traits);
  net.aheadMs = DAY_MS;
  await goOn(page, traits);
  await expect(said(page, "Tamten dzień się skończył: poniżej jest nowa skocznia.")).toBeVisible();
  await expect(startButton(page)).toBeVisible();
});

test("the result of a jump is told on its own day only", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallengeCalendar(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  await playJump(page, traits);
  await goOn(page, traits);
  await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
  await press(button(page, "Wróć do wyzwania dnia"), traits);

  await press(button(page, "Poprzedni"), traits);
  await expect(startButton(page)).toHaveCount(0);
  await expect(said(page, "Miejsce w tabeli: 1.")).toHaveCount(0);
  await press(button(page, "Następny"), traits);
  await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
});

test("an attempt left open goes with the deleted results, and the next jump takes a new one", async ({
  page,
  traits,
}) => {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  // By the button: on the gate the mouse is still free, and a key pressed this early can come before its listener.
  await press(button(page, TEXT.pause), traits);
  await press(
    page.getByRole("dialog", { name: "Menu skoku" }).getByRole("button", { name: BACK_TO_CHALLENGE }),
    traits,
  );

  await challengeTableHere(page);
  await openData(page, traits);
  await press(button(page, "Usuń moje wyniki"), traits);
  const release = await hold(page, "forget");
  await press(button(page, "Na pewno usunąć twoje wyniki?"), traits);
  // Nothing starts while the results are being deleted.
  await expect(startButton(page)).toHaveAttribute("aria-disabled", "true");
  await nameField(page).fill("Ala");
  // Sent to the button itself: a press by the pointer would wait until it is available.
  await startButton(page).dispatchEvent("click");
  release();
  await expect(startButton(page)).toHaveAttribute("aria-disabled", "false");

  await startAttempt(page, traits);
  await playJump(page, traits);
  await goOn(page, traits);
  await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
  expect(net.posts.filter((post) => post.action === "attempt")).toHaveLength(2);
});

for (const [when, aheadMs, deviceAheadMs] of [
  ["", 14 * 60_000, 14 * 60_000],
  [", also when the day has ended meanwhile", DAY_MS, DAY_MS],
  [", also on a device with another date than the server", 14 * 60_000, DAY_MS],
] as const) {
  test(`a jumper who stays on the gate too long is led back with no attempt used${when}`, async ({ page, traits }) => {
    // The device's clock, which the test puts ahead while the jumper waits.
    await page.addInitScript(() => {
      const now = Date.now.bind(Date);
      Date.now = () => now() + Number(Reflect.get(globalThis, "aheadMs") ?? 0);
    });
    const { net } = await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    net.aheadMs = aheadMs;
    await page.evaluate((ms) => Reflect.set(globalThis, "aheadMs", ms), deviceAheadMs);

    await expect(heading(page)).toBeVisible();
    await expect(said(page, /Próba nie została zużyta\./)).toBeVisible();
    await expect(heading(page)).toHaveAccessibleDescription(/Próba nie została zużyta\./);
    await expect(attemptsLeft(page, 3)).toBeVisible();
    expect(net.posts.map((post) => post.action)).toEqual(["attempt"]);
  });
}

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
