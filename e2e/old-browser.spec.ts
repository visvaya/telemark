import type { Page } from "@playwright/test";
import { TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";
import { asBrowserBelowTheFloor } from "./support/old-browser";

// A browser too old for the game gets a note saying so instead of a blank or half-working page. The note
// comes from a classic script in index.html, outside the game, so it works even where the game's own scripts
// cannot run, and the host's policy has to allow that script. The old browser is simulated: the feature that
// sets the supported versions is taken away before any script of the page runs (support/old-browser.ts).
// The page holds the note in every language of the game and the script shows the browser's one.
const NOTE = /Ta przeglądarka jest za stara dla gry Telemark/;

test("a current browser starts the game and never sees the note", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByText(NOTE)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.dataset["unsupportedBrowser"] !== undefined)).toBe(false);
});

/** Paths of the game's scripts the page asks for while it opens and shows the main menu. */
async function scriptsLoadedToMenu(page: Page): Promise<string[]> {
  const scripts: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/assets/") && path.endsWith(".js")) scripts.push(path);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  return scripts;
}

test("a current browser loads only the modern bundle", async ({ page }) => {
  const scripts = await scriptsLoadedToMenu(page);
  // The game and the chunks of the one language it shows.
  expect(scripts.filter((path) => path.startsWith("/assets/index-"))).toHaveLength(1);
  expect(scripts.filter((path) => path.startsWith("/assets/pl-"))).toHaveLength(1);
  expect(scripts.filter((path) => path.includes("-legacy"))).toEqual([]);
});

// A browser that runs the game but lacks a built-in of ECMAScript 2025, such as Chrome before 136 or Safari
// before 18.4, simulated by taking one away.
test("a browser without a built-in of ECMAScript 2025 plays from the compatibility bundle", async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(RegExp, "escape");
  });
  const scripts = await scriptsLoadedToMenu(page);
  expect(scripts.filter((path) => path.startsWith("/assets/index-legacy-"))).toHaveLength(1);
  expect(scripts.filter((path) => path.startsWith("/assets/polyfills-legacy-"))).toHaveLength(1);
  expect(scripts.filter((path) => !path.includes("-legacy"))).toEqual([]);
  await expect(page.getByText(NOTE)).toBeHidden();
});

test("a browser without a required feature gets the note and the game does not start", async ({ page }) => {
  await asBrowserBelowTheFloor(page);
  await page.goto("/");
  const note = page.getByRole("status").filter({ hasText: NOTE });
  await expect(note).toBeVisible();
  await expect(note).toContainText("zaktualizuj");
  // Long enough for a game that started anyway to show its menu.
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that nothing shows up within this time
  await page.waitForTimeout(2_000);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toHaveCount(0);
  await expect(page.getByText(/Telemark: wczytywanie gry\./)).toHaveCount(0);
});

// The note of one language only: every other one stays hidden.
for (const [locale, shown, note] of [
  ["de-DE", "de", /Dieser Browser ist zu alt für Telemark/],
  ["nn-NO", "nb", /Denne nettleseren er for gammel for Telemark/],
  ["ru-RU", "en", /This browser is too old for Telemark/],
] as const) {
  test.describe(`an old browser set to ${locale}`, () => {
    test.use({ locale });

    test(`gets the note in ${shown}`, async ({ page }) => {
      await asBrowserBelowTheFloor(page);
      await page.goto("/");
      await expect(page.getByRole("status").getByText(note)).toBeVisible();
      await expect(page.locator("#browser-note > span:not([hidden])")).toHaveAttribute("lang", shown);
    });
  });
}

test.describe("when the game's scripts cannot run at all", () => {
  test.use({ expectedProblems: /Failed to load resource|Loading (?:failed for the )?module|net::ERR_FAILED/ });

  // In a really old browser the game's module does not even parse; the note must not depend on it.
  test("the note still shows", async ({ page }) => {
    await asBrowserBelowTheFloor(page);
    await page.route(/\/assets\/.+\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("status").filter({ hasText: NOTE })).toBeVisible();
  });

  test.describe("in a Japanese browser", () => {
    test.use({ locale: "ja-JP" });

    test("the note of a game that does not start is Japanese and offers to load the page again", async ({ page }) => {
      await page.route(/\/assets\/.+\.js$/, (route) => route.abort());
      await page.goto("/");
      await expect(page.locator('#root .boot-note > span[lang="ja"]')).toBeVisible();
      await expect(page.locator("#root .boot-note > span:not([hidden])")).toHaveCount(1);
      await expect(page.getByRole("link", { name: "ページを再読み込みしてください" })).toBeVisible();
    });
  });
});
