import type { Page } from "@playwright/test";
import { BLOCKED_PARTS } from "../src/challenge/blocked-words";
import { DAY_MS, dayAt, dayStartMs } from "../src/challenge/challenge-day";
import { playerKeyFrom } from "../src/challenge/challenge-client";
import { CHALLENGE_REVISION } from "../src/challenge/challenge-rules";
import {
  backToMenu,
  builtInHill,
  button,
  jumpCanvas,
  keepChallenge,
  openHillList,
  openMenu,
  openPastChallengeDay,
  press,
  reloadGame,
  storedSave,
  TEXT,
} from "./support/app";
import { memoryApi } from "../src/server/test-support/memory-api";
import {
  apiWithJumps,
  apiWithYesterdaysJump,
  hold,
  OTHER_PLAYER_KEY,
  refuse,
  serveChallenge,
  tablesAsked,
} from "./support/challenge-server";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { letGo, runTo } from "./support/frame-gate";
import { centerOf, frameNow, playJump, startWithMouse, startWithTouch, whenReached } from "./support/jump";
import { CHALLENGE_KEY } from "../src/storage/save-store";

const START = "Skacz";
const BACK_TO_CHALLENGE = "Wróć do wyzwania dnia";
const OFFLINE = "Brak połączenia z serwerem. Reszta gry działa bez sieci.";
const WAITING = "Skok czeka na wysłanie. Serwer przyjmie go przez 15 minut od startu próby.";
/** Past the edge of the takeoff by this much, the attempt is used. */
const PAST_EDGE_M = -3;

// The server here is the page's router, which a service worker would answer past: blocked, and hidden from the page,
// which otherwise meets a registration that gives nothing.
test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

const heading = (page: Page) => page.getByRole("heading", { name: TEXT.challenge, level: 1 });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Imię w tabeli" });
const rows = (page: Page) => page.getByRole("region", { name: "Tabela" }).getByRole("listitem");
const calendarDays = (page: Page) => page.getByRole("group", { name: "Kalendarz" }).getByRole("radio");
const attemptsLeft = (page: Page, count: number) => page.getByText(`Pozostałe próby: ${count}`, { exact: true });
const startButton = (page: Page) => page.getByRole("button", { name: START, exact: true });
const said = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const storedChallenge = (page: Page) => storedSave(page, CHALLENGE_KEY);

async function openChallenge(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.challenge), traits);
  await expect(heading(page)).toBeVisible();
}

/** Opens the jump of an attempt under the name already in the field, and leaves the gate. */
async function startAttempt(page: Page, traits: DeviceTraits): Promise<void> {
  await press(startButton(page), traits);
  await expect(jumpCanvas(page)).toBeVisible();
}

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
  await leaveTheGate(page, traits);
  await runTo(page, "edge", PAST_EDGE_M);
  await leaveJump(page, traits, "Próba jest już zużyta: po wyjściu ten skok przepadnie.");
}

/** After the result, a press of the jump goes back to the challenge. */
async function goOn(page: Page, traits: DeviceTraits): Promise<void> {
  await press(traits.touch ? button(page, TEXT.leftPad) : jumpCanvas(page), traits);
  await expect(heading(page)).toBeVisible();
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
  await expect(attemptsLeft(page, 2)).toHaveCount(1);
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("1. Ala (ty)");
  await expect(rows(page)).toContainText(outcome.distance ?? "");
  // The jumps of the day are not watched while it lasts.
  await expect(rows(page).getByRole("button")).toHaveCount(0);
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
  await leaveTheGate(page, traits);
  await whenReached(page, (await frameNow(page)) + 5);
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
  for (const left of [2, 1, 0]) {
    await useAttempt(page, traits);
    await expect(attemptsLeft(page, left)).toBeVisible();
  }
  await expect(page.getByText("Dzisiejsze próby są już wykorzystane.")).toBeVisible();
  await expect(page.getByRole("button", { name: START, exact: true })).toHaveCount(0);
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
  const own = rows(page).filter({ hasText: "(ty)" });
  await expect(own).toContainText("Jussi (ty)");
  await expect(change).toHaveCount(0);

  const [refused = ""] = BLOCKED_PARTS;
  await nameField(page).fill(refused);
  await press(change, traits);
  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveAttribute("aria-invalid", "true");
  expect(net.posts).toEqual([]);

  await nameField(page).fill("Ala");
  await press(change, traits);
  await expect(own).toContainText(/Ala \(ty\) · [0-9A-F]{3}/);
  await expect(rows(page).filter({ hasNotText: "(ty)" })).toContainText(/Ala · [0-9A-F]{3}/);
  await expect(change).toHaveCount(0);
  await expect(page.getByText("Imię w tabeli jest zmienione.")).toBeFocused();
  await expect(attemptsLeft(page, 0)).toBeVisible();
  expect(net.posts).toEqual([{ action: "name", body: { day: dayAt(dayMs), name: "Ala" } }]);
  expect(await storedChallenge(page)).toMatchObject({ name: "Ala" });

  // With the results goes what was said of the name in them.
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
  await expect(rows(page)).toContainText("1. Ala (ty)");
  expect(arrived).toEqual(["jump", "name"]);
});

test("the jumps of a past day can be watched, and the way back is to that day", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());

  await openMenu(page);
  await openChallenge(page, traits);
  await press(button(page, "Poprzedni dzień"), traits);
  await expect(rows(page)).toContainText("1. Jussi");
  await expect(page.getByText("Ten dzień już się skończył.")).toBeVisible();
  await expect(startButton(page)).toHaveCount(0);
  await press(button(page, "Obejrzyj skok: 1. Jussi"), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  // By the button: a key pressed the moment the picture is there can come before the jump listens for it.
  await press(button(page, TEXT.pause), traits);
  await press(button(page, BACK_TO_CHALLENGE), traits);
  await expect(heading(page)).toBeVisible();
  await expect(rows(page)).toContainText("1. Jussi");
  await expect(button(page, "Następny dzień")).toHaveAttribute("aria-disabled", "false");
});

test("a clock a day ahead adds no day to the calendar on the way back from a replay", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await page.clock.install({ time: Date.now() + DAY_MS });
  await openMenu(page);
  await openChallenge(page, traits);
  await press(button(page, "Poprzedni dzień"), traits);
  await press(button(page, "Obejrzyj skok: 1. Jussi"), traits);
  await press(button(page, TEXT.pause), traits);
  await press(button(page, BACK_TO_CHALLENGE), traits);
  await expect(rows(page)).toContainText("1. Jussi");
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
    await expect(page.getByText(OFFLINE, { exact: true })).toBeVisible();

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
    await openChallenge(page, traits);
    await expect(page.getByText(WAITING, { exact: true })).toBeVisible();

    net.down = false;
    // The browser's own word that the network is back sends it, with no press.
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();
    await expect(rows(page)).toContainText("1. Ala (ty)");
    expect(await storedChallenge(page)).toMatchObject({ pending: null });
  });

  /** A jump played while the network is away, so that the device keeps it; the server comes back after it. */
  async function keepAJump(page: Page, traits: DeviceTraits) {
    const { net } = await serveChallenge(page);
    await openMenu(page);
    await openChallenge(page, traits);
    await nameField(page).fill("Ala");
    await startAttempt(page, traits);
    net.down = true;
    await playJump(page, traits);
    await goOn(page, traits);
    await expect(page.getByText(WAITING, { exact: true })).toBeVisible();
    await expect(page.getByText(OFFLINE, { exact: true })).toBeVisible();
    net.down = false;
    return net;
  }

  test("a kept jump goes out as the game starts, without a visit to the challenge", async ({ page, traits }) => {
    await keepAJump(page, traits);
    await reloadGame(page);
    await expect.poll(() => storedChallenge(page)).toMatchObject({ pending: null });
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
    await press(button(page, "Poprzedni dzień"), traits);
    // Today's table stays until the other day's is here.
    await expect(startButton(page)).toHaveCount(0);
    await press(button(page, "Wyślij ponownie"), traits);
    await expect(said(page, "Miejsce w tabeli: 1.")).toBeFocused();
    // On that day only: the place is one in the table of the jump's own day.
    await press(button(page, "Poprzedni dzień"), traits);
    await expect(said(page, "Miejsce w tabeli: 1.")).toHaveCount(0);
  });

  test.describe("and with a refusal", () => {
    test.use({ expectedProblems: /ERR_INTERNET_DISCONNECTED|status of 410/ });

    test("of the kept jump, it is read before the next attempt starts", async ({ page, traits }) => {
      const net = await keepAJump(page, traits);
      await refuse(page, "jump", "expired");
      await press(startButton(page), traits);
      await expect(said(page, "Skoku nie dało się zapisać: od startu próby minęło ponad 15 minut.")).toBeVisible();
      expect(net.posts.filter((post) => post.action === "attempt")).toHaveLength(1);
      await startAttempt(page, traits);
    });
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
  await openChallenge(page, traits);
  await expect(startButton(page)).toBeVisible();
  // Nothing is said of the day the screen opens on.
  await expect(said(page, "Dziś:")).toHaveCount(0);

  const release = await hold(page, dayAt(Date.now() - DAY_MS));
  await press(button(page, "Poprzedni dzień"), traits);
  await expect(said(page, "Wczytuję tabelę…")).toHaveCount(1);
  // The table before stays until the new one is here, so the page keeps its height.
  await expect(page.getByRole("region", { name: "Tabela" })).toBeVisible();
  await expect(button(page, "Poprzedni dzień")).toBeInViewport();
  release();
  await expect(rows(page)).toContainText("1. Jussi");
  const past = await page.getByRole("heading", { level: 2 }).first().innerText();
  await expect(said(page, past)).toHaveCount(1);
  await expect(button(page, "Poprzedni dzień")).toBeInViewport();

  await press(button(page, "Następny dzień"), traits);
  await expect(said(page, "Dziś:")).toHaveCount(1);
  await expect(button(page, "Następny dzień")).toBeInViewport();
});

test("the calendar and the buttons go straight to a day, to the first one and back to today", async ({
  page,
  traits,
}) => {
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallenge(page, traits);
  const days = calendarDays(page);
  // Today and the 30 days the server keeps.
  await expect(days).toHaveCount(31);
  await expect(days.last()).toBeChecked();
  await expect(button(page, "Dziś")).toHaveAttribute("aria-disabled", "true");

  await press(button(page, "Pierwszy dzień"), traits);
  await expect(days.first()).toBeChecked();
  await expect(page.getByText("Tabela jest jeszcze pusta.")).toBeVisible();
  await expect(button(page, "Pierwszy dzień")).toHaveAttribute("aria-disabled", "true");
  await expect(button(page, "Poprzedni dzień")).toHaveAttribute("aria-disabled", "true");

  await press(page.locator(".calendar-day").nth(-2), traits);
  await expect(days.nth(-2)).toBeChecked();
  await expect(rows(page)).toContainText("1. Jussi");
  await expect(days.nth(-2)).toHaveAccessibleName(await page.getByRole("heading", { level: 2 }).first().innerText());

  await press(button(page, "Dziś"), traits);
  await expect(startButton(page)).toBeVisible();
  await expect(days.last()).toBeChecked();
  await days.last().focus();
  await page.keyboard.press("ArrowLeft");
  await expect(days.nth(-2)).toBeFocused();
  await expect(rows(page)).toContainText("1. Jussi");
});

test("the sections stand equally far from each other", async ({ page, traits }) => {
  /** The heights of the letters and lines of text differ by less. */
  const TOLERANCE_PX = 12;
  /** The space between what is seen of one section and of the next: its text, its fields and its framed buttons. */
  const gaps = async () =>
    page.locator("main").evaluate((main) => {
      const seen = Array.from(main.children)
        .slice(3)
        .filter((section) => getComputedStyle(section).position !== "absolute")
        .map((section) => {
          const framed = Array.from(section.querySelectorAll("input, .small-button, .calendar-day"));
          const texts = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
          const boxes = framed.map((el) => el.getBoundingClientRect());
          for (let text = texts.nextNode(); text !== null; text = texts.nextNode()) {
            if (text.parentElement?.closest(".sr-only") !== null) continue;
            const range = document.createRange();
            range.selectNodeContents(text);
            boxes.push(range.getBoundingClientRect());
          }
          const drawn = boxes.filter((box) => box.height > 0);
          return { top: Math.min(...drawn.map((b) => b.top)), bottom: Math.max(...drawn.map((b) => b.bottom)) };
        });
      return seen.slice(1).map((section, i) => Math.round(section.top - (seen[i]?.bottom ?? 0)));
    });
  const SECTIONS = ["the day", "the ways to other days", "the table", "the kept data", "the way back"];
  await serveChallenge(page, await apiWithYesterdaysJump());
  await openMenu(page);
  await openChallenge(page, traits);
  await expect(startButton(page)).toBeVisible();
  const today = await gaps();
  await press(button(page, "Poprzedni dzień"), traits);
  await expect(rows(page)).toContainText("1. Jussi");
  const past = await gaps();
  await press(button(page, "Kalendarz"), traits);
  await press(button(page, "Tabela (1)"), traits);
  await expect(rows(page)).toHaveCount(0);
  for (const found of [today, past, await gaps()]) {
    expect(found).toHaveLength(SECTIONS.length - 1);
    expect(Math.max(...found) - Math.min(...found), `gaps of ${found.join(", ")} px`).toBeLessThan(TOLERANCE_PX);
  }
});

test("the calendar folds from its heading and stays folded until the game is closed", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  const fold = button(page, "Kalendarz");
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await press(fold, traits);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(calendarDays(page)).toHaveCount(0);
  await expect(button(page, "Poprzedni dzień")).toHaveCount(0);

  await press(button(page, "Wstecz"), traits);
  await openChallenge(page, traits);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await press(fold, traits);
  await expect(calendarDays(page)).toHaveCount(31);
});

test("no day before the challenge began is offered", async ({ page, traits }) => {
  await serveChallenge(page, memoryApi(Date.now(), dayAt(Date.now() - DAY_MS)));
  await openMenu(page);
  await openChallenge(page, traits);
  await expect(calendarDays(page)).toHaveCount(2);
  await press(button(page, "Pierwszy dzień"), traits);
  await expect(calendarDays(page).first()).toBeChecked();
  await expect(button(page, "Poprzedni dzień")).toHaveAttribute("aria-disabled", "true");
});

test("days passed quickly in the calendar are not asked for", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await expect(calendarDays(page)).toHaveCount(31);
  const asked = tablesAsked(page);
  // All in one turn of the page, faster than any key repeats.
  await calendarDays(page).evaluateAll((days: HTMLElement[]) => {
    for (const day of days.slice(5, 25)) day.click();
  });
  await expect(said(page, "Wczytuję tabelę…")).toHaveCount(0);
  await expect(calendarDays(page).nth(24)).toBeChecked();
  await expect.poll(() => asked).toEqual([`/api/challenge/${dayAt(Date.now() - 6 * DAY_MS)}`]);
});

test("a day just chosen is waited for also when a new name reaches the table meanwhile", async ({ page, traits }) => {
  const dayMs = dayStartMs(dayAt(Date.now())) ?? 0;
  await serveChallenge(page, await apiWithJumps([{ key: OTHER_PLAYER_KEY, name: "Jussi", startMs: dayMs }]));
  await page.clock.install();
  await openMenu(page);
  await keepChallenge(page, { key: OTHER_PLAYER_KEY, name: "Jussi", days: [dayAt(dayMs)], pending: null });
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  const release = await hold(page, "name");
  await press(button(page, "Zmień imię"), traits);
  const asked = tablesAsked(page);
  // The page's timers stand still from here on, well before the one that gives the request up.
  await page.clock.pauseAt(Date.now() + 1000);
  await calendarDays(page).nth(-2).dispatchEvent("click");
  const renamed = page.waitForResponse("**/api/challenge/name");
  release();
  await (await renamed).finished();
  // A round trip of the page, after which it has followed the answer, and after its timers one more.
  const settle = () => page.evaluate(() => fetch("/release.json").then((answer) => answer.ok));
  await settle();
  await page.clock.runFor(100);
  await settle();
  expect(asked).toEqual([]);
  await page.clock.runFor(200);
  await expect.poll(() => asked).toEqual([`/api/challenge/${dayAt(dayMs - DAY_MS)}`]);
  // The checks after a test wait for the page's timers.
  await page.clock.resume();
});

test("a day already said is not said again when its table is asked for anew", async ({ page, traits }) => {
  await openPastChallengeDay(page, traits);
  const past = await page.getByRole("heading", { level: 2 }).first().innerText();
  await expect(said(page, past)).toHaveCount(1);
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
  await openChallenge(page, traits);
  await press(button(page, "Poprzedni dzień"), traits);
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
  await openChallenge(page, traits);
  await expect(startButton(page)).toBeVisible();
  const ended = said(page, "Tamten dzień się skończył: poniżej jest nowa skocznia.");
  const lookBack = async () => {
    await press(button(page, "Poprzedni dzień"), traits);
    await expect(startButton(page)).toHaveCount(0);
    await press(button(page, "Następny dzień"), traits);
    await expect(startButton(page)).toBeVisible();
  };

  net.aheadMs = DAY_MS;
  await lookBack();
  await expect(ended).toHaveCount(1);
  await lookBack();
  await expect(ended).toHaveCount(0);
});

test("the result of a jump is told on its own day only", async ({ page, traits }) => {
  await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  await playJump(page, traits);
  await goOn(page, traits);
  await expect(said(page, "Miejsce w tabeli: 1.")).toBeVisible();

  await press(button(page, "Poprzedni dzień"), traits);
  await expect(startButton(page)).toHaveCount(0);
  await expect(said(page, "Miejsce w tabeli: 1.")).toHaveCount(0);
  await press(button(page, "Następny dzień"), traits);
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
  await press(button(page, BACK_TO_CHALLENGE), traits);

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
    await expect(rows(page)).toContainText("1. Ala (ty)");
    await expect(button(page, "Pytam serwer…")).toBeVisible();
    answerName();
    await expect(page.getByText("Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.")).toBeFocused();
    await expect(button(page, "Zmień imię")).toHaveCount(0);
  });

  test("nothing, a kept jump that brings the name leaves the focus on the field", async ({ page, traits }) => {
    const sendJump = await openWithAnotherName(page, traits);
    await button(page, "Zmień imię").focus();
    sendJump();
    await expect(rows(page)).toContainText("1. Ala (ty)");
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

  test("a replay, it is said in a region that was there before", async ({ page, traits }) => {
    await serveChallenge(page, await apiWithYesterdaysJump());
    await openMenu(page);
    await openChallenge(page, traits);
    await press(button(page, "Poprzedni dzień"), traits);
    await expect(rows(page)).toContainText("1. Jussi");
    const region = page.getByRole("region", { name: "Tabela" }).getByRole("status");
    await expect(region).toHaveCount(1);
    await refuse(page, "*/replay/*", "failed");
    await press(button(page, "Obejrzyj skok: 1. Jussi"), traits);
    await expect(region).toHaveText("Serwer nie odpowiedział poprawnie. Możesz spróbować za chwilę.");
  });
});
