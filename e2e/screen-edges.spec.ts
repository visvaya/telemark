import type { Locator } from "@playwright/test";
import {
  builtInHill,
  button,
  keepRecord,
  leaveJumpForHills,
  onEachMenuScreen,
  openCompetitionSetup,
  openHillList,
  openJump,
  openMenu,
  press,
  storedSave,
  TEXT,
} from "./support/app";
import { messages as UI_TEXT } from "../src/text/locales/pl";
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

// WebKit up to 18 lets the text of a list stick out of its box and widen the page: the menu then scrolled sideways on
// an iPhone, by the name of the language behind the flag. The engines of these tests no longer do, so the style is read.
test("every list to choose from cuts off a text longer than itself", async ({ page, traits }) => {
  const lists: string[] = [];
  const sticking: string[] = [];
  await onEachMenuScreen(page, traits, async (screen) => {
    const found = await page
      .locator("select")
      .evaluateAll((all) => all.map((list) => getComputedStyle(list).overflowX));
    if (found.length > 0) lists.push(screen);
    if (found.includes("visible")) sticking.push(screen);
  });
  expect(lists).toEqual(expect.arrayContaining(["menu", "settings", "competition setup"]));
  expect(sticking).toEqual([]);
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
