import {
  button,
  jumpCanvas,
  openCompetitionSetup,
  openHillList,
  openJump,
  openMenu,
  openOutfit,
  press,
  TEXT,
} from "./support/app";
import { expect, test } from "./support/fixtures";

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
  await expect(page.getByRole("heading", { name: "Konkurs", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.competition, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Konkurs", exact: true })).toHaveCount(0);
});

test("back on the jump screen opens its pause menu and back again closes it, without leaving the jump", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openHillList(page, traits);
  await openJump(page, traits);
  await page.goBack();
  await expect(button(page, TEXT.resume)).toBeVisible();
  await expect(jumpCanvas(page)).toBeVisible();
  await page.goBack();
  await expect(button(page, TEXT.resume)).toBeHidden();
  await expect(jumpCanvas(page)).toBeVisible();
});

test("back on the main menu leaves the game on the main menu", async ({ page }) => {
  await openMenu(page);
  const address = page.url();
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page).toHaveURL(address);
});

test("forward after the screen's own back stays on the main menu and opens no stale screen", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openOutfit(page, traits);
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByRole("heading", { name: TEXT.outfitTitle })).toHaveCount(0);
});
