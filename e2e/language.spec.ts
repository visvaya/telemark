// The language of the game while it runs: the choice on the settings screen, what a reload keeps and what a player
// sees when the files of a language cannot be fetched.
import type { BrowserContext, Page } from "@playwright/test";
import type { LanguageId } from "../src/text/language";
import { button, openMenu, press, SAVE_KEY } from "./support/app";
import { CATALOGS, chooseLanguage, pageTitle } from "./support/catalogs";
import { startCpuCup } from "./support/competition";
import { expect, test } from "./support/fixtures";
import { openSeededReplays, REMOVE_OF_A_REPLAY } from "./support/replays";
import { setWithin } from "./support/typeset-text";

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

test.describe("a saved language that cannot be fetched, with a browser whose language has signs of its own", () => {
  test.use({
    locale: "ja-JP",
    expectedProblems: /Failed to load resource|net::ERR_FAILED|dynamically imported module|Importing a module script/,
  });

  test("the first screen waits for the font of the language shown", async ({ page }) => {
    await page.route(/\/assets\/de-[^/]+\.js$/, (route) => route.abort());
    // Late enough to miss a first screen that does not wait for it.
    await page.route(/telemark-japanese[^/]*\.woff2$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.continue();
    });
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
      key: SAVE_KEY,
      save: JSON.stringify({ schemaVersion: 2, records: {}, settings: { language: "de" } }),
    });
    const drawings = await recordDrawings(page);
    await page.goto("/");
    await expect(button(page, ja.menu.settings)).toBeVisible();
    const [first] = await drawings();
    expect(first).toMatchObject({ lang: "ja", japaneseReady: true });
  });
});

/** A second window of the game chooses another language, which this one then shows too. */
async function chooseInAnotherWindow(context: BrowserContext, from: LanguageId, to: LanguageId): Promise<void> {
  const other = await context.newPage();
  await other.goto("/");
  await button(other, CATALOGS[from].menu.settings).click();
  await chooseLanguage(other, from, to);
}

/** A note of a catalog as the screen shows it: the catalog marks with "|" where a word may break. */
const noteShowing = (text: string): RegExp => setWithin(text.replaceAll("|", ""));

test.describe("what a screen has said, after another window has changed the language", () => {
  test.use({ locale: "pl-PL" });

  test("what became of a saved competition is told in the new language", async ({ page, context, traits }) => {
    // The file comes as a download on every device.
    await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
    await openMenu(page);
    await startCpuCup(page, traits);
    await Promise.all([page.waitForEvent("download"), press(button(page, pl.competition.saveToFile), traits)]);
    await expect(page.getByRole("status").filter({ hasText: pl.competition.fileSaved.downloaded })).toBeVisible();
    await chooseInAnotherWindow(context, "pl", "en");
    await expect(button(page, en.competition.saveToFile)).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: en.competition.fileSaved.downloaded })).toBeVisible();
  });

  test("a question about a removal that lapsed does not come back", async ({ page, context, traits }) => {
    await openSeededReplays(page, traits);
    await press(page.getByRole("button", { name: REMOVE_OF_A_REPLAY }).first(), traits);
    const question = page.getByText(noteShowing(pl.replays.removeArmed));
    // Shown in its place and read out, so the note stands twice.
    await expect(question).toHaveCount(2);
    // The question lapses after its 5 s.
    await expect(question).toHaveCount(0, { timeout: 10_000 });
    await chooseInAnotherWindow(context, "pl", "en");
    await expect(page.getByRole("heading", { level: 1, name: en.replays.title, exact: true })).toBeVisible();
    await expect(question).toHaveCount(0);
    await expect(page.getByText(noteShowing(en.replays.removeArmed))).toHaveCount(0);
  });

  test("a note about a refused file is not left in the language left behind", async ({ page, context, traits }) => {
    await openSeededReplays(page, traits);
    const file = { name: "notes.txt", mimeType: "application/octet-stream", buffer: Buffer.from("x") };
    await page.locator('input[type="file"]').setInputFiles(file);
    // Shown in its place and read out, so the note stands twice.
    const note = page.getByText(noteShowing(pl.replays.notReplayFile));
    await expect(note.first()).toBeVisible();
    await chooseInAnotherWindow(context, "pl", "en");
    await expect(page.getByRole("heading", { level: 1, name: en.replays.title, exact: true })).toBeVisible();
    await expect(note).toHaveCount(0);
  });
});

test.describe("a language that is still on its way", () => {
  test.use({ locale: "pl-PL" });

  test("is not said to be missing", async ({ page }) => {
    const held = Promise.withResolvers<void>();
    await page.route(/\/assets\/pl-[^/]+\.js$/, async (route) => {
      await held.promise;
      await route.continue();
    });
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
      key: SAVE_KEY,
      save: JSON.stringify({ schemaVersion: 2, records: {}, settings: { language: "en" } }),
    });
    await page.goto("/");
    await button(page, en.menu.settings).click();
    const asked = page.waitForRequest(/\/assets\/pl-[^/]+\.js$/);
    await page.getByRole("combobox", { name: en.settings.language, exact: true }).selectOption("pl");
    await asked;
    await expect(page.getByText(noteShowing(en.settings.languageFailed))).toHaveCount(0);
    held.resolve();
    await expect(page.getByRole("heading", { level: 1, name: pl.settings.title, exact: true })).toBeVisible();
  });
});
