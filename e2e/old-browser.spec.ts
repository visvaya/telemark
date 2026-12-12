import type { Page } from "@playwright/test";
import { TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";

// A browser too old for the game gets a note saying so instead of a blank or half-working page. The note
// comes from a classic script in index.html, outside the game, so it works even where the game's own scripts
// cannot run, and the host's policy has to allow that script. The old browser is simulated: the feature that
// sets the supported versions is taken away before any script of the page runs.
const NOTE = /Ta przeglądarka jest za stara dla gry Telemark/;

async function withoutSortedCopies(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // A browser before Firefox 115, Chrome 110 or Safari 16 has no Array.prototype.toSorted.
    Reflect.deleteProperty(Array.prototype, "toSorted");
  });
}

test("a current browser starts the game and never sees the note", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByText(NOTE)).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.hasAttribute("data-unsupported-browser"))).toBe(false);
});

test("a browser without a required feature gets the note and the game does not start", async ({ page }) => {
  await withoutSortedCopies(page);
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
    await withoutSortedCopies(page);
    await page.route(/\/assets\/.+\.js$/, (route) => route.abort());
    await page.goto("/");
    await expect(page.getByRole("status").filter({ hasText: NOTE })).toBeVisible();
  });
});
