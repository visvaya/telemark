import type { Locator, Page } from "@playwright/test";
import {
  button,
  keepRecord,
  openCompetitionSetup,
  openHillList,
  openJumpFromStart,
  openMenu,
  press,
  SAVE_KEY,
  storedSave,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { ownHill } from "./support/competition";
import { boxOf, bottomOf, rightOf } from "./support/geometry";
import { playCleanJump } from "./support/jump";
import { moveRecordReplay } from "./support/replays";

// The lists of hills in training and in the setup of a competition: no name is cut or broken, the record reads
// short on a narrow screen, and the button for the record's replay stands in the record's line, clear of its text.

test.skip(({ traits }) => !traits.desktop, "the window is set by the test; one profile per engine is enough");

const PHONE_UPRIGHT = { name: "phone upright", width: 390, height: 844 };
const PHONE_SIDEWAYS = { name: "phone sideways", width: 844, height: 390 };
const DESKTOP = { name: "desktop", width: 1200, height: 900 };
const SIZES = [PHONE_UPRIGHT, PHONE_SIDEWAYS, DESKTOP];
/** Widths at which two lists stand side by side with the whole word "rekord" in the record's line. */
const TWO_LISTS_WITH_WORD = [520, 600, 640].map((width) => ({ name: `${width} px`, width, height: 900 }));
/** A name longer than those of the game's own hills; the original's hills read from the player's files may be this long. */
const LONG_NAME = "Oberstdorf Heini";
/** Where the style sheet of the competition table, which has the short forms, takes over from the long ones. */
const SHORT_FORMS_BELOW_PX = 760;
/** The two screens that list the hills, with how to reach each and where its names are. */
const SCREENS = [
  { name: "training", open: openHillList, names: ".hill-section .hill-item-name" },
  { name: "competition", open: openCompetitionSetup, names: ".contest-hill-group .hill-item-name" },
];
/** The last hill of the game: the second of the two lists in training. */
const LAST_HILL = ownHill("own-35");

/** Opens the setup of a competition and keeps a record on the built-in hill; a change writes the save first. */
async function openSetupWithRecord(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await keepRecord(page);
}

/** Whether the text of the element shows whole, on one line: nothing of it lies outside its box. */
const isWholeOnOneLine = (name: Locator): Promise<boolean> =>
  name.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const lines = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
    return lines.size === 1 && element.scrollWidth <= element.clientWidth;
  });

/** The second hill of a list is given a longer name, as one of a player's own hills may have. */
const renameSecondHill = (names: Locator): Promise<void> =>
  names.nth(1).evaluate((element, text) => {
    element.replaceChildren(text);
  }, LONG_NAME);

test("no hill name is cut or broken in training or in the setup of a competition, whatever the width", async ({
  page,
  traits,
}) => {
  await openSetupWithRecord(page, traits);

  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const screen of SCREENS) {
      await openMenu(page);
      await screen.open(page, traits);
      const names = page.locator(screen.names);
      await renameSecondHill(names);
      const where = `${screen.name} at ${size.name}`;
      for (const name of await names.all())
        expect(await isWholeOnOneLine(name), `${await name.textContent()} in ${where}`).toBe(true);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `the page does not scroll sideways, ${where}`).toBeLessThanOrEqual(0);
    }
  }
});

test("training puts the lists side by side only when the whole of them fits", async ({ page, traits }) => {
  await openMenu(page);
  await page.setViewportSize(PHONE_UPRIGHT);
  await openHillList(page, traits);
  await renameSecondHill(page.locator(".hill-section .hill-item-name"));
  const columns = page.locator(".hill-section").first().locator(".hill-grid");
  await expect(columns).toHaveCount(2);
  /** How far the second list starts below the end of the first: zero or less when they stand side by side. */
  const secondBelowFirst = async () => (await boxOf(columns.nth(1))).y - bottomOf(await boxOf(columns.nth(0)));
  expect(await secondBelowFirst(), "one column on a phone held upright").toBeGreaterThanOrEqual(0);
  await page.setViewportSize(DESKTOP);
  expect(await secondBelowFirst(), "two columns on a desktop").toBeLessThan(0);
});

test("a record reads R. where the table has its short forms and says the word in full either way", async ({
  page,
  traits,
}) => {
  await openSetupWithRecord(page, traits);
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const short = page.locator(".contest-hill-group .contest-short").first();
  const hill = page.locator(".contest-hill-group input").first();
  await expect(short).toBeAttached();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const shown = await short.evaluate((element) => getComputedStyle(element).display !== "none");
    expect(shown, `the short form at ${size.name}`).toBe(size.width < SHORT_FORMS_BELOW_PX);
    await expect(hill, `description at ${size.name}`).toHaveAccessibleDescription("rekord 123,5 m");
  }
});

test("the button for the record's replay stands in the record's line, 24 px high, clear of the hill's name", async ({
  page,
  traits,
}) => {
  test.setTimeout(120_000);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await openMenu(page);
    await openHillList(page, traits);
    const row = page.locator(".hill-row:has(.hill-replay)").first();
    await expect(row).toBeVisible();
    const replay = await boxOf(row.locator(".hill-replay"));
    const kPoint = await boxOf(row.locator(".hill-item-k"));
    const record = await boxOf(row.locator(".hill-item-record"));
    const rowBox = await boxOf(row);
    expect(replay.height, `height of the button at ${size.name}`).toBeCloseTo(24, 0);
    expect(replay.y, `the button is below the K point at ${size.name}`).toBeGreaterThanOrEqual(bottomOf(kPoint));
    expect(
      Math.abs(replay.y + replay.height / 2 - (record.y + record.height / 2)),
      `level with the record at ${size.name}`,
    ).toBeLessThanOrEqual(2);
    expect(rightOf(replay), `inside the row at ${size.name}`).toBeLessThanOrEqual(rightOf(rowBox));
  }
});

test("the button for a record's replay does not lie over the record's text, in the second list either", async ({
  page,
  traits,
}) => {
  test.setTimeout(120_000);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  // The replay of the record, with a three-digit distance, goes to the last hill, where the shortest rows are.
  await moveRecordReplay(page, LAST_HILL);
  await page.evaluate(
    ({ key, id }) => {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      const save = typeof parsed === "object" && parsed !== null ? parsed : {};
      const record = { distanceM: 154.14, points: 120, dateIso: "2026-10-20T08:00:00.000Z" };
      localStorage.setItem(key, JSON.stringify({ ...save, records: { [id]: record } }));
    },
    { key: SAVE_KEY, id: LAST_HILL.id },
  );
  for (const size of [PHONE_UPRIGHT, ...TWO_LISTS_WITH_WORD, PHONE_SIDEWAYS, DESKTOP]) {
    await page.setViewportSize(size);
    await openMenu(page);
    await openHillList(page, traits);
    const row = page.locator(".hill-row:has(.hill-replay)");
    await expect(row).toBeVisible();
    const replay = await boxOf(row.locator(".hill-replay"));
    const textRight = await row.locator(".hill-item-record").evaluate((record) => {
      const range = document.createRange();
      range.selectNodeContents(record);
      return Math.max(...Array.from(range.getClientRects(), (rect) => rect.right));
    });
    expect(textRight, `the text ends before the button at ${size.name}`).toBeLessThanOrEqual(replay.x);
  }
});
