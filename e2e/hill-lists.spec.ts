import type { Locator, Page } from "@playwright/test";
import {
  button,
  keepRecord,
  openCompetitionSetup,
  openHillList,
  openJumpFromStart,
  openMenu,
  press,
  storedSave,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { boxOf, bottomOf, rightOf } from "./support/geometry";
import { playCleanJump } from "./support/jump";

// The lists of hills in training and in the setup of a competition: no name is cut, the record reads short on a
// narrow screen, and the button for the record's replay stands in the record's line.

test.skip(({ traits }) => !traits.desktop, "the window is set by the test; one profile per engine is enough");

const PHONE_UPRIGHT = { name: "phone upright", width: 390, height: 844 };
const PHONE_SIDEWAYS = { name: "phone sideways", width: 844, height: 390 };
const DESKTOP = { name: "desktop", width: 1200, height: 900 };
const SIZES = [PHONE_UPRIGHT, PHONE_SIDEWAYS, DESKTOP];
/** A name longer than those of the game's own hills; the original's hills read from the player's files may be this long. */
const LONG_NAME = "Oberstdorf Heini";
const NARROW_PX = 480;
/** The two screens that list the hills, with how to reach each and where its names are. */
const SCREENS = [
  { name: "training", open: openHillList, names: ".hill-section .hill-item-name" },
  { name: "competition", open: openCompetitionSetup, names: ".contest-hill-group .hill-item-name" },
];

/** Opens the setup of a competition and keeps a record on the built-in hill; a change writes the save first. */
async function openSetupWithRecord(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await keepRecord(page);
}

/** Whether the text of the element shows whole: nothing of it lies outside its box. */
const isWhole = (name: Locator): Promise<boolean> =>
  name.evaluate(
    (element) => element.scrollWidth <= element.clientWidth && element.scrollHeight <= element.clientHeight,
  );

/** The first hill with this name text, replaced by a longer one, as a player's own hills may have. */
const renameSecondHill = (names: Locator): Promise<void> =>
  names.nth(1).evaluate((element, text) => {
    element.replaceChildren(text);
  }, LONG_NAME);

test("no hill name is cut in training or in the setup of a competition, whatever the width", async ({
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
        expect(await isWhole(name), `${await name.textContent()} in ${where}`).toBe(true);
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

test("the record reads R. on a narrow screen and the word in full on a wide one, and says the word either way", async ({
  page,
  traits,
}) => {
  await openSetupWithRecord(page, traits);
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const word = page.locator(".contest-hill-group .record-word").first();
  const hill = page.locator(".contest-hill-group input").first();
  await expect(word).toBeAttached();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const shown = await word.evaluate((element) => getComputedStyle(element, "::before").content);
    expect(shown.startsWith('"R."'), `the short form at ${size.name}: ${shown}`).toBe(size.width <= NARROW_PX);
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
    const row = page.locator(".hill-row-watchable").first();
    await expect(row).toBeVisible();
    const replay = await boxOf(row.locator(".hill-replay"));
    const kPoint = await boxOf(row.locator(".hill-item-k"));
    const record = await boxOf(row.locator(".hill-item-record"));
    const rowBox = await boxOf(row);
    expect(replay.height, `height of the button at ${size.name}`).toBeCloseTo(24, 0);
    expect(replay.y, `the button is below the K point at ${size.name}`).toBeGreaterThanOrEqual(bottomOf(kPoint));
    expect(
      Math.abs(replay.y + replay.height / 2 - (record.y + record.height / 2)),
      `level with the record at ${size.name} ${JSON.stringify([replay, record, kPoint, rowBox])}`,
    ).toBeLessThanOrEqual(2);
    expect(rightOf(replay), `inside the row at ${size.name}`).toBeLessThanOrEqual(rightOf(rowBox));
  }
});
