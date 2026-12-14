import type { Page } from "@playwright/test";
import { TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";

// A browser too old for the game gets a note saying so instead of a blank or half-working page. The note
// comes from a classic script in index.html, outside the game, so it works even where the game's own scripts
// cannot run, and the host's policy has to allow that script. The old browser is simulated: the feature that
// sets the supported versions is taken away before any script of the page runs.
const NOTE = /Ta przeglądarka jest za stara dla gry Telemark/;

async function withoutCompressionStreams(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // A browser before Firefox 113 or Safari 16.4 has no CompressionStream, one of the features the page requires.
    Reflect.deleteProperty(globalThis, "CompressionStream");
  });
}

test("a current browser starts the game and never sees the note", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByText(NOTE)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.hasAttribute("data-unsupported-browser"))).toBe(false);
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
  expect(scripts).toHaveLength(1);
  expect(scripts[0]).not.toContain("-legacy");
});

// A browser that runs the game but lacks a built-in of ECMAScript 2025, such as Chrome before 136 or Safari
// before 18.4, simulated by taking one away.
test("a browser without a built-in of ECMAScript 2025 plays from the compatibility bundle", async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(RegExp, "escape");
  });
  const scripts = await scriptsLoadedToMenu(page);
  expect(scripts).toHaveLength(2);
  expect(scripts.every((path) => path.includes("-legacy"))).toBe(true);
  await expect(page.getByText(NOTE)).toBeHidden();
});

test("a browser without a required feature gets the note and the game does not start", async ({ page }) => {
  await withoutCompressionStreams(page);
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

test.describe("when the game's scripts cannot run at all", () => {
  test.use({ expectedProblems: /Failed to load resource|Loading (?:failed for the )?module|net::ERR_FAILED/ });

  // In a really old browser the game's module does not even parse; the note must not depend on it.
  test("the note still shows", async ({ page }) => {
    await withoutCompressionStreams(page);
    await page.route(/\/assets\/.+\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("status").filter({ hasText: NOTE })).toBeVisible();
  });
});
