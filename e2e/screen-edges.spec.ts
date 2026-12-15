import type { Locator, Page } from "@playwright/test";
import {
  builtInHill,
  BUILT_IN_HILL_ID,
  button,
  leaveJumpForHills,
  onEachMenuScreen,
  openCompetitionSetup,
  openHillList,
  openJump,
  openMenu,
  press,
  SAVE_KEY,
  storedSave,
  TEXT,
} from "./support/app";
import { UI_TEXT } from "../src/text/ui-text";
import { expect, test } from "./support/fixtures";

// The menu screens share one left edge and one look of a hill's row: headings, choices and notes start where the
// section labels start, and the K point and a record read alike on every list of hills.

const EDGE_SLACK_PX = 1;

/** Where the first line of an element's text starts, or the box or flag that leads it. */
const inkLeft = (locator: Locator): Promise<number> =>
  locator.evaluate((element) => {
    const lead = element.querySelector("input[type='checkbox'], .flag-icon");
    if (lead !== null) return lead.getBoundingClientRect().left;
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects()[0]?.left ?? Number.NaN;
  });

const colourOf = (locator: Locator): Promise<string> => locator.evaluate((element) => getComputedStyle(element).color);

/** A record on the built-in hill, as a jump there would keep it. */
async function keepRecord(page: Page): Promise<void> {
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

test("choices and lists start at the edge of the label above them", async ({ page, traits }) => {
  await openMenu(page);
  const menuLabel = page.getByRole("heading", { name: TEXT.menuHeading });
  expect(Math.abs((await inkLeft(button(page, TEXT.settings))) - (await inkLeft(menuLabel)))).toBeLessThanOrEqual(
    EDGE_SLACK_PX,
  );

  await openHillList(page, traits);
  const ownLabel = page.locator(".hill-section-title").first();
  expect(Math.abs((await inkLeft(builtInHill(page))) - (await inkLeft(ownLabel)))).toBeLessThanOrEqual(EDGE_SLACK_PX);

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const hillsLabel = page.locator("#contest-hill");
  const firstBox = page.locator(".contest-hill-group .settings-check").first();
  expect(Math.abs((await inkLeft(firstBox)) - (await inkLeft(hillsLabel)))).toBeLessThanOrEqual(EDGE_SLACK_PX);
});

test("the K point and a record read alike in training, in the competition setup and in the jump menu", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  // A change writes the save; the record goes into it after that.
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect.poll(() => storedSave(page)).not.toBeNull();
  await keepRecord(page);

  await openMenu(page);
  await openHillList(page, traits);
  const value = await colourOf(page.locator(".hill-item-k").first());
  await expect(page.locator(".hill-item-record").first()).toHaveCSS("color", value);

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await expect(page.locator(".contest-hill-group .hill-item-k").first()).toHaveCSS("color", value);
  await expect(page.locator(".contest-hill-group .hill-item-record").first()).toHaveCSS("color", value);

  await openMenu(page);
  await openHillList(page, traits);
  await openJump(page, traits);
  await leaveJumpForHills(page, traits);
  const jumpMenu = page.locator(".menu-hills");
  await expect(jumpMenu.locator(".hill-item-k").first()).toHaveCSS("color", value);
  await expect(jumpMenu.locator(".hill-item-record").first()).toHaveCSS("color", value);
});

test("every menu screen sets its title off with a rule, and the link to the original reads as its line", async ({
  page,
  traits,
}) => {
  await onEachMenuScreen(page, traits, async (screen) => {
    const titles = page.locator(".screen-title");
    const count = await titles.count();
    for (let index = 0; index < count; index += 1) {
      await expect(
        titles.nth(index).locator("xpath=(self::*[not(parent::header)] | parent::header)/following-sibling::*[1]"),
        `rule under "${screen}"`,
      ).toHaveClass("rule");
    }
  });
  await openMenu(page);
  const line = page.locator(".homage");
  const color = await line.evaluate((element) => getComputedStyle(element).color);
  await expect(line.getByRole("link", { name: UI_TEXT.menu.homage.original })).toHaveCSS("color", color);
});
