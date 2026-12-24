// The language of the game while it runs: the choice on the settings screen, what a reload keeps and what a player
// sees when the files of a language cannot be fetched.
import type { Page } from "@playwright/test";
import { button, SAVE_KEY } from "./support/app";
import { CATALOGS, chooseLanguage, pageTitle } from "./support/catalogs";
import { expect, test } from "./support/fixtures";

// The saved language is Polish's rival here, so the browser asks for German.
test.use({ locale: "de-DE" });

const { de, en, fi, ja, pl } = CATALOGS;

/** One drawing of the game: the language of the page, its text and whether the Japanese face can be drawn. */
interface Drawing {
  lang: string;
  text: string;
  japaneseReady: boolean;
}

/** Keeps every drawing of the game from the first one, on each load of the page from now on. */
async function recordDrawings(page: Page): Promise<() => Promise<Drawing[]>> {
  await page.addInitScript(() => {
    const drawings: object[] = [];
    Object.assign(globalThis, { drawings });
    new MutationObserver(() => {
      // The notes before the game have a link and no button.
      const root = document.querySelector("#root");
      if (!root?.querySelector("button")) return;
      drawings.push({
        lang: document.documentElement.lang,
        text: root.textContent,
        japaneseReady: document.fonts.check('1em "Telemark Japanese"', "\u3042"),
      });
    }).observe(document, { subtree: true, childList: true, characterData: true, attributeFilter: ["lang"] });
  });
  return () => page.evaluate<Drawing[]>("drawings");
}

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

  const drawings = await recordDrawings(page);
  await page.reload();
  await expect(button(page, fi.menu.settings)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fi");
  // From the first drawing on: the saved language is there before the game is shown.
  const drawn = await drawings();
  expect([...new Set(drawn.map(({ lang }) => lang))]).toEqual(["fi"]);
  expect(drawn.filter(({ text }) => text.includes(de.menu.settings))).toEqual([]);
});

test("a saved language with a font of its own is drawn with it from the first screen", async ({ page }) => {
  // Late enough to miss a first screen that does not wait for it.
  await page.route(/telemark-japanese[^/]*\.woff2$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY,
    save: JSON.stringify({ schemaVersion: 2, records: {}, settings: { language: "ja" } }),
  });
  const drawings = await recordDrawings(page);
  await page.goto("/");
  await expect(button(page, ja.menu.settings)).toBeVisible();
  const [first] = await drawings();
  expect(first).toMatchObject({ lang: "ja", japaneseReady: true });
});

test("the device's own faces can be chosen for the signs, without the file of the game's", async ({ page }) => {
  const fetched: string[] = [];
  page.on("request", (request) => {
    if (/telemark-japanese[^/]*\.woff2$/.test(request.url())) fetched.push(request.url());
  });
  // Written once: a later load reads what the game has saved.
  await page.addInitScript(({ key, save }) => localStorage.getItem(key) ?? localStorage.setItem(key, save), {
    key: SAVE_KEY,
    save: JSON.stringify({ schemaVersion: 2, records: {}, settings: { language: "ja", signFont: "system" } }),
  });
  const faces = () => button(page, ja.menu.settings).evaluate((element) => getComputedStyle(element).fontFamily);
  await page.goto("/");
  expect(await faces()).toContain("Hiragino Sans");
  expect(await faces()).not.toContain("Telemark Japanese");
  await button(page, ja.menu.settings).click();
  await expect(page.getByRole("heading", { level: 1, name: ja.settings.title, exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(fetched).toEqual([]);

  const choice = page.getByRole("combobox", { name: ja.settings.signFont, exact: true });
  await choice.selectOption("pixel");
  await expect.poll(() => fetched.length).toBeGreaterThan(0);
  await choice.selectOption("system");
  await page.reload();
  expect(await faces()).toContain("Hiragino Sans");
  await button(page, ja.menu.settings).click();
  await expect(choice).toHaveValue("system");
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
    await button(page, en.menu.settings).click();
    await expect(page.getByRole("status").filter({ hasText: en.settings.languageFailed })).toBeVisible();
  });

  test("a chosen language that is missing leaves the one shown, and the settings say so", async ({ page }) => {
    await page.route(/\/assets\/fi-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await button(page, de.menu.settings).click();
    const refused = page.waitForEvent("requestfailed");
    await page.getByRole("combobox", { name: de.settings.language, exact: true }).selectOption("fi");
    await refused;
    await expect(page.getByRole("heading", { level: 1, name: de.settings.title, exact: true })).toBeVisible();
    const note = page.getByRole("status").filter({ hasText: de.settings.languageFailed });
    await expect(note).toBeVisible();
    // Another choice takes the note with it.
    await page.getByRole("combobox", { name: de.settings.language, exact: true }).selectOption("en");
    await expect(page.getByRole("heading", { level: 1, name: en.settings.title, exact: true })).toBeVisible();
    await expect(page.getByText(en.settings.languageFailed)).toHaveCount(0);
  });

  test("with no language at all the page keeps its note and offers to load again", async ({ page }) => {
    await page.route(/\/assets\/(?:de|en|pl)-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("link", { name: de.page.reload })).toBeVisible();
    await expect(page.getByRole("button", { name: pl.menu.settings })).toHaveCount(0);
  });
});
