import type { Locator, Page } from "@playwright/test";
import { DAY_MS, dayAt } from "../../src/challenge/challenge-day";
import type { ChallengeSave } from "../../src/storage/challenge-save";
import { CHALLENGE_KEY } from "../../src/storage/save-store";
import { apiWithYesterdaysJump, OTHER_PLAYER_KEY, serveChallenge } from "./challenge-server";
import { expect, type DeviceTraits } from "./fixtures";
import { asSet } from "./typeset-text";

/** Text of the interface the tests look for, as the screens write it. */
export const TEXT = {
  menuHeading: "Telemark",
  menuNav: "Główne menu",
  training: "Trening",
  competition: "Zawody",
  individual: "Indywidualne",
  team: "Drużynowe",
  more: "Więcej",
  privacy: "Prywatność",
  loadFiles: "Wczytaj pliki DSJ2",
  challenge: "Wyzwanie dnia",
  contestStart: /^Rozpocznij/,
  contestNext: /^Dalej: skacze /,
  contestAbandon: "Wyjdź z zawodów",
  contestAbandonYes: /^Zakończ zawody/,
  replays: "Powtórki",
  outfit: "Strój",
  howTo: "Jak skakać",
  about: "O grze",
  settings: "Ustawienia",
  install: "Gra jako aplikacja",
  back: "Wstecz",
  hillListTitle: "Trening",
  jumpHillListTitle: "Wybierz skocznię do treningu",
  jumpAction: "Skacz",
  previousPage: "Poprzednia",
  nextPage: "Następna",
  outfitTitle: "Strój",
  builtInHill: "Ćwiczebna",
  pause: "Pauza i ustawienia",
  resume: "Wróć do gry",
  contestResumeJump: "Wróć do skoku",
  /** The button over the whole screen while the jump waits for a click. */
  held: /^Pauza\. Po (kliknięciu|dotknięciu) skaczesz dalej\.$/,
  jumpAgain: "Jeszcze raz",
  watchReplay: /^Obejrzyj ostatni skok/,
  replaySpeed: /^Tempo/,
  replayFromStart: "Od nowa",
  replayEnd: "Wróć do skakania",
  replayResume: "Wróć do powtórki",
  keepLast: /^Zachowaj ostatni skok/,
  toHills: /^Zmień skocznię/,
  toMainMenu: "Menu główne",
  leaveContest: "Wyjdź z zawodów",
  scenery: "Pora dnia",
  weather: "Pogoda",
  sound: /^Dźwięk/,
  leftPad: /^Lewy przycisk/,
  rightPad: "Prawy przycisk",
  /** The main action in the touch area after a jump. */
  goOn: /^(Jeszcze raz|Dalej)$/,
} as const;

/** Key of the save in localStorage and the id of the only hill available without the player's files. */
export const SAVE_KEY = "telemark.save";
export const BUILT_IN_HILL_ID = "own-3";

export const jumpCanvas = (page: Page): Locator => page.getByRole("img", { name: /^Skok na skoczni/ });
export const announcement = (page: Page): Locator => page.locator("p[aria-live]");
/** The built-in hill on the hill list (not the button beside it that plays the replay of its record). */
export const builtInHill = (page: Page): Locator =>
  page.getByRole("button", { name: new RegExp(TEXT.builtInHill) }).filter({ hasNotText: "Powtórka" });
export const button = (page: Page, name: RegExp | string): Locator => page.getByRole("button", { name });
/** A yes or no setting in the settings screen, a real switch with the setting as its name. */
export const settingSwitch = (page: Page, name: string | RegExp): Locator =>
  page.getByRole("switch", { name, exact: typeof name === "string" });
/** A list to choose from (time of day, weather), by the label above it. */
export const list = (page: Page, name: string): Locator => page.getByRole("combobox", { name });

/** Activates a control the way the device does: a tap on a touch screen, a click elsewhere. */
export async function press(target: Locator, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? target.tap() : target.click());
}

/**
 * Presses Enter on the focused control, keeps the key down until `opened` has the focus and lets it repeat there.
 * A key held down accepts nothing on the screen it opened.
 */
export async function holdEnterInto(page: Page, opened: Locator): Promise<void> {
  await page.keyboard.down("Enter");
  await expect(opened).toBeFocused();
  // The key is still down, so this press is a repeat.
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect(opened).toBeFocused();
}

/**
 * A screen's own back to the main menu. It goes through the browser's history, so the menu arrives a moment after
 * the press; a press on the menu that did not wait could still hit the screen left.
 */
export async function backToMenu(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
}

/**
 * A reload of the game, settled: a page reloaded on a screen deeper than the menu goes back through its own history
 * a moment after the load, and a navigation or a press that did not wait could run into it.
 */
export async function reloadGame(page: Page): Promise<void> {
  await page.reload();
  await expect.poll(() => page.evaluate(() => history.state as unknown)).toEqual({ screen: "menu", depth: 0 });
  // The state outlives a reload of the menu, and the game is drawn only once its language has arrived. A button of
  // the game says it is drawn in any language: the notes before it have none.
  await expect(page.locator("#root button").first()).toBeVisible();
}

/** Geometry is measured only after the web fonts are in, or the text boxes still have fallback metrics. */
export async function fontsReady(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

/**
 * Loads the game from the start, which is also how a test reloads it. One navigation per load: a second one
 * right after the first cuts the icon requests of the page it leaves, and Firefox reports a request cut while
 * the service worker answers it as an error of the worker. `address` is for the tests of what the query string
 * of the page switches on.
 */
export async function openMenu(page: Page, address = "/"): Promise<void> {
  await page.goto(address);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await fontsReady(page);
}

/**
 * Waits two frames. A screen shows before its effects have run, so what they set up (a listener, the back of the
 * screen) is not there yet for a step taken at once.
 */
export async function effectsRun(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

export async function openHillList(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.training), traits);
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeVisible();
}

export async function openOutfit(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.outfit), traits);
  await expect(page.getByRole("heading", { name: TEXT.outfitTitle })).toBeVisible();
}

/**
 * Whether the training screen is drawn for a phone: the window is narrower than a computer's, or the screen is
 * touched. There a hill opens its details first; a computer jumps straight from the list.
 */
export const phoneLayout = (page: Page, traits: DeviceTraits): boolean =>
  traits.touch || (page.viewportSize()?.width ?? 0) < 768;

/**
 * Shows the details of the built-in hill: on a phone a press opens them; on a computer they already stand beside
 * the list, with the hill selected.
 */
export async function showBuiltInHillDetails(page: Page, traits: DeviceTraits): Promise<void> {
  if (phoneLayout(page, traits)) await press(builtInHill(page), traits);
  else await builtInHill(page).focus();
}

/** From the hill list to the jump screen of the built-in hill. */
export async function openJump(page: Page, traits: DeviceTraits): Promise<void> {
  await press(builtInHill(page), traits);
  await expect(page.locator("canvas, .screen-frame .training-detail-name").first()).toBeVisible();
  // The hill list of the jump menu starts straight away; the training screen on a phone opens the details first.
  if ((await page.locator(".screen-frame .training-detail-name").count()) > 0) {
    await press(button(page, TEXT.jumpAction), traits);
  }
  await expect(jumpCanvas(page)).toBeVisible();
}

/** From a fresh page straight to the jump screen. */
export async function openJumpFromStart(page: Page, traits: DeviceTraits, address = "/"): Promise<void> {
  await openMenu(page, address);
  await openHillList(page, traits);
  await openJump(page, traits);
}

/**
 * A notification or another window takes the focus while the page stays visible. Its event is all the game gets,
 * so this sends that event.
 */
export const loseFocus = (page: Page): Promise<boolean> =>
  page.evaluate(() => globalThis.dispatchEvent(new Event("blur")));

/**
 * Chooses a file on the replay screen. One chosen before the stored replays are read is only answered with a request
 * to wait, so it is chosen again until it is looked at.
 */
export async function chooseReplayFile(page: Page, file: Parameters<Locator["setInputFiles"]>[0]): Promise<void> {
  const status = page.getByRole("status");
  await expect(async () => {
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(status).not.toHaveText("");
    const wait = asSet("Powtórki jeszcze się wczytują; za chwilę możesz spróbować ponownie.");
    await expect(status).not.toHaveText(wait, { timeout: 5000 });
  }).toPass();
}

/** The rows of one group of the replays screen. */
export const replayRows = (page: Page, group: string): Locator =>
  page.getByRole("region", { name: group }).getByRole("listitem");

/** From a fresh page to the replays screen. */
export async function openReplays(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await press(button(page, TEXT.replays), traits);
  await expect(page.getByRole("heading", { name: TEXT.replays })).toBeVisible();
}

/** The buttons of the jump screen sit in a menu behind the pause button, on every device. */
export async function openJumpControls(page: Page, traits: DeviceTraits): Promise<void> {
  const pause = button(page, TEXT.pause);
  // On a phone held sideways, a finished jump shows its pause row among the hints instead of the corner button.
  await press((await pause.isVisible()) ? pause : button(page, /^Pauza$/), traits);
  await expect(button(page, TEXT.resume)).toBeVisible();
}

export async function closeJumpControls(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.resume), traits);
  await expect(button(page, TEXT.resume)).toBeHidden();
}

/** Opens the list of hills from the menu of the jump screen; the list is shown over the jump. */
export async function leaveJumpForHills(page: Page, traits: DeviceTraits): Promise<void> {
  await openJumpControls(page, traits);
  await press(button(page, TEXT.toHills), traits);
  await expect(page.getByRole("heading", { name: TEXT.jumpHillListTitle })).toBeVisible();
}

/** From the menu to the setup of a competition. */
async function enterSetup(page: Page, traits: DeviceTraits, kind: "individual" | "team"): Promise<void> {
  const label = kind === "individual" ? TEXT.individual : TEXT.team;
  await press(page.getByRole("button", { name: new RegExp(`^${label}`) }), traits);
  const start = page.getByRole("button", { name: /^Rozpocznij/ });
  const fresh = page.getByRole("button", { name: /^Nowe zawody/ });
  await expect(start.or(fresh)).toBeVisible();
  if (await fresh.isVisible()) await press(fresh, traits);
  await expect(start).toBeVisible();
  await expect(page.getByRole("heading", { name: label, exact: true })).toBeVisible();
}

/** From the menu to the setup of an individual competition, through its resume screen when one is saved. */
export async function openCompetitionSetup(page: Page, traits: DeviceTraits): Promise<void> {
  await enterSetup(page, traits, "individual");
}
/** The row of the menu for this kind of competition, whether or not one of it is kept. */
export const contestRow = (page: Page, kind: "individual" | "team"): Locator =>
  page.getByRole("button", { name: new RegExp(`^${kind === "individual" ? TEXT.individual : TEXT.team}`) });

/** The second line of a menu row that tells a kept competition. */
export const keptLines = (page: Page): Locator => page.locator(".menu .row-second");

/** The setup of this kind while a competition of it is kept: through its resume screen's new competition. */
export async function openSetupAcrossKept(page: Page, traits: DeviceTraits, kind: "individual" | "team") {
  await press(contestRow(page, kind), traits);
  const newCompetition = page.getByRole("button", { name: /^Nowe zawody/ });
  if (await newCompetition.isVisible()) await press(newCompetition, traits);
  await expect(
    page.getByRole("heading", { name: kind === "individual" ? TEXT.individual : TEXT.team, exact: true }),
  ).toBeVisible();
}

/** From the menu to "More". */
export async function openMore(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.more), traits);
  await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
}

/** The save as stored, or null before the first write. */
export async function storedSave(page: Page, storageKey: string = SAVE_KEY): Promise<unknown> {
  const json = await page.evaluate((key) => localStorage.getItem(key), storageKey);
  return json === null ? null : (JSON.parse(json) as unknown);
}

/** Gives the device a part of the daily challenge, as jumps of earlier visits would have, and loads the game anew. */
export async function keepChallenge(page: Page, challenge: ChallengeSave): Promise<void> {
  await page.evaluate(({ key, json }) => localStorage.setItem(key, json), {
    key: CHALLENGE_KEY,
    json: JSON.stringify(challenge),
  });
  await reloadGame(page);
}

/** Longer than the longest pause between the game's own tries (src/challenge/sending.ts), one of which brings the table back. */
const TABLE_BACK_MS = 30_000;

/** The table of the challenge is here: it moves what stands below it, so a press there waits for it. */
export async function challengeTableHere(page: Page): Promise<void> {
  await expect(page.getByRole("region", { name: "Tabela" })).toBeVisible({ timeout: TABLE_BACK_MS });
}

/** Unfolds the calendar with its buttons, which stays as left. */
export async function unfoldCalendar(page: Page, traits: DeviceTraits): Promise<void> {
  await challengeTableHere(page);
  const fold = button(page, "Kalendarz");
  if ((await fold.getAttribute("aria-expanded")) === "false") await press(fold, traits);
  await expect(fold).toHaveAttribute("aria-expanded", "true");
}

/**
 * The daily challenge turned to yesterday, with a jump there that is the player's own: a table with a row to watch,
 * a name in the field and results to delete.
 */
export async function openPastChallengeDay(page: Page, traits: DeviceTraits): Promise<void> {
  await serveChallenge(page, await apiWithYesterdaysJump());
  // After the reload below a service worker would send the page's requests past the router that stands for the server.
  await page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker"));
  await openMenu(page);
  const challenge = { key: OTHER_PLAYER_KEY, name: "Jussi", days: [dayAt(Date.now() - DAY_MS)], pending: null };
  await keepChallenge(page, challenge);
  await press(button(page, TEXT.challenge), traits);
  await unfoldCalendar(page, traits);
  await press(button(page, "Poprzedni"), traits);
  await expect(page.getByRole("table", { name: "Tabela dnia" })).toContainText("Jussi");
}

/** A record on the built-in hill, as a jump there would keep it; the save must exist already (a change writes it). */
export async function keepRecord(page: Page): Promise<void> {
  await page.evaluate(
    ({ key, id }) => {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      const save = typeof parsed === "object" && parsed !== null ? parsed : {};
      const record = { distanceM: 123.5, points: 120, dateIso: "2026-10-20T08:00:00.000Z" };
      localStorage.setItem(key, JSON.stringify({ ...save, records: { [id]: record } }));
    },
    { key: SAVE_KEY, id: BUILT_IN_HILL_ID },
  );
}

type ScreenCheck = (screen: string) => Promise<void>;

/**
 * Opens the menu, the outfit screen, the two screens of instructions, the one about the game, the settings, the
 * replays, the daily challenge, the setup and the board of a competition, and the hill list
 * in turn and runs `check` on each; ends on the hill list.
 */
export async function onEachMenuScreen(page: Page, traits: DeviceTraits, check: ScreenCheck): Promise<void> {
  await serveChallenge(page);
  await openMenu(page);
  await check("menu");
  await openOutfit(page, traits);
  await check("outfit");
  await backToMenu(page, traits);
  await press(button(page, TEXT.howTo), traits);
  await expect(page.getByRole("heading", { name: TEXT.howTo })).toBeVisible();
  await check("how to jump");
  await backToMenu(page, traits);
  await openMore(page, traits);
  await check("more");
  await press(button(page, TEXT.install), traits);
  await expect(page.getByRole("heading", { name: TEXT.install })).toBeVisible();
  await check("install");
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
  await press(button(page, TEXT.about), traits);
  await expect(page.getByRole("heading", { name: TEXT.about })).toBeVisible();
  await check("about");
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
  await press(button(page, TEXT.privacy), traits);
  await expect(page.getByRole("heading", { name: TEXT.privacy, exact: true })).toBeVisible();
  await check("privacy");
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await press(button(page, TEXT.settings), traits);
  await expect(page.getByRole("heading", { name: TEXT.settings })).toBeVisible();
  await check("settings");
  await backToMenu(page, traits);
  await press(button(page, TEXT.replays), traits);
  await expect(page.getByRole("heading", { name: TEXT.replays })).toBeVisible();
  await check("replays");
  await backToMenu(page, traits);
  await press(button(page, TEXT.challenge), traits);
  await expect(page.getByText("Tabela jest jeszcze pusta.")).toBeVisible();
  await check("daily challenge");
  await backToMenu(page, traits);
  await openCompetitionSetup(page, traits);
  await check("competition setup");
  await press(button(page, TEXT.contestStart), traits);
  await expect(button(page, TEXT.contestNext)).toBeVisible();
  await check("competition board");
  await press(button(page, TEXT.contestAbandon), traits);
  await press(button(page, TEXT.contestAbandonYes), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await openHillList(page, traits);
  await check("hill list");
}

/** As `onEachMenuScreen`, then the jump screen, also with its controls open. */
export async function onEveryScreen(page: Page, traits: DeviceTraits, check: ScreenCheck): Promise<void> {
  await onEachMenuScreen(page, traits, check);
  await openJump(page, traits);
  await check("jump");
  await openJumpControls(page, traits);
  await check("jump with the controls open");
  await closeJumpControls(page, traits);
}
