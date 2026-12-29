import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { OWN_HILL_SPECS } from "../src/hills/own-hills";
import { messages as UI_TEXT } from "../src/text/locales/pl";
import {
  announcement,
  backToMenu,
  BUILT_IN_HILL_ID,
  button,
  contestRow,
  keptLines,
  openSetupAcrossKept,
  jumpCanvas,
  list,
  openCompetitionSetup,
  openMenu,
  press,
  reloadGame,
  SAVE_KEY,
  storedSave,
  TEXT,
} from "./support/app";
import { audioState, installAudioProbe, noFirefoxSound, SILENT_LEVEL } from "./support/audio-probe";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { loadToneDat, ORIGINAL_LEVEL } from "./support/original-sounds";
import {
  box,
  endsDrawn,
  goOnAfterJump,
  hillBox,
  ownHill,
  setUp,
  startCpuCup,
  twoOwnHills,
} from "./support/competition";
import { centerOf, countClicks, frameNow, jumpToTouchdown, playJump } from "./support/jump";
import { layoutProblems } from "./support/layout-audit";

const FINAL = "Wyniki po 2. serii";
/** A distance in a round's cell, or a disqualification. */
const DISTANCE = /^(\d+,\d{1,2}\s*m|dyskw\.\s*dyskwalifikacja|upadek)$/;
const NEXT_ROUND = /^Następna seria$/;
const SKIP = /^Pomiń/;
const MENU_LINE = "Puchar Świata, 1/2";
/** From this width of the window the standings of a cup have a column of wins. */
const WINS_COLUMN_PX = 600;

/** The safe answer of the question before leaving a competition. */
const backButton = (page: Page) => page.getByRole("button", { name: "Wróć do zawodów", exact: true });

/** The row of the board's table of a competitor, by the name in its row header. */
const rowOf = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(name) });

/** The board's table: the column headers, one row per competitor, and the hill record under it. */
async function expectBoard(page: Page, rows: number): Promise<void> {
  for (const header of ["Miejsce", "Skoczek", "Punkty"]) {
    await expect(page.getByRole("columnheader", { name: header, exact: true })).toBeVisible();
  }
  await expect(page.locator(".contest-row")).toHaveCount(rows);
  await expect(page.locator(".contest-record")).toContainText(/rekord /i);
}

/** The widths of the board's columns, in whole CSS pixels. */
const columnWidths = (page: Page): Promise<number[]> =>
  page
    .getByRole("columnheader")
    .evaluateAll((headers) => headers.map((h) => Math.round(h.getBoundingClientRect().width)));

/** A player's jump of a competition from the gate: played, gone on from, and its distance in the row. */
async function playerJump(page: Page, traits: DeviceTraits, jumps: number): Promise<void> {
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  await goOnAfterJump(page, traits);
  // The jump just made stands in its row.
  await expect(rowOf(page, "Gracz 1").locator(".contest-distance").nth(jumps)).toHaveText(DISTANCE);
}

/** The distance of the first jump of the lone computer jumper, as the board has it. */
const firstDistance = (page: Page) => rowOf(page, "Aatu Lehtovaara").locator(".contest-distance").nth(0).innerText();

/** Skips the watched jump of the lone computer jumper (with Enter where `withKey`) and expects its distance. */
async function skipWatchedJump(page: Page, traits: DeviceTraits, round: number, withKey: boolean): Promise<void> {
  await expect(jumpCanvas(page)).toBeVisible();
  // The jumper leaves the gate on their own; the skip goes straight on to the result.
  await expect(page.locator("p[aria-live]")).not.toHaveText("", { timeout: 10_000 });
  if (withKey) await page.keyboard.press("Enter");
  else await press(button(page, SKIP), traits);
  // The skipped jump is scored and stands in its row.
  await expect(
    rowOf(page, "Aatu Lehtovaara")
      .locator(".contest-distance")
      .nth(round - 1),
  ).toHaveText(DISTANCE);
}

/**
 * From the menu, starts a competition of the one computer jumper Aatu Lehtovaara, whose jumps are watched; on the
 * hills named, a cup, or else on the hill chosen already.
 */
async function startWatchedCompetition(page: Page, traits: DeviceTraits, hills: string[] = []): Promise<void> {
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, {
    "Gracz 1": false,
    "Lars Hovden": false,
    "Matej Brezar": false,
    "Kenji Morioka": false,
    "Oglądaj skoki rywali": true,
  });
  if (hills.length > 0) await press(button(page, "Wyczyść"), traits);
  for (const hill of hills) await press(hillBox(page, hill), traits);
  await press(button(page, TEXT.contestStart), traits);
  // Before the first jump the table is the start list.
  await expect(page.getByRole("table", { name: "Lista startowa" })).toBeVisible();
  await expectBoard(page, 1);
}

/** One competition of a cup of two hills, the computer jumpers' rounds computed at once, to its final table. */
async function playCupCompetition(page: Page, traits: DeviceTraits, n: number, hillName: string): Promise<void> {
  // The board says which competition of the cup it is.
  await expect(page.locator(".screen-bar-value")).toHaveText(`${n + 1} z 2`);
  await expect(page.getByRole("heading", { name: new RegExp(String.raw`^${hillName} K\d+`) })).toBeVisible();
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
  await expect(button(page, NEXT_ROUND)).toBeFocused();
  await press(button(page, NEXT_ROUND), traits);
  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
}

/** From the final table of the first competition of a cup to the standings of the cup. */
async function openCupStandings(page: Page, traits: DeviceTraits): Promise<void> {
  await expect(button(page, "Klasyfikacja")).toBeFocused();
  await press(button(page, "Klasyfikacja"), traits);
  await expect(page.getByRole("heading", { name: "Puchar Świata", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Klasyfikacja", level: 2 })).toBeVisible();
  await expect(page.getByRole("table", { name: "Klasyfikacja Pucharu" })).toBeVisible();
  await expect(page.locator(".contest-row")).toHaveCount(4);
  await expect(page.locator(".contest-row").first()).toContainText("lider");
}

/** The competition's place in the cup, written in the bottom bar. */
const expectEvent = (page: Page, n: number, of: number) =>
  expect(page.locator(".screen-bar-value")).toHaveText(`${n} z ${of}`);

test("the note under the double cup box starts under the box's text", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const note = page.locator(".contest-hill-note");
  const edges = await note.evaluate((element) => {
    const check = element.previousElementSibling;
    const field = check?.querySelector("input");
    const text = check?.querySelector("span:last-child");
    return {
      note: element.getBoundingClientRect().left,
      boxRight: field?.getBoundingClientRect().right ?? Number.NaN,
      text: text?.getBoundingClientRect().left ?? Number.NaN,
    };
  });
  expect(edges.note).toBeGreaterThan(edges.boxRight);
  expect(Math.abs(edges.note - edges.text)).toBeLessThanOrEqual(2);
});

test("the setup of a competition is remembered after the page is loaded again", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 2": true, "Aatu Lehtovaara": false, "Oglądaj skoki rywali": true });
  await press(page.getByRole("button", { name: /^Lars Hovden/ }), traits);
  await page.getByRole("radio", { name: "losowo", exact: true }).check();
  await press(button(page, "Gotowe"), traits);
  // The rule of a disqualification: the original's by default, the one of real competitions to choose.
  const rule = page.getByRole("combobox", { name: "Dyskwalifikacja" });
  await expect(rule).toHaveValue("original");
  await rule.selectOption({ label: "0 punktów za serię (FIS)" });
  // The landing of the computer jumpers: the original's pilot by default, a later landing to choose.
  const landing = page.getByRole("combobox", { name: "Lądowanie rywali" });
  await expect(landing).toHaveValue("original");
  await landing.selectOption({ label: "ulepszone" });

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await expect(box(page, "Gracz 2")).toBeChecked();
  await expect(box(page, "Aatu Lehtovaara")).not.toBeChecked();
  await expect(box(page, "Oglądaj skoki rywali")).toBeChecked();
  await press(page.getByRole("button", { name: /^Lars Hovden/ }), traits);
  await expect(page.getByRole("radio", { name: "losowo", exact: true })).toBeChecked();
  await press(button(page, "Gotowe"), traits);
  await expect(page.getByRole("combobox", { name: "Dyskwalifikacja" })).toHaveValue("fis");
  await expect(page.getByRole("combobox", { name: "Lądowanie rywali" })).toHaveValue("improved");
  expect(JSON.stringify(await storedSave(page))).toContain('"watchCpu":true');

  // Nobody taking part: the competition cannot start, and says why.
  await setUp(page, traits, {
    "Gracz 1": false,
    "Gracz 2": false,
    "Lars Hovden": false,
    "Matej Brezar": false,
    "Kenji Morioka": false,
  });
  await expect(button(page, TEXT.contestStart)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("W zawodach musi startować co najmniej jeden zawodnik.")).toBeVisible();
  // The reason is linked to the button, so a screen reader says it with the button.
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription(
    /W zawodach musi startować co najmniej jeden zawodnik\./,
  );
  // No hill ticked either: that reason is linked too.
  await press(button(page, "Wyczyść"), traits);
  await expect(button(page, TEXT.contestStart)).toHaveAccessibleDescription(
    /Do zawodów potrzebna jest co najmniej jedna skocznia\./,
  );
});

test("a competition of one player and computer jumpers not watched runs to its results", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await expectBoard(page, 5);
  const startWidths = await columnWidths(page);
  // The focus waits on the way on, so the keyboard goes through a competition with Enter alone.
  await expect(button(page, /^Dalej: skacze Gracz 1/)).toBeFocused();
  // Everybody is listed from the start; the next jumper's row says so.
  await expect(rowOf(page, "Gracz 1")).toContainText("skacze teraz");
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await playerJump(page, traits, 0);
  // The rest of the first round is computed at once; its results come before the second round.
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
  await expectBoard(page, 5);
  // The columns keep their widths from the start list to the round results: nothing moves as the results come in.
  expect(await columnWidths(page)).toEqual(startWidths);
  await press(button(page, NEXT_ROUND), traits);
  // The last after the first round jumps first in the second, straight from the start of the round.
  await playerJump(page, traits, 1);
  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
  await expectBoard(page, 5);
  await expect(page.locator(".contest-row").first()).toContainText("1.");
  // The focus rests on the result, not on the button that replaces it: one Enter keeps the finished competition.
  const heading = page.getByRole("heading", { name: "Puchar Świata", level: 1 });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAccessibleDescription(FINAL);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
  await press(button(page, "Powtórz zawody"), traits);
  await expect(button(page, /^Dalej: skacze Gracz 1/)).toBeVisible();
  // The question takes the focus on its safe answer; answered no, the focus returns to the way out.
  await press(button(page, TEXT.contestAbandon), traits);
  await expect(backButton(page)).toBeFocused();
  await press(backButton(page), traits);
  await expect(button(page, TEXT.contestAbandon)).toBeFocused();
  await press(button(page, TEXT.contestAbandon), traits);
  await press(button(page, TEXT.contestAbandonYes), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});

test("the tap that goes on after a jump presses nothing on the board that comes under the finger", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(!traits.touch, "a tap");
  test.skip(browserName !== "chromium", "a finger held down is sent through the DevTools protocol of Chromium");
  test.skip(traits.landscape, "sideways the jump goes on with an ordinary button instead of a touch zone");
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  const clicks = await countClicks(page);
  const zone = await centerOf(page.locator(".touch-pad-left:visible"));
  const devTools = await page.context().newCDPSession(page);
  await devTools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [zone] });
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
  await devTools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const clicksBeforeNext = await clicks();
  // This button does make a click, so by then any click of the finger that left the action would have come.
  await press(button(page, NEXT_ROUND), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  expect(await clicks()).toBe(Number(clicksBeforeNext) + 1);
});

test("a tap on the picture of a watched jump makes no click", async ({ page, traits }) => {
  test.skip(!traits.touch, "a tap");
  await openMenu(page);
  await startWatchedCompetition(page, traits);
  await press(button(page, /^Dalej: skacze Aatu Lehtovaara/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  const clicks = await countClicks(page);
  const picture = await centerOf(jumpCanvas(page));
  await page.touchscreen.tap(picture.x, picture.y);
  await skipWatchedJump(page, traits, 1, false);
  expect(await clicks()).toBe(1);
});

test("a watched computer jump is shown and can be skipped", async ({ page, traits }) => {
  await openMenu(page);
  await startWatchedCompetition(page, traits);
  // Alone in the competition, the jumper's second jump follows the start of the round at once.
  await press(button(page, /^Dalej: skacze Aatu Lehtovaara/), traits);
  await skipWatchedJump(page, traits, 1, false);
  await press(button(page, NEXT_ROUND), traits);
  await skipWatchedJump(page, traits, 2, traits.desktop);
  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
  await press(button(page, TEXT.toMainMenu), traits);
  await press(button(page, TEXT.contestAbandonYes), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});

test("the original's sounds of a watched jump end with its screen", async ({ page, traits, browserName }) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  // Enter leaves without a click, so without the sound of one.
  test.skip(!traits.desktop, "a phone has no Enter key");
  const level = async () => (await audioState(page)).level;
  await installAudioProbe(page);
  await openMenu(page);
  await loadToneDat(page);
  await press(button(page, TEXT.settings), traits);
  await list(page, "Zestaw").selectOption({ label: "oryginalne" });
  await backToMenu(page, traits);
  await startWatchedCompetition(page, traits);
  // On to the jump with the key too, once the click before it has sounded out, and with the mouse away from the items.
  await page.mouse.move(0, 0);
  await expect.poll(level).toBeLessThan(SILENT_LEVEL);
  await button(page, /^Dalej: skacze Aatu Lehtovaara/).press("Enter");
  await expect.poll(level).toBeGreaterThan(ORIGINAL_LEVEL);
  await skipWatchedJump(page, traits, 1, true);
  // Well before a tone, which lasts over a second, would end by itself. The probe hears the latest 190 ms, so the
  // level falls only a while after the sound has ended; the default looks grow too far apart to see it in time.
  await expect.poll(level, { timeout: 700, intervals: [50] }).toBeLessThan(SILENT_LEVEL);
});

test("the start list shows each start number where its place will stand", async ({ page, traits }) => {
  await openMenu(page);
  await startWatchedCompetition(page, traits);
  const early = page.locator(".contest-row .contest-early-number");
  await expect(early).toBeVisible();
  await expect(early.locator('[aria-hidden="true"]')).toHaveText("1");
  await expect(page.locator(".contest-row").getByRole("cell").first()).toContainText("1");
});

test("the board shows a place in place of the start number once a jumper has jumped", async ({ page, traits }) => {
  await openMenu(page);
  await startWatchedCompetition(page, traits);
  await press(button(page, /^Dalej: skacze Aatu Lehtovaara/), traits);
  await skipWatchedJump(page, traits, 1, false);
  await expect(rowOf(page, "Aatu Lehtovaara").locator(".contest-place")).toHaveText("1.");
});

test("leaving a competition jump asks first", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await press(button(page, TEXT.pause), traits);
  await expect(button(page, TEXT.jumpAgain)).toHaveCount(0);
  await expect(button(page, TEXT.toHills)).toHaveCount(0);
  const pausedAt = await frameNow(page);
  await press(button(page, TEXT.leaveContest), traits);
  await expect(page.getByRole("heading", { name: UI_TEXT.competition.abandonQuestion })).toBeVisible();
  await expect(backButton(page)).toBeFocused();
  await press(backButton(page), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeFocused();
  expect(await frameNow(page)).toBe(pausedAt);
  await press(button(page, TEXT.leaveContest), traits);
  await press(button(page, TEXT.contestAbandonYes), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});

test("a finished competition jump is not jumped again through the leaving question, history or a reload", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  const said = (await announcement(page).textContent()) ?? "";
  expect(said).toMatch(/(jeszcze raz|dalej)\.$/);
  const finishedAt = await frameNow(page);
  // The question is drawn over the same paused jump; its safe answer returns to the same pause menu.
  await openMenuInSlide(page, traits);
  await press(button(page, TEXT.leaveContest), traits);
  await expect(page.getByRole("heading", { name: UI_TEXT.competition.abandonQuestion })).toBeVisible();
  await expect(jumpCanvas(page)).toBeVisible();
  await expect(announcement(page)).toHaveText(said);
  await press(backButton(page), traits);
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeFocused();
  await expect(announcement(page)).toHaveText(said);
  expect(await frameNow(page)).toBe(finishedAt);
  // Browser back and forward leave the same finished jump, never a fresh one.
  await press(button(page, TEXT.contestResumeJump), traits);
  await page.goBack();
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(announcement(page)).toHaveText(said);
  expect(await frameNow(page)).toBe(finishedAt);
  await page.goForward();
  await expect(announcement(page)).toHaveText(said);
  expect(await frameNow(page)).toBe(finishedAt);
  // A reload resumes at the board with the jump already scored.
  await reloadGame(page);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await press(contestRow(page, "individual"), traits);
  await press(button(page, /^Wznów/), traits);
  await expect(page.getByRole("table").first()).toBeVisible();
  await expect(jumpCanvas(page)).toHaveCount(0);
  await expect(rowOf(page, "Gracz 1").locator(".contest-distance").first()).toHaveText(DISTANCE);
});

test("the question about leaving is gone when the menu is closed and opened again", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await press(button(page, TEXT.pause), traits);
  await press(button(page, TEXT.leaveContest), traits);
  await expect(backButton(page)).toBeVisible();
  await press(backButton(page), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeFocused();
  await expect(backButton(page)).toHaveCount(0);
  await press(button(page, TEXT.contestResumeJump), traits);
  await press(button(page, TEXT.pause), traits);
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(backButton(page)).toHaveCount(0);
  await expect(button(page, TEXT.leaveContest)).toBeVisible();
});

test("the hills of the setup and the double cup are remembered after the page is loaded again", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  // Nothing chosen yet: the first hill, one competition.
  await expect(hillBox(page, OWN_HILL_SPECS[0]?.name ?? "?")).toBeChecked();
  await expect(page.getByText("1 konkurs", { exact: true })).toBeVisible();
  await press(button(page, "Wyczyść"), traits);
  await expect(button(page, TEXT.contestStart)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Do zawodów potrzebna jest co najmniej jedna skocznia.")).toBeVisible();
  await press(button(page, "Zaznacz wszystkie"), traits);
  // The plural depends on the number of hills; its forms are checked in src/text/plural.test.ts.
  await expect(page.getByText(UI_TEXT.competition.summary(OWN_HILL_SPECS.length), { exact: true })).toBeVisible();
  await press(button(page, "Wyczyść"), traits);
  await press(hillBox(page, OWN_HILL_SPECS[1]?.name ?? "?"), traits);
  await press(hillBox(page, OWN_HILL_SPECS[2]?.name ?? "?"), traits);
  // What the option does is said for the state it is in.
  await expect(page.getByText(UI_TEXT.competition.doubleCupNote(false), { exact: true })).toBeVisible();
  await press(page.getByRole("checkbox", { name: "Podwójny Puchar" }), traits);
  await expect(page.getByText(UI_TEXT.competition.doubleCupNote(true), { exact: true })).toBeVisible();
  await expect(page.getByText("4 konkursy", { exact: true })).toBeVisible();

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await expect(hillBox(page, OWN_HILL_SPECS[0]?.name ?? "?")).not.toBeChecked();
  await expect(hillBox(page, OWN_HILL_SPECS[1]?.name ?? "?")).toBeChecked();
  await expect(hillBox(page, OWN_HILL_SPECS[2]?.name ?? "?")).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Podwójny Puchar" })).toBeChecked();
  await expect(page.getByText("4 konkursy", { exact: true })).toBeVisible();
});

test("the setup shows a flag before each hill, as the training list does", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const rest = page.getByRole("button", { name: /^Pozostałe/ });
  await expect(rest).toBeVisible();
  await press(rest, traits);
  await expect(page.locator(".contest-hill-group .flag-icon")).toHaveCount(OWN_HILL_SPECS.length);
});

test("the setup shows the record of a hill kept on this device after its name", async ({ page, traits }) => {
  const hill = ownHill(BUILT_IN_HILL_ID);
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  // A change writes the save; a record goes into it as a jump on the hill would put it.
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await page.evaluate(
    ({ key, id }) => {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      const save = typeof parsed === "object" && parsed !== null ? parsed : {};
      const kept: unknown = Reflect.get(save, "records");
      const record = { distanceM: 123.5, points: 120, dateIso: "2026-10-20T08:00:00.000Z" };
      const records = { ...(typeof kept === "object" && kept !== null ? kept : {}), [id]: record };
      localStorage.setItem(key, JSON.stringify({ ...save, records }));
    },
    { key: SAVE_KEY, id: BUILT_IN_HILL_ID },
  );
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  // The box keeps the hill's label as its name; the record describes it.
  await expect(hillBox(page, hill.name)).toHaveAccessibleDescription("rekord 123,5 m");
  await expect(page.locator(".contest-hill-group .hill-item-record").first()).toContainText("123,5 m");
});

test("a world cup of two hills runs from the start list to its podium", async ({ page, traits }) => {
  const [first, second] = twoOwnHills();
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 1": false });
  await press(button(page, "Zaznacz wszystkie"), traits);
  await press(button(page, "Wyczyść"), traits);
  await press(hillBox(page, first.name), traits);
  await press(hillBox(page, second.name), traits);
  await expect(page.getByText("2 konkursy", { exact: true }).first()).toBeVisible();
  await press(button(page, TEXT.contestStart), traits);

  await playCupCompetition(page, traits, 0, first.name);
  await openCupStandings(page, traits);
  const next = button(page, "Następny konkurs");
  await expect(next).toBeFocused();
  await press(next, traits);
  await playCupCompetition(page, traits, 1, second.name);
  await expect(button(page, "Klasyfikacja")).toBeFocused();
  await press(button(page, "Klasyfikacja"), traits);
  await expect(page.getByRole("heading", { name: "Klasyfikacja", level: 2 })).toBeVisible();
  await expect(button(page, "Podium")).toBeFocused();
  await press(button(page, "Podium"), traits);
  await expect(page.getByRole("heading", { name: "Wyniki końcowe", level: 2 })).toBeVisible();
  await expect(page.getByText("2 konkursy")).toBeVisible();
  const podium = page.getByRole("list", { name: "Podium" });
  await expect(podium).toBeVisible();
  await expect(podium.getByText(/^1\. miejsce: .+, \d+ pkt, \d+ zwycięstw?[oa]?$/).first()).toBeAttached();
  // Each entrant's wins under the points, as they settle tied points in the final standings.
  await expect(podium.getByText(/^\d+ zw\.$/).first()).toBeVisible();
  // A player's place is told by the table and the podium alone, with no band of its own.
  await expect(page.locator(".cup-player-band")).toHaveCount(0);
  // No sideways scroll on the end screen.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // The focus rests on the result, not on the button that replaces it.
  const heading = page.getByRole("heading", { name: "Puchar Świata", level: 1 });
  await expect(heading).toBeFocused();
  await expect(heading).toHaveAccessibleDescription(/^Wyniki końcowe/);
  await page.keyboard.press("Enter");
  await expect(podium).toBeVisible();
  await press(button(page, "Powtórz zawody"), traits);
  await expectEvent(page, 1, 2);
});

test("back after the same cup is started again returns to the setup and keeps the new cup", async ({
  page,
  traits,
}) => {
  const [first, second] = twoOwnHills();
  await openMenu(page);
  await startCpuCup(page, traits);
  await playCupCompetition(page, traits, 0, first.name);
  await openCupStandings(page, traits);
  await press(button(page, "Następny konkurs"), traits);
  await playCupCompetition(page, traits, 1, second.name);
  await press(button(page, "Klasyfikacja"), traits);
  await press(button(page, "Podium"), traits);
  await expect(page.getByRole("list", { name: "Podium" })).toBeVisible();
  await press(button(page, "Powtórz zawody"), traits);
  await expectEvent(page, 1, 2);
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.individual, exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Podium" })).toHaveCount(0);
  await press(button(page, TEXT.back), traits);
  await expect(keptLines(page)).toBeVisible();
});

test("back after going on from cup standings resumed from the menu returns to the menu", async ({ page, traits }) => {
  await openMenu(page);
  await startCpuCup(page, traits);
  await playCupCompetition(page, traits, 0, twoOwnHills()[0].name);
  await openCupStandings(page, traits);
  await reloadGame(page);
  await expect.poll(() => page.evaluate(() => history.state as unknown)).toEqual({ screen: "menu", depth: 0 });
  await press(contestRow(page, "individual"), traits);
  await press(button(page, /^Wznów/), traits);
  await press(button(page, "Następny konkurs"), traits);
  await expectEvent(page, 2, 2);
  await page.goBack();
  await expect(page.getByRole("button", { name: /^Wznów/ })).toBeVisible();
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});

test("after a back over several entries in a competition jump, back from the standings shows the board", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await startWatchedCompetition(
    page,
    traits,
    twoOwnHills().map((hill) => hill.name),
  );
  await press(button(page, TEXT.contestNext), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  // A back over two entries without a tap: the board then returns onto the entry the setup left.
  await page.evaluate(() => history.go(-2));
  await press(button(page, TEXT.replayResume), traits);
  await press(button(page, SKIP), traits);
  await press(button(page, NEXT_ROUND), traits);
  await press(button(page, SKIP), traits);
  await press(button(page, "Klasyfikacja"), traits);
  await expect(page.getByRole("table", { name: "Klasyfikacja Pucharu" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("table", { name: FINAL })).toBeVisible();
});

test("the standings of a cup show the wins and the last gain where the screen is wide enough", async ({
  page,
  traits,
  viewport,
}) => {
  test.skip((viewport?.width ?? 0) < WINS_COLUMN_PX, "the phone layout is checked on the narrow tests");
  await openMenu(page);
  await startCpuCup(page, traits);
  await playCupCompetition(page, traits, 0, twoOwnHills()[0].name);
  await openCupStandings(page, traits);
  await expect(page.getByRole("columnheader", { name: "Zwycięstwa" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Ostatni" })).toBeVisible();
  await expect(page.locator(".contest-row").first().locator(".cup-wins")).toHaveText("1");
  await expect(page.locator(".contest-row").first().locator(".cup-last")).toHaveText("+100");
});

test("the standings of a cup show the wins on the second line of a phone's row", async ({ page, traits, viewport }) => {
  test.skip((viewport?.width ?? 0) >= WINS_COLUMN_PX, "the wide layout is checked on the wide tests");
  await openMenu(page);
  await startCpuCup(page, traits);
  await playCupCompetition(page, traits, 0, twoOwnHills()[0].name);
  await openCupStandings(page, traits);
  await expect(page.getByRole("columnheader", { name: "Zwycięstwa" })).toBeVisible();
  await expect(page.locator(".contest-row").first().locator(".cup-wins")).toHaveText("1");
  await expect(page.locator(".contest-row").first().locator(".cup-last")).toHaveText("+100");
});

/** The way out of a competition jump that keeps the competition. */
const LEAVE_KEPT = /^Wyjdź zawody/;

/** The mouse may still be captured while the jumper slides out, so no click reaches a button: the key opens the menu. */
async function openMenuInSlide(page: Page, traits: DeviceTraits): Promise<void> {
  if (traits.desktop) await page.keyboard.press("Escape");
  else {
    const pause = button(page, TEXT.pause);
    await press((await pause.isVisible()) ? pause : button(page, /^Pauza$/), traits);
  }
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
}

for (const { moment, jump } of [
  { moment: "a finished jump", jump: playJump },
  // Should a loaded machine open the menu only once the jumper has stopped, this is the case above.
  { moment: "a landed jump, the jumper still sliding out,", jump: jumpToTouchdown },
]) {
  test(`${moment} is kept when the player leaves before going on`, async ({ page, traits }) => {
    await openMenu(page);
    await openCompetitionSetup(page, traits);
    await press(button(page, TEXT.contestStart), traits);
    await press(button(page, /^Dalej: skacze Gracz 1/), traits);
    await expect(jumpCanvas(page)).toBeVisible();
    await jump(page, traits);
    // Out through the menu without going on to the next jumper, then back in.
    await openMenuInSlide(page, traits);
    await press(button(page, TEXT.leaveContest), traits);
    await press(button(page, LEAVE_KEPT), traits);
    await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
    await press(contestRow(page, "individual"), traits);
    await press(button(page, /^Wznów/), traits);
    await expect(rowOf(page, "Gracz 1").locator(".contest-distance").nth(0)).toHaveText(DISTANCE);
  });
}

test("a watched computer jump left halfway is the same jump when the player comes back", async ({ page, traits }) => {
  const comeBack = async () => {
    await press(contestRow(page, "individual"), traits);
    await press(button(page, /^Wznów/), traits);
    await press(button(page, /^Dalej: skacze Aatu Lehtovaara/), traits);
    await skipWatchedJump(page, traits, 1, false);
    return firstDistance(page);
  };
  await openMenu(page);
  await startWatchedCompetition(page, traits);
  await press(button(page, /^Dalej: skacze Aatu Lehtovaara/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await press(button(page, TEXT.pause), traits);
  await press(button(page, TEXT.leaveContest), traits);
  await press(button(page, LEAVE_KEPT), traits);
  await expect(keptLines(page)).toBeVisible();
  const left = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
  const distances = [await comeBack()];
  // The same point of the competition again, twice: three draws of their own would hardly give one distance.
  for (let again = 0; again < 2; again++) {
    await page.evaluate(([key, save]) => localStorage.setItem(key, save ?? ""), [SAVE_KEY, left] as const);
    await reloadGame(page);
    distances.push(await comeBack());
  }
  expect(new Set(distances).size).toBe(1);
});

test("the answer to the question about replacing a kept competition starts the setup as it is then", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await startCpuCup(page, traits);
  await press(button(page, TEXT.contestAbandon), traits);
  await press(button(page, LEAVE_KEPT), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "individual");
  await setUp(page, traits, { "Gracz 2": true });
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("heading", { name: UI_TEXT.competition.replaceTitle })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Wróć do zapisanych/ })).toBeFocused();
  await press(page.getByRole("button", { name: /^Rozpocznij nowe/ }), traits);
  await expect(rowOf(page, "Gracz 2")).toBeVisible();
});

test("the menu of a watched computer jump shows the stored settings, offers nothing to keep and ignores Enter", async ({
  page,
  traits,
}) => {
  test.skip(!traits.desktop, "Enter is a key of the keyboard");
  await openMenu(page);
  await startWatchedCompetition(page, traits);
  // Enter held on the board's button opens the jump, and its repeat does not skip it.
  await button(page, /^Dalej: skacze Aatu Lehtovaara/).focus();
  await page.keyboard.down("Enter");
  await expect(jumpCanvas(page)).toBeVisible();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await press(button(page, TEXT.pause), traits);
  await expect(button(page, TEXT.replayResume)).toBeVisible();
  // Hints are on by default, though the picture of a computer jumper's jump goes without them.
  await expect(button(page, /^Podpowiedzi na skoczni/)).toBeVisible();
  await expect(button(page, TEXT.keepLast)).toHaveCount(0);
  await expect(button(page, /^Suwak powtórki: /)).toHaveCount(0);
  // A click beside the buttons leaves the focus on the page: Enter then does not skip the jump behind the menu.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.keyboard.press("Enter");
  await expect(button(page, TEXT.replayResume)).toBeVisible();
});

test("a cup goes on after the page is loaded again, and a new one asks first", async ({ page, traits }) => {
  await openMenu(page);
  await expect(keptLines(page)).toHaveCount(0);
  await startCpuCup(page, traits);
  const board = await page.locator(".contest-table").innerText();
  await reloadGame(page);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(keptLines(page)).toBeVisible();
  await expect(page.getByText(MENU_LINE)).toBeVisible();
  await press(contestRow(page, "individual"), traits);
  await press(button(page, /^Wznów/), traits);
  await expectEvent(page, 1, 2);
  expect(await page.locator(".contest-table").innerText()).toBe(board);
  await expect(button(page, NEXT_ROUND)).toBeFocused();

  // Leaving for the menu keeps the cup; a new competition asks before it replaces it.
  await press(button(page, TEXT.contestAbandon), traits);
  await expect(backButton(page)).toBeFocused();
  await press(button(page, LEAVE_KEPT), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "individual");
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByText("Masz zapisany Puchar Świata", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Wróć do zapisanych/ })).toBeFocused();
  await press(button(page, /^Wróć do zapisanych/), traits);
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
  await press(button(page, TEXT.contestAbandon), traits);
  await press(button(page, LEAVE_KEPT), traits);
  await openSetupAcrossKept(page, traits, "individual");
  await press(button(page, TEXT.contestStart), traits);
  await press(page.getByRole("button", { name: /^Rozpocznij nowe/ }), traits);
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();

  // Ending it removes it.
  await press(button(page, TEXT.contestAbandon), traits);
  await press(button(page, TEXT.contestAbandonYes), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(keptLines(page)).toHaveCount(0);
});

/**
 * A cup started, taken on by `goOn` and saved to a file; the page then has no competition kept, and the setup screen
 * is open.
 */
async function openSetupWithCupFile(page: Page, traits: DeviceTraits, goOn = async (): Promise<void> => {}) {
  // The file comes as a download on every device, so the test can take it.
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  await openMenu(page);
  await startCpuCup(page, traits);
  const board = await page.locator(".contest-table").innerText();
  await goOn();
  const [download] = await Promise.all([page.waitForEvent("download"), press(button(page, "Zapisz do pliku"), traits)]);
  expect(download.suggestedFilename()).toMatch(/^telemark-zawody_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json$/);
  const text = await readFile(await download.path());

  await page.evaluate(() => localStorage.clear());
  await reloadGame(page);
  await expect(keptLines(page)).toHaveCount(0);
  await openCompetitionSetup(page, traits);
  const file = { name: download.suggestedFilename(), mimeType: "application/json", buffer: text };
  return { board, file, input: page.getByLabel("Wczytaj z pliku") };
}

test("a cup saved to a file goes on from it on a page without it", async ({ page, traits }) => {
  const { board, file, input } = await openSetupWithCupFile(page, traits);
  await input.setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{") });
  await expect(page.getByText("To nie jest plik zawodów Telemarku.")).toBeVisible();
  await input.setInputFiles(file);
  await expectEvent(page, 1, 2);
  expect(await page.locator(".contest-table").innerText()).toBe(board);
});

test("back after going on from cup standings read in the setup returns to the setup", async ({ page, traits }) => {
  const { file, input } = await openSetupWithCupFile(page, traits, async () => {
    await playCupCompetition(page, traits, 0, twoOwnHills()[0].name);
    await openCupStandings(page, traits);
  });
  await input.setInputFiles(file);
  await press(button(page, "Następny konkurs"), traits);
  await expectEvent(page, 2, 2);
  await page.goBack();
  await expect(input).toBeAttached();
});

test("a competition file that is slow to read does not start the competition once the setup is left", async ({
  page,
  traits,
}) => {
  const { file, input } = await openSetupWithCupFile(page, traits);
  // The file arrives only when the test lets it, as one from a slow source does.
  await page.evaluate(() => {
    Blob.prototype.text = function slow(this: Blob) {
      return new Promise<string>((resolve) => {
        Reflect.set(globalThis, "releaseFile", () => resolve(new Response(this).text()));
      });
    };
  });
  await input.setInputFiles(file);
  await backToMenu(page, traits);
  await press(button(page, TEXT.training), traits);
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeVisible();
  await page.evaluate(() => {
    const release: unknown = Reflect.get(globalThis, "releaseFile");
    if (typeof release === "function") Reflect.apply(release, undefined, []);
  });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("every name of a full field stays whole at 320, 390 and 1280 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the widths are set by the test");
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const players = Array.from({ length: 7 }, (_v, i) => `Gracz ${i + 2}`);
  const rivals = ["Florian Hasenauer", "Tomasz Wierzbicki", "Jonas Kellerhals", "Mikael Sundqvist"];
  await setUp(page, traits, Object.fromEntries([...players, ...rivals].map((name) => [name, true])));
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("button", { name: "Cała tabela" })).toBeVisible();
  await press(button(page, "Cała tabela"), traits);
  await expect(page.locator(".contest-row")).toHaveCount(16);
  const problems: string[] = [];
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const problem of await layoutProblems(page)) problems.push(`${width} px: ${problem}`);
    const names = page.locator(".contest-row .contest-who");
    const cut = (await endsDrawn(names)).flatMap((ok, at) => (ok ? [] : [`${width} px: name ${at} is cut off`]));
    problems.push(...cut);
  }
  expect(problems).toEqual([]);
});

test("the widest usual distance and total fit their columns, so the board does not move when jumps come in", async ({
  page,
  traits,
}) => {
  test.skip(!traits.desktop, "the widths are set by the test");
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const players = Array.from({ length: 7 }, (_v, i) => `Gracz ${i + 2}`);
  const rivals = ["Florian Hasenauer", "Tomasz Wierzbicki", "Jonas Kellerhals", "Mikael Sundqvist"];
  await setUp(page, traits, Object.fromEntries([...players, ...rivals].map((name) => [name, true])));
  await press(button(page, TEXT.contestStart), traits);
  const widths = [320, 390, 1280];
  const columns = async (): Promise<string[]> => {
    const all: string[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const cells = await page
        .locator(".contest-row")
        .first()
        .locator("> *")
        .evaluateAll((row) => row.map((c) => Math.round(c.getBoundingClientRect().width)));
      const spilled = await layoutProblems(page);
      all.push(`${width} px: ${cells.join(" ")}${spilled.map((p) => `, ${p}`).join("")}`);
    }
    return all;
  };
  const empty = await columns();
  await page
    .locator(".contest-row")
    .first()
    .locator(".contest-jump")
    .evaluateAll((cells) => {
      const cell = cells[0];
      if (cell !== undefined) {
        cell.innerHTML =
          '<span class="contest-distance">312,40<span class="contest-unit"> m</span></span><span class="sr-only"> 199,50 pkt</span>';
      }
    });
  await page
    .locator(".contest-row")
    .first()
    .locator(".contest-total")
    .evaluateAll((cells) => {
      const cell = cells[0];
      if (cell !== undefined) cell.innerHTML = '<span class="contest-total-value">999,99</span>';
    });
  expect(await columns(), "the board with the widest jumps").toEqual(empty);
});
