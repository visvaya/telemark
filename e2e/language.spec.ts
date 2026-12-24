// The language of the game while it runs: the choice on the settings screen, what a reload keeps and what a player
// sees when the files of a language cannot be fetched.
import { button } from "./support/app";
import { CATALOGS, chooseLanguage, pageTitle } from "./support/catalogs";
import { expect, test } from "./support/fixtures";

// The saved language is Polish's rival here, so the browser asks for German.
test.use({ locale: "de-DE" });

const { de, en, fi, pl } = CATALOGS;

test("a language chosen on the settings screen is shown at once and kept after a reload", async ({ page }) => {
  await page.goto("/");
  await button(page, de.menu.settings).click();
  const choice = page.getByRole("combobox", { name: de.settings.language, exact: true });
  await choice.focus();
  await chooseLanguage(page, "de", "fi");
  // The list of languages keeps the focus: a player of the keyboard stays where the choice was made.
  await expect(page.getByRole("combobox", { name: fi.settings.language, exact: true })).toBeFocused();
  await expect(page).toHaveTitle(pageTitle("fi", fi.pageTitle.settings));
  await expect(page.locator("html")).toHaveAttribute("lang", "fi");

  await page.reload();
  await expect(button(page, fi.menu.settings)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fi");
});

test.describe("when the files of a language cannot be fetched", () => {
  // Each test is a first visit: no worker answers for its page yet, so the test can refuse a request of the page.
  test.use({
    expectedProblems: /Failed to load resource|net::ERR_FAILED|dynamically imported module|Importing a module script/,
  });

  test("the game starts in English when the browser's language is the one missing", async ({ page }) => {
    await page.route(/\/assets\/de-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(button(page, en.menu.settings)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("a chosen language that is missing leaves the one shown", async ({ page }) => {
    await page.route(/\/assets\/fi-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await button(page, de.menu.settings).click();
    const refused = page.waitForEvent("requestfailed");
    await page.getByRole("combobox", { name: de.settings.language, exact: true }).selectOption("fi");
    await refused;
    await expect(page.getByRole("heading", { level: 1, name: de.settings.title, exact: true })).toBeVisible();
  });

  test("with no language at all the page keeps its note and offers to load again", async ({ page }) => {
    await page.route(/\/assets\/(?:de|en|pl)-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("link", { name: de.page.reload })).toBeVisible();
    await expect(page.getByRole("button", { name: pl.menu.settings })).toHaveCount(0);
  });
});
