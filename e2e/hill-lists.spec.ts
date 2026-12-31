import type { Locator, Page } from "@playwright/test";
import {
  button,
  keepRecord,
  openCompetitionSetup,
  openHillList,
  openJumpFromStart,
  openMenu,
  phoneLayout,
  press,
  SAVE_KEY,
  showBuiltInHillDetails,
  storedSave,
  TEXT,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { ownHill } from "./support/competition";
import { boxOf } from "./support/geometry";
import { playCleanJump } from "./support/jump";
import { moveRecordReplay } from "./support/replays";

// The lists of hills in training and in the setup of a competition: no name is cut or broken, the record reads
// short on a narrow screen, and the training screen shows the record's replay in the details of the hill.

test.skip(({ traits }) => !traits.desktop, "the window is set by the test; one profile per engine is enough");

const PHONE_UPRIGHT = { name: "phone upright", width: 390, height: 844 };
const PHONE_SIDEWAYS = { name: "phone sideways", width: 844, height: 390 };
const DESKTOP = { name: "desktop", width: 1200, height: 900 };
const TABLET_WIDTHS = [520, 600, 640, 768].map((width) => ({ name: `width ${width}`, width, height: 900 }));
const SIZES = [PHONE_UPRIGHT, ...TABLET_WIDTHS, PHONE_SIDEWAYS, DESKTOP];
/** A name longer than those of the game's own hills; the original's hills read from the player's files may be this long. */
const LONG_NAME = "Oberstdorf Heini";
/** Where the style sheet of the competition table, which has the short forms, takes over from the long ones. */
const SHORT_FORMS_BELOW_PX = 760;
/** The two screens that list the hills, with how to reach each and where its names are. */
const SCREENS = [
  { name: "training", open: openHillList, names: ".training-hill-name" },
  { name: "competition", open: openCompetitionSetup, names: ".contest-hill-group .hill-item-name" },
];
/** The last hill of the game: the second of the two lists in training. */
const LAST_HILL = ownHill("own-35");

/** Shows the details of a named hill: a press on a phone, the focus beside the list on a computer. */
async function showDetailsOf(page: Page, traits: DeviceTraits, name: string): Promise<void> {
  if (phoneLayout(page, traits)) {
    await press(page.locator(".training-hill-phone").filter({ hasText: name }).first(), traits);
  } else {
    await page.locator(".training-hill-desk").filter({ hasText: name }).first().focus();
  }
}

/** Opens the setup of a competition and keeps a record on the built-in hill; a change writes the save first. */
async function openSetupWithRecord(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await keepRecord(page);
}

/** Whether none of the text of the element is cut off by its box. */
const isWhole = (name: Locator): Promise<boolean> =>
  name.evaluate(
    (element) => element.scrollWidth <= element.clientWidth + 1 && element.getBoundingClientRect().height > 0,
  );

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
        expect(await isWhole(name), `${await name.textContent()} in ${where}`).toBe(true);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `the page does not scroll sideways, ${where}`).toBeLessThanOrEqual(0);
    }
  }
});

test("a computer's training rows keep one line each, while a phone lists ten hills a page", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await page.setViewportSize(DESKTOP);
  await openHillList(page, traits);
  const names = page.locator(".training-hill-desk .training-hill-name");
  await renameSecondHill(names);
  for (const name of await names.all())
    expect(await isWholeOnOneLine(name), (await name.textContent()) ?? "").toBe(true);
  expect(await names.count()).toBe(10);
  await expect(page.locator(".hill-pages .hill-page-number").first()).toHaveText("1 z 3");

  await page.setViewportSize(PHONE_UPRIGHT);
  await openMenu(page);
  await openHillList(page, traits);
  expect(await page.locator(".training-hill-phone").count()).toBe(10);
  await expect(page.locator(".hill-pages .hill-page-number").first()).toHaveText("1 z 3");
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
    await expect(hill, `description at ${size.name}`).toHaveAccessibleDescription("rekord 123,50 m");
  }
});

test("the button for the record's replay stands in the details of the hill, clear of its text", async ({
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
    await showBuiltInHillDetails(page, traits);
    const replay = page.getByRole("button", { name: /^Powtórka rekordu: / });
    await expect(replay).toBeVisible();
    const box = await replay.boundingBox();
    expect(box?.height ?? 0, `height of the replay button at ${size.name}`).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `the page does not scroll sideways, ${size.name}`).toBeLessThanOrEqual(0);
  }
});

test("a long record in the details of the hill does not lie over the button of its replay", async ({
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
  for (const size of [PHONE_UPRIGHT, PHONE_SIDEWAYS, DESKTOP]) {
    await page.setViewportSize(size);
    await openMenu(page);
    await openHillList(page, traits);
    // The last hill stands on the last page of the first group.
    await press(page.getByRole("button", { name: TEXT.nextPage, exact: true }), traits);
    await press(page.getByRole("button", { name: TEXT.nextPage, exact: true }), traits);
    await showDetailsOf(page, traits, LAST_HILL.name);
    const replay = page.getByRole("button", { name: /^Powtórka rekordu: / });
    await expect(replay).toBeVisible();
    const list = await boxOf(page.locator(".hill-details-list"));
    const replayBox = await boxOf(replay);
    expect(replayBox.y, `below the record, ${size.name}`).toBeGreaterThanOrEqual(list.y + list.height);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `the page does not scroll sideways, ${size.name}`).toBeLessThanOrEqual(0);
  }
});
