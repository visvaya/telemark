import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { startStaticServer, type StaticServer } from "../scripts/lib/static-server.mjs";
import { LANGUAGE_IDS } from "../src/text/language";
import { SINGLE_FILE_DIR, SINGLE_FILE_NAME } from "./releases/paths";
import { builtInHill, button, jumpCanvas, TEXT } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { expect, test } from "./support/fixtures";
import { asBrowserBelowTheFloor } from "./support/old-browser";
import { OFFLINE_NOTE, UPDATE_CHECK } from "./support/pwa";

// The game packed into one page, for hosts that take a single file. It has to work with nothing else to
// fetch, also inside a frame, and must never register a service worker, even under a secure address.
test.skip(({ traits }) => !traits.desktop, "the single-file page is checked once per engine, on the desktop profiles");

const FRAME_PAGE = "frame.html";

// Started for the tests that run; a skipped test has none.
let server: StaticServer | undefined;

test.beforeEach(async () => {
  writeFileSync(
    join(SINGLE_FILE_DIR, FRAME_PAGE),
    `<!doctype html><html lang="pl"><title>Ramka</title><link rel="icon" href="data:,"><iframe title="Telemark" src="${SINGLE_FILE_NAME}" width="900" height="600"></iframe></html>`,
  );
  server = await startStaticServer({ root: SINGLE_FILE_DIR });
});

test.afterEach(async () => {
  await server?.close();
  server = undefined;
});

function running(): StaticServer {
  if (!server) throw new Error("The server of the test has not been started");
  return server;
}

const pageRequests = (): string[] => running().requests.map((request) => request.path);

test("the single-file page fetches nothing else, registers no worker and plays without a network", async ({ page }) => {
  await page.goto(`${running().origin}/${SINGLE_FILE_NAME}`);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  // The address counts as secure, as HTTPS does: that alone must not make the page register a worker.
  expect(await page.evaluate(() => globalThis.isSecureContext)).toBe(true);
  const registrations = await page.evaluate(async () =>
    "serviceWorker" in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
  );
  expect(registrations).toBe(0);
  for (const note of Object.values(OFFLINE_NOTE)) await expect(page.getByText(note)).toHaveCount(0);
  // Without a worker there is no release to look for: the check is not offered.
  await expect(button(page, UPDATE_CHECK.button)).toHaveCount(0);
  await expect(page.locator('link[rel="manifest"], link[rel="apple-touch-icon"]')).toHaveCount(0);

  running().setOffline(true);
  await button(page, TEXT.training).click();
  await builtInHill(page).click();
  await expect(jumpCanvas(page)).toBeVisible();
  expect(pageRequests()).toEqual([`/${SINGLE_FILE_NAME}`]);
});

test("the single-file page names its encoding, mode, language and viewport, so it reads right as a file", async ({
  page,
}) => {
  // Opened from disk there is no header to name the encoding; the Polish text must still read right.
  await page.goto(pathToFileURL(join(SINGLE_FILE_DIR, SINGLE_FILE_NAME)).href);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  expect(await page.evaluate(() => [document.characterSet, document.compatMode])).toEqual(["UTF-8", "CSS1Compat"]);
  // Language and viewport as in the regular build: a screen reader reads Polish, a phone does not zoom out.
  await expect(page.locator("html")).toHaveAttribute("lang", "pl");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /width=device-width/);
});

test("the single-file page tells a browser too old for the game to update, as the regular page does", async ({
  page,
}) => {
  await asBrowserBelowTheFloor(page);
  await page.goto(`${running().origin}/${SINGLE_FILE_NAME}`);
  await expect(page.getByRole("status").filter({ hasText: /za stara dla gry Telemark/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toHaveCount(0);
});

test.describe("the single-file page in a Japanese browser", () => {
  test.use({ locale: "ja-JP" });

  test("holds every language and changes between them with nothing to fetch", async ({ page }) => {
    await page.goto(`${running().origin}/${SINGLE_FILE_NAME}`);
    let shown = CATALOGS.ja;
    await button(page, shown.menu.settings).click();
    for (const id of LANGUAGE_IDS) {
      await page.getByRole("combobox", { name: shown.settings.language, exact: true }).selectOption(id);
      shown = CATALOGS[id];
      await expect(page.getByRole("heading", { level: 1, name: shown.settings.title, exact: true })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", id);
    }
    await page.getByRole("combobox", { name: shown.settings.language, exact: true }).selectOption("ja");
    await expect(page.getByRole("heading", { level: 1, name: CATALOGS.ja.settings.title })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(pageRequests()).toEqual([`/${SINGLE_FILE_NAME}`]);
  });
});

test("the single-file page works inside a frame", async ({ page }) => {
  await page.goto(`${running().origin}/${FRAME_PAGE}`);
  const frame = page.frameLocator("iframe");
  await expect(frame.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await frame.getByRole("button", { name: TEXT.training }).click();
  await frame.getByRole("button", { name: new RegExp(TEXT.builtInHill) }).click();
  await expect(frame.getByRole("img", { name: /^Skok na skoczni/ })).toBeVisible();
  expect(pageRequests()).toEqual([`/${FRAME_PAGE}`, `/${SINGLE_FILE_NAME}`]);
});
