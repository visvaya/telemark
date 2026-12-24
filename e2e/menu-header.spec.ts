// The header of the main menu: it stays short in every language, and its flag changes the language there.
import type { Page } from "@playwright/test";
import { LANGUAGE_IDS, type LanguageId } from "../src/text/language";
import { button, openMenu, reloadGame, SAVE_KEY } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { expect, test } from "./support/fixtures";

const { de, fi, pl } = CATALOGS;

/** The widths of the common phones held upright. */
const PHONE_WIDTHS_PX = [375, 390] as const;

const flagOf = (page: Page, language: LanguageId) =>
  page.getByRole("combobox", { name: CATALOGS[language].settings.language, exact: true });

/** How the header is laid out: the lines its texts take, what sticks out of it, and where the flag stands. */
function measureHeader(page: Page) {
  return page.locator("main header").evaluate((header) => {
    const find = (selector: string): Element => {
      const found = header.querySelector(selector);
      if (!found) throw new Error(`no ${selector} in the header`);
      return found;
    };
    const box = (selector: string) => find(selector).getBoundingClientRect();
    const lines = (selector: string, of = selector) =>
      Math.round(box(selector).height / Number(getComputedStyle(find(of)).lineHeight.replace("px", "")));
    const edge = header.getBoundingClientRect().right;
    const tagline = box(".subtitle > span:first-child");
    const version = box(".subtitle-version");
    const title = box("h1");
    const flag = box(".language-flag span");
    const target = box("select");
    return {
      taglineLines: lines(".subtitle > span:first-child", ".subtitle"),
      versionBesideTagline: version.top < tagline.bottom && version.left >= tagline.right,
      homageLines: lines(".homage"),
      overflowPx: Math.max(
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        Math.ceil(version.right - edge - 0.5),
      ),
      flagFromEdgePx: Math.round(edge - flag.right),
      // The sign of the check stands under the flag: a finger must not take one for the other.
      signBelowFlagPx: Math.round(box(".subtitle-version button").top - flag.bottom),
      flagOffTitleLinePx: Math.round(Math.abs(flag.top + flag.height / 2 - (title.top + title.height / 2))),
      frame: getComputedStyle(find(".language-flag span")).borderTopWidth,
      frameWidthPx: flag.width,
      targetWidthPx: target.width,
      targetHeightPx: target.height,
    };
  });
}

for (const language of LANGUAGE_IDS) {
  test(`the header is short on a phone in ${language}`, async ({ page }) => {
    await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
      key: SAVE_KEY,
      save: JSON.stringify({ schemaVersion: 2, records: {}, settings: { language } }),
    });
    await page.goto("/");
    // The sign of the check follows the version, on the same line.
    await expect(button(page, CATALOGS[language].offline.check.button)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of PHONE_WIDTHS_PX) {
      await page.setViewportSize({ width, height: 800 });
      const header = await measureHeader(page);
      expect(header, `${width} px`).toMatchObject({
        taglineLines: 1,
        versionBesideTagline: true,
        overflowPx: 0,
        flagFromEdgePx: 0,
        flagOffTitleLinePx: 0,
        frame: "3px",
        frameWidthPx: 44,
        targetWidthPx: 44,
        targetHeightPx: 44,
      });
      expect(header.signBelowFlagPx, `${width} px`).toBeGreaterThanOrEqual(4);
      expect(header.homageLines, `${width} px`).toBeLessThanOrEqual(2);
    }
  });
}

test("the flag changes the language at once, keeps the focus and is kept after a reload", async ({ page }) => {
  await openMenu(page);
  const flag = flagOf(page, "pl");
  await expect(flag).toHaveValue("auto");
  const frame = page.locator(".language-flag span");
  const outline = () => frame.evaluate((element) => getComputedStyle(element).outlineColor);
  const unfocused = await outline();
  // The key makes the browser count the focus as the keyboard's.
  await page.keyboard.press("Shift");
  await flag.focus();
  await expect.poll(outline).not.toBe(unfocused);

  await flag.selectOption("de");
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(flagOf(page, "de")).toBeFocused();
  await expect(flagOf(page, "de")).toHaveValue("de");
  // The list names the choice; its flag is a picture only.
  await expect(page.getByRole("img", { name: de.flags.countryName.DE })).toHaveCount(0);

  await reloadGame(page);
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(flagOf(page, "de")).toHaveValue("de");
});

test("a message of the menu is not left in the language left behind", async ({ page }) => {
  await openMenu(page);
  const file = { name: "notes.txt", mimeType: "application/octet-stream", buffer: Buffer.from("x") };
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.locator('main > p[role="status"]')).toHaveCount(1);
  await flagOf(page, "pl").selectOption("de");
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(page.locator('main > p[role="status"]')).toHaveCount(0);
  // Back again, what was said before the change does not return.
  await flagOf(page, "de").selectOption("pl");
  await expect(button(page, pl.menu.settings)).toBeVisible();
  await expect(page.locator('main > p[role="status"]')).toHaveCount(0);
});

test.describe("when the files of a language cannot be fetched", () => {
  // A first visit: no worker answers for the page yet, so the test can refuse a request of it.
  test.use({
    expectedProblems: /Failed to load resource|net::ERR_FAILED|dynamically imported module|Importing a module script/,
  });

  test("the flag leaves the language shown, and the menu says so", async ({ page }) => {
    await page.route(/\/assets\/fi-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await flagOf(page, "pl").selectOption("fi");
    await expect(page.getByRole("status").filter({ hasText: pl.settings.languageFailed })).toBeVisible();
    await expect(button(page, pl.menu.settings)).toBeVisible();
    await expect(page.getByText(fi.menu.settings, { exact: true })).toHaveCount(0);
    // Another choice takes the note with it.
    await flagOf(page, "pl").selectOption("de");
    await expect(button(page, de.menu.settings)).toBeVisible();
    await expect(page.getByText(de.settings.languageFailed)).toHaveCount(0);
  });
});
