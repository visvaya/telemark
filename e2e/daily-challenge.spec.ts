import type { Page } from "@playwright/test";
import { BLOCKED_PARTS } from "../src/challenge/blocked-words";
import { dayAt } from "../src/challenge/challenge-day";
import {
  backToMenu,
  builtInHill,
  button,
  jumpCanvas,
  openHillList,
  openMenu,
  press,
  reloadGame,
  storedSave,
  TEXT,
} from "./support/app";
import { apiWithYesterdaysJump, serveChallenge } from "./support/challenge-server";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { letGo, runTo } from "./support/frame-gate";
import { centerOf, frameNow, playJump, startWithMouse, startWithTouch, whenReached } from "./support/jump";

const START = "Skacz";
const BACK_TO_CHALLENGE = "Wróć do wyzwania dnia";
const OFFLINE = "Brak połączenia z serwerem. Reszta gry działa bez sieci.";
const WAITING = "Skok czeka na wysłanie: brakuje połączenia z serwerem. Nie przepadnie.";
/** Past the edge of the takeoff by this much, the attempt is used. */
const PAST_EDGE_M = -3;

// The server here is the page's router, which a service worker would answer past: blocked, and hidden from the page,
// which otherwise meets a registration that gives nothing.
test.use({ serviceWorkers: "block" });
test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

const heading = (page: Page) => page.getByRole("heading", { name: TEXT.challenge, level: 1 });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Imię w tabeli" });
const rows = (page: Page) => page.getByRole("region", { name: "Tabela" }).getByRole("listitem");
const attemptsLeft = (page: Page, count: number) => page.getByText(`Pozostałe próby: ${count}`, { exact: true });

async function openChallenge(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.challenge), traits);
  await expect(heading(page)).toBeVisible();
}

/** Opens the jump of an attempt under the name already in the field, and leaves the gate. */
async function startAttempt(page: Page, traits: DeviceTraits): Promise<void> {
  await press(page.getByRole("button", { name: START, exact: true }), traits);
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
  await press(page.getByRole("button", { name: START, exact: true }), traits);
  await expect(page.getByText("Do skoku potrzebne jest imię do tabeli.")).toBeVisible();
  await expect(nameField(page)).toBeFocused();

  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  const outcome = await playJump(page, traits);
  await goOn(page, traits);

  await expect(page.getByRole("status").filter({ hasText: "Miejsce w tabeli: 1." })).toBeVisible();
  await expect(attemptsLeft(page, 2).first()).toBeVisible();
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
  await press(page.getByRole("button", { name: START, exact: true }), traits);

  await expect(nameField(page)).toBeFocused();
  await expect(nameField(page)).toHaveAccessibleDescription("Ta nazwa nie może trafić do tabeli: potrzebna jest inna.");
  await expect(jumpCanvas(page)).toHaveCount(0);
  expect(net.posts).toEqual([]);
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
});

test("the jumps of a past day can be watched, and the way back is to that day", async ({ page, traits }) => {
  await serveChallenge(page, await apiWithYesterdaysJump());

  await openMenu(page);
  await openChallenge(page, traits);
  await press(button(page, "Poprzedni dzień"), traits);
  await expect(rows(page)).toContainText("1. Jussi");
  await press(button(page, "Obejrzyj skok: Jussi"), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await openMenuOfJump(page, traits);
  await press(button(page, BACK_TO_CHALLENGE), traits);
  await expect(heading(page)).toBeVisible();
  await expect(rows(page)).toContainText("1. Jussi");
  await expect(button(page, "Następny dzień")).toHaveAttribute("aria-disabled", "false");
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
  expect(await storedSave(page)).toMatchObject({ challenge: { name: "", days: [], pending: null } });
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
    await press(button(page, "Spróbuj ponownie"), traits);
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
    await expect(page.getByRole("status").filter({ hasText: "Miejsce w tabeli: 1." })).toBeVisible();
    await expect(rows(page)).toContainText("1. Ala (ty)");
    expect(await storedSave(page)).toMatchObject({ challenge: { pending: null } });
  });
});
