import type { Page } from "@playwright/test";
import {
  button,
  jumpCanvas,
  openCompetitionSetup,
  openHillList,
  openJump,
  openJumpControls,
  openMenu,
  openOutfit,
  phoneLayout,
  press,
  TEXT,
} from "./support/app";
import { expect, test } from "./support/fixtures";

/** The entry of the history the page is on, and how many there are. */
const historyAt = (page: Page) => page.evaluate(() => ({ length: history.length, entry: history.state as unknown }));
const entryOf = async (page: Page) => (await historyAt(page)).entry;
const MENU_ENTRY = { screen: "menu", depth: 0 };

/** How many history entries a jump opened from the hill list lies above the menu: the details on a phone add one. */
const jumpEntries = (page: Page, traits: Parameters<typeof phoneLayout>[1]): number =>
  phoneLayout(page, traits) ? 3 : 2;

test("back from a side screen returns to the main menu", async ({ page, traits }) => {
  await openMenu(page);
  await openOutfit(page, traits);
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByRole("heading", { name: TEXT.outfitTitle })).toHaveCount(0);
});

test("back from a screen opened from a side screen returns one level", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("heading", { name: "Puchar Świata", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.competition, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Puchar Świata", exact: true })).toHaveCount(0);
});

test("back on the jump screen opens its pause menu, which a further back keeps, and after a tap back closes it", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openHillList(page, traits);
  await openJump(page, traits);
  await page.goBack();
  await expect(button(page, TEXT.resume)).toBeVisible();
  // No tap or key since, so the game adds no entry: the next backs land lower and the menu stays open.
  for (let step = 1; step < jumpEntries(page, traits); step += 1) await page.goBack();
  await expect.poll(() => entryOf(page)).toEqual(MENU_ENTRY);
  await expect(button(page, TEXT.resume)).toBeVisible();
  await expect(jumpCanvas(page)).toBeVisible();
  // Escape is no activation either, unlike the tap or click that follows.
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.resume)).toBeHidden();
  expect(await entryOf(page)).toEqual(MENU_ENTRY);
  await openJumpControls(page, traits);
  await expect.poll(() => entryOf(page)).toEqual({ screen: "jump", depth: 1 });
  await page.goBack();
  await expect(button(page, TEXT.resume)).toBeHidden();
  await expect(jumpCanvas(page)).toBeVisible();
});

test("after a back over several entries at once, the way to the menu keeps an entry under it", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openHillList(page, traits);
  await openJump(page, traits);
  const address = page.url();
  await page.evaluate((steps) => history.go(-steps), jumpEntries(page, traits));
  await press(button(page, TEXT.toMainMenu), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect.poll(() => entryOf(page)).toEqual(MENU_ENTRY);
  await page.goBack();
  await expect(page).toHaveURL(address);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  // A tap or key adds the menu's entry back, and a side screen opened from it returns to it.
  await openOutfit(page, traits);
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});

test("a reload adds no entry, on the menu or deeper", async ({ page, traits }) => {
  await openMenu(page);
  const atMenu = await historyAt(page);
  await page.reload();
  await openHillList(page, traits);
  expect((await historyAt(page)).length).toBe(atMenu.length + 1);
  await page.reload();
  await expect.poll(() => entryOf(page)).toEqual(MENU_ENTRY);
  await openOutfit(page, traits);
  expect((await historyAt(page)).length).toBe(atMenu.length + 1);
});

test("a reload on the menu's entry names it the menu's again", async ({ page }) => {
  await openMenu(page);
  // What a back over several entries can leave: the menu's depth under the name of a screen since left.
  await page.evaluate(() => history.replaceState({ screen: "contest", depth: 0 }, ""));
  await page.reload();
  await expect.poll(() => entryOf(page)).toEqual(MENU_ENTRY);
});

test("back on the main menu leaves the game on the main menu", async ({ page }) => {
  await openMenu(page);
  const address = page.url();
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page).toHaveURL(address);
});

test("forward after the screen's own back stays on the main menu, opens no stale screen and adds no entry", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openHillList(page, traits);
  await openJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.toMainMenu), traits);
  await expect.poll(() => entryOf(page)).toEqual(MENU_ENTRY);
  const { length } = await historyAt(page);
  await page.goForward();
  await expect.poll(() => historyAt(page)).toEqual({ length, entry: MENU_ENTRY });
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toHaveCount(0);
});

test("More is an entry of its own, and install, about and privacy return to it", async ({ page, traits }) => {
  await openMenu(page);
  await press(button(page, TEXT.more), traits);
  await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
  expect(await entryOf(page)).toEqual({ screen: "more", depth: 1 });
  for (const [screen, name] of [
    ["install", TEXT.install],
    ["about", TEXT.about],
    ["privacy", TEXT.privacy],
  ] as const) {
    await press(button(page, name), traits);
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    expect(await entryOf(page), screen).toEqual({ screen, depth: 2 });
    await press(button(page, TEXT.back), traits);
    await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
    expect(await entryOf(page), `back from ${screen}`).toEqual({ screen: "more", depth: 1 });
  }
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  expect(await entryOf(page)).toEqual(MENU_ENTRY);
});
