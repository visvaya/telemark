// The header of the main menu: version with the refresh sign, the globe and language code, the title and the
// homage; it stays short in every language, and its language picker changes the language there.
import type { Page } from "@playwright/test";
import { LANGUAGE_IDS, type LanguageId } from "../src/text/language";
import { button, openMenu, reloadGame, SAVE_KEY } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { expect, test } from "./support/fixtures";

const { de, fi, pl } = CATALOGS;

/** The widths of the common phones held upright. */
const PHONE_WIDTHS_PX = [375, 390] as const;

const languageOf = (page: Page, language: LanguageId) =>
  page.getByRole("combobox", { name: CATALOGS[language].settings.language, exact: true });

/** How the header is laid out: the lines its texts take, what sticks out of it, and where the controls stand. */
function measureHeader(page: Page) {
  return page.locator("main header").evaluate((header) => {
    const find = (selector: string): Element => {
      const found = header.querySelector(selector);
      if (!found) throw new Error(`no ${selector} in the header`);
      return found;
    };
    const box = (selector: string) => find(selector).getBoundingClientRect();
    const lines = (selector: string) =>
      Math.round(box(selector).height / Number(getComputedStyle(find(selector)).lineHeight.replace("px", "")));
    const edge = header.getBoundingClientRect().right;
    const title = box("h1");
    const version = box(".menu-version-button");
    const face = box(".language-choice-face");
    const target = box("select");
    const homage = box(".menu-homage");
    return {
      titleLines: Math.round(title.height / Number(getComputedStyle(find("h1")).lineHeight.replace("px", ""))),
      titleFontPx: Number(getComputedStyle(find("h1")).fontSize.replace("px", "")),
      homageLines: lines(".menu-homage"),
      overflowPx: Math.max(
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        Math.ceil(face.right - (document.documentElement.clientWidth - 6) - 0.5),
      ),
      controlsOnOneLine: version.top < face.bottom && version.bottom > face.top && version.right <= face.left + 0.5,
      titleBelowControls: title.top >= Math.max(version.bottom, face.bottom) - 0.5,
      versionTextRight: version.right,
      edge,
      homageLeftPx: Math.round(homage.left - header.getBoundingClientRect().left),
      targetWidthPx: target.width,
      targetHeightPx: target.height,
      faceWidthPx: face.width,
      faceHeightPx: face.height,
      selectCoversFace: Math.abs(target.left - face.left) <= 0.5 && Math.abs(target.right - face.right) <= 0.5,
      globeShown: header.querySelector(".language-choice-face svg") !== null,
      code: (header.querySelector(".language-choice-code")?.textContent ?? "").trim(),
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
    await expect(page.locator(".menu-version-button")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of PHONE_WIDTHS_PX) {
      await page.setViewportSize({ width, height: 800 });
      const header = await measureHeader(page);
      expect(header, `${width} px`).toMatchObject({
        titleLines: 1,
        titleFontPx: width >= 390 ? 56 : 48,
        overflowPx: 0,
        controlsOnOneLine: true,
        titleBelowControls: true,
        selectCoversFace: true,
        globeShown: true,
        code: language.toUpperCase(),
      });
      expect(header.homageLines, `${width} px`).toBeLessThanOrEqual(2);
      expect(header.targetWidthPx, `${width} px`).toBeGreaterThanOrEqual(44);
      expect(header.targetHeightPx, `${width} px`).toBeGreaterThanOrEqual(44);
    }
  });
}

test("on a short screen held sideways the version starts where the title does", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await openMenu(page);
  await page.evaluate(() => document.fonts.ready);
  const inkLeft = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getClientRects()[0]?.left ?? Number.NaN;
    });
  expect(Math.abs((await inkLeft(".menu-version")) - (await inkLeft(".menu-header h1")))).toBeLessThanOrEqual(1);
});

for (const [width, height] of [
  [844, 390],
  [932, 430],
] as const) {
  test(`at ${width} px held sideways the language label ends where the line under the header does`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMenu(page);
    await page.evaluate(() => document.fonts.ready);
    const ruleRight = await page
      .locator(".rule")
      .first()
      .evaluate((rule) => rule.getBoundingClientRect().right);
    const labelRight = await page
      .locator(".language-choice-face")
      .evaluate((face) => Math.max(...[...face.children].map((part) => part.getBoundingClientRect().right)));
    expect(Math.abs(labelRight - ruleRight)).toBeLessThanOrEqual(1);
  });
}

test("the language picker changes the language at once, keeps the focus and is kept after a reload", async ({
  page,
}) => {
  await openMenu(page);
  const picker = languageOf(page, "pl");
  await expect(picker).toHaveValue("auto");
  const face = page.locator(".language-choice-face");
  const outline = () => face.evaluate((element) => getComputedStyle(element).outlineColor);
  const unfocused = await outline();
  // The key makes the browser count the focus as the keyboard's.
  await page.keyboard.press("Shift");
  await picker.focus();
  await expect.poll(outline).not.toBe(unfocused);

  await picker.selectOption("de");
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  await expect(languageOf(page, "de")).toBeFocused();
  await expect(languageOf(page, "de")).toHaveValue("de");
  // The globe is a picture only.
  await expect(page.locator(".language-choice-face")).toHaveAttribute("aria-hidden", "true");

  await reloadGame(page);
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(languageOf(page, "de")).toHaveValue("de");
});

test("a warning of the menu is not left in the language left behind", async ({ page }) => {
  // Storage refuses every write, so the game has no persistent save and says so.
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("Storage is blocked.", "QuotaExceededError");
    };
  });
  await openMenu(page);
  await expect(page.getByText(pl.menu.notPersistent)).toBeVisible();
  await languageOf(page, "pl").selectOption("de");
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(page.getByText(pl.menu.notPersistent)).toHaveCount(0);
  await expect(page.getByText(de.menu.notPersistent)).toBeVisible();
  // Back again, what was said before the change does not return.
  await languageOf(page, "de").selectOption("pl");
  await expect(button(page, pl.menu.settings)).toBeVisible();
  await expect(page.getByText(pl.menu.notPersistent)).toBeVisible();
});

test.describe("when the files of a language cannot be fetched", () => {
  // A first visit: no worker answers for the page yet, so the test can refuse a request of it.
  test.use({
    expectedProblems: /Failed to load resource|net::ERR_FAILED|dynamically imported module|Importing a module script/,
  });

  test("the picker leaves the language shown, and the menu says so", async ({ page }) => {
    await page.route(/\/assets\/fi-[^/]+\.js$/, (route) => route.abort());
    await page.goto("/");
    await languageOf(page, "pl").selectOption("fi");
    await expect(page.getByRole("status").filter({ hasText: pl.settings.languageFailed })).toBeVisible();
    await expect(button(page, pl.menu.settings)).toBeVisible();
    await expect(page.getByText(fi.menu.settings, { exact: true })).toHaveCount(0);
    // Another choice takes the note with it.
    await languageOf(page, "pl").selectOption("de");
    await expect(button(page, de.menu.settings)).toBeVisible();
    await expect(page.getByText(de.settings.languageFailed)).toHaveCount(0);
  });
});

test("the rows stand in two columns on a computer and share the height on a phone", async ({ page, traits }) => {
  // The tall phone is set before the page opens: a WebKit phone resized by height alone after the load keeps its
  // fixed frame at the old height, and sends the page no event of the change.
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  const phone = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll(".menu .menu-row"), (row) => row.getBoundingClientRect());
    const screen = document.querySelector(".screen-frame > .screen");
    return {
      heights: rows.map((row) => Math.round(row.height)),
      scrolls: screen instanceof HTMLElement && screen.scrollHeight > screen.clientHeight + 1,
    };
  });
  expect(new Set(phone.heights).size, "rows of one height").toBe(1);
  expect(Math.min(...phone.heights)).toBeGreaterThanOrEqual(48);
  expect(phone.scrolls, "all rows fit a tall phone").toBe(false);

  await page.setViewportSize({ width: 1280, height: 800 });
  const desktop = await page.evaluate(() =>
    Array.from(document.querySelectorAll(".menu .menu-row"), (row) => {
      const box = row.getBoundingClientRect();
      return { x: Math.round(box.x), y: Math.round(box.y) };
    }),
  );
  // Only a computer has the row that closes the game. The left column takes the odd row.
  const rows = 10 + Number(traits.desktop);
  const left = Math.ceil(rows / 2);
  expect(desktop).toHaveLength(rows);
  const leftColumn = desktop.slice(0, left).map(({ x }) => x);
  const rightColumn = desktop.slice(left).map(({ x }) => x);
  expect(new Set(leftColumn).size).toBe(1);
  expect(new Set(rightColumn).size).toBe(1);
  expect(rightColumn[0] ?? 0).toBeGreaterThan((leftColumn[0] ?? 0) + 200);
  expect(desktop[0]?.y).toBe(desktop[left]?.y);
});
