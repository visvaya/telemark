import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { BrowserContext, Page } from "@playwright/test";
import { startStaticServer, type StaticServer } from "../scripts/lib/static-server.mjs";
import { LANGUAGE_IDS, type LanguageId } from "../src/text/language";
import { RELEASE_A, RELEASE_B, RELEASE_COMPAT } from "./releases/paths";
import {
  BUILT_IN_HILL_ID,
  builtInHill,
  button,
  leaveJumpForHills,
  openHillList,
  openJump,
  openJumpControls,
  storedSave,
  TEXT,
} from "./support/app";
import { CATALOGS, chooseLanguage } from "./support/catalogs";
import { expect, test } from "./support/fixtures";
import { playCleanJump } from "./support/jump";
import {
  cacheNames,
  checkForUpdate,
  expectOfflineReady,
  finishUpdateChecks,
  controlled,
  leaveMoreScreen,
  openMoreScreen,
  fileSeenBy,
  OFFLINE_NOTE,
  openFileUntil,
  openGame,
  PLANTED_DATA,
  plantPlayerData,
  playerData,
  relaunchUntil,
  requireServiceWorkers,
  scriptOf,
  scriptPathOf,
  sourceShaSeenBy,
  statusSeenBy,
  UPDATE_CHECK,
  workerStates,
} from "./support/pwa";

// Playing without a network, updates and rollbacks. Every test has a server of its own, so it can take the
// network away or put another release under the same address without touching the other tests. A browser
// context is one profile: closing a page and opening another in it is closing the game and launching it again.
//
// The service worker is the same code on every device profile of an engine, so the desktop profiles of the
// three engines cover it.
test.skip(({ traits }) => !traits.desktop, "the service worker is checked once per engine, on the desktop profiles");

/**
 * What the reinstall of a damaged release leaves of the player's data, besides the game's own: WebKit drops a
 * cache that is not the game's when the last registration of the origin is removed.
 */
const DROPPED_WITH_THE_REGISTRATION: Readonly<Record<string, { foreignCache: null } | undefined>> = {
  webkit: { foreignCache: null },
};

// Started for the tests that run; a skipped test has none.
let started: StaticServer | undefined;

test.beforeEach(async () => {
  started = await startStaticServer({ root: RELEASE_A.dir });
});

test.afterEach(async () => {
  await started?.close();
  started = undefined;
});

function testServer(): StaticServer {
  if (!started) throw new Error("The server of the test has not been started");
  return started;
}

/** Opens the game online, installs RELEASE_A, plants player data and leaves a second window open. */
async function openReleaseWithTwoWindows(
  page: Page,
  context: BrowserContext,
): Promise<{ server: StaticServer; first: Page; second: Page }> {
  const server = testServer();
  await openGame(page, server.origin);
  await requireServiceWorkers(page);
  await expectOfflineReady(page);
  await page.close();
  const first = await relaunchUntil(context, server.origin, RELEASE_A);
  await plantPlayerData(first);
  const second = await context.newPage();
  await openGame(second, server.origin);
  return { server, first, second };
}

/** Marks the page itself, so the marker is gone if anything reloads it. */
async function markUntouched(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.dataset["untouched"] = "yes";
  });
}

const GAME_CACHE = /^telemark-shell-[0-9a-f]{16}$/;
/**
 * What an engine logs when a request gets no answer because the test has taken the network away, at the server or
 * in the browser: the check for a new worker, the question to the server before it, or the page itself. WebKit
 * words a request refused by a browser without a network as an internal error, and WebKit on Windows words a
 * closed connection in the words of its network library. Only tests that do take the network away expect this.
 */
const NO_NETWORK =
  /Failed to load resource: (?:Connection terminated unexpectedly|The network connection was lost|WebKit encountered an internal error|Failed sending data to the peer|Server returned nothing \(no headers, no data\)|net::ERR_\w+)/;
/** Each engine words the refusal to register a worker whose script is not there in its own way. */
const NO_WORKER_SCRIPT = /bad HTTP response code \(404\)|Failed to load resource.*404|sw\.js/;
const either = (...patterns: RegExp[]): RegExp => new RegExp(patterns.map((pattern) => pattern.source).join("|"));
const gameCaches = (names: readonly string[]): string[] => names.filter((name) => GAME_CACHE.test(name));
/** The releases of the game the browser has stored; the one before goes a moment after a new page has started. */
const storedReleases = async (page: Page): Promise<string[]> => gameCaches(await cacheNames(page));
/** Room for a site that holds less than one file of the release. */
const NO_ROOM_BYTES = 10_000;
/** A file of the game that is not its start page. */
const LICENCE_PATH = "/licenses/silkscreen-ofl.txt";

const updateDialog = (page: Page) => page.getByRole("dialog", { name: UPDATE_CHECK.dialogTitle });

test.describe("when the device has no room", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "only Chromium lets a test set the room a site has");

  test("the game is played, and says it is not ready without a network and why", async ({ page }) => {
    const server = testServer();
    const devtools = await page.context().newCDPSession(page);
    // Less room than one file of the release: storing it fails, as it does on a full disk.
    await devtools.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: NO_ROOM_BYTES });
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await openMoreScreen(page);
    await expect(page.getByText(OFFLINE_NOTE.unavailable)).toBeVisible();
    await expect(page.getByText(OFFLINE_NOTE.installFailed)).toBeVisible();
    // Nothing of the release is left behind, and the menu still leads to a jump.
    expect(await storedReleases(page)).toEqual([]);
    await leaveMoreScreen(page);
    await expect(button(page, TEXT.training)).toBeEnabled();
  });

  test("once there is room again, trying again stores the game without a reload", async ({ page }) => {
    const server = testServer();
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: NO_ROOM_BYTES });
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await openMoreScreen(page);
    await expect(page.getByText(OFFLINE_NOTE.installFailed)).toBeVisible();
    // Without a quota the site gets the room it normally has. The failed install left no worker, so the
    // browser has dropped its registration: trying again has to register anew, not update the old one.
    await devtools.send("Storage.overrideQuotaForOrigin", { origin: server.origin });
    await button(page, OFFLINE_NOTE.retry).click();
    await expect(page.getByText(OFFLINE_NOTE.ready)).toBeVisible();
    // The button went with the failure; the focus is on the note that says the game is ready.
    await expect(page.getByText(OFFLINE_NOTE.ready, { exact: true })).toBeFocused();
    expect(await storedReleases(page)).toHaveLength(1);
  });
});

test.describe("without a network", () => {
  test.use({ expectedProblems: NO_NETWORK });

  test("after one visit the game starts and is played without a network", async ({ page, context, traits }) => {
    const server = testServer();
    // A whole jump in real time, perhaps repeated after a fall, on top of two launches of the game.
    test.slow();
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    // The page that was open during the first install is not taken over: it keeps the files it started with.
    expect(await controlled(page)).toBe(false);
    await page.close();

    server.setOffline(true);
    const launched = await context.newPage();
    // A query string, as a launch from the home screen may add: the browser's own cache has no such address.
    await openGame(launched, server.origin, "?source=homescreen");
    expect(await controlled(launched)).toBe(true);
    expect(await sourceShaSeenBy(launched)).toBe(RELEASE_A.sourceSha);
    await expectOfflineReady(launched);
    for (const path of ["/manifest.webmanifest", "/icons/icon-192.png", "/licenses/silkscreen-ofl.txt"]) {
      expect(await statusSeenBy(launched, path), path).toBe(200);
    }

    await openHillList(launched, traits);
    await openJump(launched, traits);
    const landed = await playCleanJump(launched, traits);
    await leaveJumpForHills(launched, traits);
    await expect(builtInHill(launched)).toContainText(`${landed.distance ?? ""} m`);
    expect(await storedSave(launched)).toMatchObject({
      records: { [BUILT_IN_HILL_ID]: { distanceM: expect.any(Number) } },
    });

    await launched.reload();
    await expect(launched.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
    await openHillList(launched, traits);
    await expect(builtInHill(launched)).toContainText(`${landed.distance ?? ""} m`);
  });

  test("a browser that plays from the compatibility bundle keeps it and starts without a network", async ({
    page,
    context,
  }) => {
    const server = testServer();
    server.setRoot(RELEASE_COMPAT.dir);
    await context.addInitScript(() => {
      Reflect.deleteProperty(RegExp, "escape");
    });
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await page.close();

    server.setOffline(true);
    const launched = await context.newPage();
    const scripts: string[] = [];
    launched.on("requestfinished", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.endsWith(".js") && path.startsWith("/assets/")) scripts.push(path);
    });
    await openGame(launched, server.origin);
    expect(await controlled(launched)).toBe(true);
    expect(scripts.filter((path) => path.startsWith("/assets/index-legacy-"))).toHaveLength(1);
    expect(scripts.filter((path) => !path.includes("-legacy"))).toEqual([]);
  });

  test("after one visit every language can be chosen without a network", async ({ page, context }) => {
    const server = testServer();
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await openMoreScreen(page);
    await expect(page.getByText(OFFLINE_NOTE.ready)).toBeVisible();
    await leaveMoreScreen(page);
    await page.close();

    server.setOffline(true);
    const launched = await context.newPage();
    await openGame(launched, server.origin);
    await button(launched, CATALOGS.pl.menu.settings).click();
    // None of the other languages was ever asked for: each comes from what the worker stored.
    let shown: LanguageId = "pl";
    for (const id of LANGUAGE_IDS) {
      await chooseLanguage(launched, shown, id);
      shown = id;
    }
  });

  test("a check for a new release without a network says it could not check", async ({ page, context }) => {
    const server = testServer();
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await page.close();
    const running = await relaunchUntil(context, server.origin, RELEASE_A);

    server.setOffline(true);
    await button(running, UPDATE_CHECK.button).click();
    await expect(running.getByText(UPDATE_CHECK.unreachable)).toBeVisible();
    // Pressed again once the network is back, the check answers.
    server.setOffline(false);
    await button(running, UPDATE_CHECK.button).click();
    await expect(running.getByText(UPDATE_CHECK.latest)).toBeVisible();
  });

  test("a check on a device without a network says it could not check", async ({ page, context }) => {
    const server = testServer();
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await page.close();
    const running = await relaunchUntil(context, server.origin, RELEASE_A);

    // The device loses its network while the server stays up: browsers answer the worker check differently
    // from a server that drops the connection.
    await context.setOffline(true);
    await button(running, UPDATE_CHECK.button).click();
    await expect(running.getByText(UPDATE_CHECK.unreachable)).toBeVisible();
    await context.setOffline(false);
    await button(running, UPDATE_CHECK.button).click();
    await expect(running.getByText(UPDATE_CHECK.latest)).toBeVisible();
  });

  test("a first visit without a network gets no game", async ({ page }) => {
    const server = testServer();
    server.setOffline(true);
    await expect(page.goto(`${server.origin}/`)).rejects.toThrow();
    // The browser asked and got no answer; nothing but the page itself was ever asked for.
    expect(server.requests.every((request) => request.path === "/")).toBe(true);
  });
});

test("a stored release that lost a file is installed again on demand, and the player's data stays", async ({
  page,
  context,
  browserName,
}) => {
  const server = testServer();
  await openGame(page, server.origin);
  await requireServiceWorkers(page);
  await expectOfflineReady(page);
  await page.close();
  const running = await relaunchUntil(context, server.origin, RELEASE_A);
  await plantPlayerData(running);
  // What the browser does to a cache when the device runs short of room: a file of the release is gone.
  const [release] = await storedReleases(running);
  await running.evaluate(
    async ({ name, path }) => {
      await (await caches.open(name)).delete(path);
    },
    { name: release ?? "", path: LICENCE_PATH },
  );
  await running.reload();
  await openMoreScreen(running);
  await expect(running.getByText(OFFLINE_NOTE.unavailable)).toBeVisible();
  await expect(running.getByText(OFFLINE_NOTE.incomplete)).toBeVisible();
  await expect(running.getByText(OFFLINE_NOTE.reinstallExplanation)).toBeVisible();

  await button(running, OFFLINE_NOTE.reinstall).click();
  // The page reloads by itself once the release is stored again.
  await expect(running.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await openMoreScreen(running);
  await expect(running.getByText(OFFLINE_NOTE.ready)).toBeVisible();
  await expect(button(running, OFFLINE_NOTE.reinstall)).toHaveCount(0);
  expect(await storedReleases(running)).toHaveLength(1);
  expect(await running.evaluate(async (path) => (await caches.match(path)) !== undefined, LICENCE_PATH)).toBe(true);
  // The save and the game files stay in every engine. A cache that is not the game's stays in Chromium and Firefox;
  // WebKit drops it when the last registration of the origin is removed, though the reinstall deletes only the
  // game's caches (seen in CI, both tries). The game keeps nothing else in the cache storage.
  expect(await playerData(running)).toEqual({ ...PLANTED_DATA, ...DROPPED_WITH_THE_REGISTRATION[browserName] });
});

test.describe("when the worker cannot be fetched", () => {
  test.use({ expectedProblems: either(NO_WORKER_SCRIPT, NO_NETWORK) });

  test("the game works online, says so, and the browser's own cache does not make it start offline", async ({
    page,
    context,
  }) => {
    const server = testServer();
    server.setFaults([{ path: "/sw.js", kind: "missing" }]);
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await openMoreScreen(page);
    await expect(page.getByText(OFFLINE_NOTE.unavailable)).toBeVisible();
    expect(await workerStates(page)).toEqual({ installing: false, waiting: false, active: false });
    await page.close();

    // Every file of the game has been fetched once and sits in the browser's cache; without the worker that
    // is not enough to start.
    server.setOffline(true);
    const launched = await context.newPage();
    await expect(launched.goto(`${server.origin}/`)).rejects.toThrow();
  });
});

test.describe("after every window of the release before is closed", () => {
  // A launch right after the last window closes may get the page of the release before without its script (a 404 in
  // the console); relaunchUntil closes it and launches again, as a player would (e2e/support/pwa.ts).
  test.use({ expectedProblems: /Failed to load resource.*404/ });
  // Each relaunch may wait 10 s for the menu, and a loaded machine needs several: more than the default 90 s.
  test.describe.configure({ timeout: 180_000 });

  test("a new release waits until every window is closed, then takes over and keeps the player's data", async ({
    page,
    context,
  }) => {
    const { server, first, second } = await openReleaseWithTwoWindows(page, context);
    await markUntouched(first);

    server.setRoot(RELEASE_B.dir);
    expect(await checkForUpdate(first)).toBe("installed");
    for (const window of [first, second]) {
      await expect(updateDialog(window)).toBeVisible();
      expect(await sourceShaSeenBy(window)).toBe(RELEASE_A.sourceSha);
    }
    expect(await first.evaluate(() => document.documentElement.dataset["untouched"])).toBe("yes");
    expect(await workerStates(first)).toEqual({ installing: false, waiting: true, active: true });
    expect(gameCaches(await cacheNames(first))).toHaveLength(2);

    // One window closed, the other still open in the background: the old release goes on, also for a new window.
    await first.close();
    const third = await context.newPage();
    await openGame(third, server.origin);
    expect(await sourceShaSeenBy(third)).toBe(RELEASE_A.sourceSha);
    await expect(updateDialog(third)).toBeVisible();
    expect(await workerStates(third)).toEqual({ installing: false, waiting: true, active: true });
    // The page that started just now belongs to the running release; the waiting one keeps what it has stored.
    expect(await storedReleases(third)).toHaveLength(2);

    await second.close();
    await third.close();
    const updated = await relaunchUntil(context, server.origin, RELEASE_B);
    await expectOfflineReady(updated);
    await expect(updated.getByText(OFFLINE_NOTE.updateWaiting)).toHaveCount(0);
    await expect.poll(() => storedReleases(updated)).toHaveLength(1);
    expect(await playerData(updated)).toEqual(PLANTED_DATA);
  });
});

test("a check with nothing new on the server says the game is up to date", async ({ page, context }) => {
  const server = testServer();
  await openGame(page, server.origin);
  await requireServiceWorkers(page);
  await expectOfflineReady(page);
  await page.close();
  const running = await relaunchUntil(context, server.origin, RELEASE_A);

  // The version stands in the header, with the sign of the check right after it.
  const versionButton = button(running, UPDATE_CHECK.button);
  const colourOf = () => versionButton.evaluate((element) => getComputedStyle(element).color);
  await running.mouse.move(0, 0);
  expect(await colourOf()).toBe("rgb(232, 232, 240)");
  await expect(versionButton).toBeVisible();
  await expect(versionButton.locator("svg")).toBeVisible();
  await versionButton.click();
  await expect(running.getByText(UPDATE_CHECK.latest)).toBeVisible();
  expect(await workerStates(running)).toEqual({ installing: false, waiting: false, active: true });
  // The answer asks for nothing, so it goes by itself after a few seconds.
  await expect(running.getByText(UPDATE_CHECK.latest)).toBeHidden({ timeout: 10_000 });
  // With the page's clock held, the answer stays until the time in which it goes by itself has passed.
  await running.clock.install();
  await versionButton.click();
  await expect(running.getByText(UPDATE_CHECK.latest)).toBeVisible();
  expect(await running.locator(".menu-version-current").getAttribute("aria-label")).toMatch(/^Sprawdź ponownie/);
  expect(await running.locator(".menu-version-current").evaluate((element) => getComputedStyle(element).color)).toBe(
    "rgb(230, 230, 62)",
  );
  await running.clock.fastForward(2500);
  await expect(running.getByText(UPDATE_CHECK.latest)).toBeHidden({ timeout: 1000 });
  await expect(running.locator(".menu-version-button")).toBeFocused();
});

test("a release found on demand installs at once in the window that asks, and other windows go on", async ({
  page,
  context,
  traits,
}) => {
  // Two launches, a check, an install with a reload and a visit to the jump screen.
  test.slow();
  const { server, first, second } = await openReleaseWithTwoWindows(page, context);
  await markUntouched(second);

  await finishUpdateChecks(first);
  server.setRoot(RELEASE_B.dir);
  await button(first, UPDATE_CHECK.button).click();
  await expect(first.getByText(UPDATE_CHECK.found)).toBeVisible();
  await expect(updateDialog(first)).toBeVisible();
  // The dialog says how the update is done, with the version that waits.
  await expect(updateDialog(first)).toContainText("Gra wczyta się od nowa.");
  await expect(updateDialog(first).locator(".update-dialog-version")).toHaveText(/^\d+\.\d+\.\d+$/);
  // Said once: the dialog says it now, the line beside the button no more.
  await expect(first.getByText(UPDATE_CHECK.found)).toHaveCount(0);
  expect(await workerStates(first)).toEqual({ installing: false, waiting: true, active: true });

  // The other window on the menu shows the dialog too; leaving it for later keeps the sign in its header.
  await expect(updateDialog(second)).toBeVisible();
  await button(second, UPDATE_CHECK.later).click();
  await expect(updateDialog(second)).toHaveCount(0);
  await expect(second.getByText(UPDATE_CHECK.waiting)).toBeVisible();
  // The menu of a jump says a release waits, but offers no install there: a reload would end the jump.
  await openHillList(second, traits);
  await openJump(second, traits);
  await openJumpControls(second, traits);
  await expect(second.getByText(OFFLINE_NOTE.updateWaiting)).toBeVisible();
  await expect(button(second, UPDATE_CHECK.install)).toHaveCount(0);

  // The page loads again once the new worker is active; nothing is asked of the page while it does.
  const reloaded = first.waitForEvent("load");
  await button(first, UPDATE_CHECK.update).click();
  await reloaded;
  expect(await scriptOf(first)).toBe(scriptPathOf(RELEASE_B));
  await expect(first.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  expect(await controlled(first)).toBe(true);
  expect(await sourceShaSeenBy(first)).toBe(RELEASE_B.sourceSha);
  await expectOfflineReady(first);
  await expect(updateDialog(first)).toHaveCount(0);
  await expect(first.getByText(OFFLINE_NOTE.updateWaiting)).toHaveCount(0);
  expect(await playerData(first)).toEqual(PLANTED_DATA);

  // The other window was not reloaded: it still runs the release it started with, now under the new worker,
  // and its jump screen still works. Instead of the waiting release it is told the game was updated elsewhere;
  // the menu of the jump offers no reload, the main menu does.
  expect(await second.evaluate(() => document.documentElement.dataset["untouched"])).toBe("yes");
  expect(await scriptOf(second)).toBe(scriptPathOf(RELEASE_A));
  await expect(second.getByText(OFFLINE_NOTE.updateWaiting)).toHaveCount(0);
  await expect(second.getByText(UPDATE_CHECK.elsewhere)).toBeVisible();
  await expect(button(second, UPDATE_CHECK.reload)).toHaveCount(0);
  await second.getByRole("button", { name: TEXT.toHills }).click();
  await expect(second.getByRole("heading", { name: TEXT.jumpHillListTitle })).toBeVisible();
  await openJump(second, traits);
  await openJumpControls(second, traits);
  await button(second, TEXT.toMainMenu).click();
  await expect(second.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(second.getByText(UPDATE_CHECK.elsewhere)).toBeVisible();
  const secondReloaded = second.waitForEvent("load");
  await button(second, UPDATE_CHECK.reload).click();
  await secondReloaded;
  expect(await scriptOf(second)).toBe(scriptPathOf(RELEASE_B));
  await expect(second.getByText(UPDATE_CHECK.elsewhere)).toHaveCount(0);
});

/** Opens the game on the menu with a newer release waiting and shows its dialog, returning the window. */
async function openWaitingDialog(page: Page, context: BrowserContext): Promise<Page> {
  const server = testServer();
  await openGame(page, server.origin);
  await requireServiceWorkers(page);
  await expectOfflineReady(page);
  await page.close();
  const running = await relaunchUntil(context, server.origin, RELEASE_A);
  await finishUpdateChecks(running);
  server.setRoot(RELEASE_B.dir);
  await button(running, UPDATE_CHECK.button).click();
  await expect(updateDialog(running)).toBeVisible();
  return running;
}

test("the dialog of a waiting release closes with the cross, Escape or later, and keeps the focus inside", async ({
  page,
  context,
}) => {
  const running = await openWaitingDialog(page, context);
  const dialog = updateDialog(running);
  // Keys of the dialog do not scroll the inert menu behind it.
  await running.setViewportSize({ width: 1280, height: 300 });
  const menuScroll = running.locator(".menu-screen");
  expect(await menuScroll.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await running.keyboard.press("End");
  expect(await menuScroll.evaluate((el) => el.scrollTop)).toBe(0);
  await running.setViewportSize({ width: 1280, height: 720 });
  // The focus went into the dialog and stays there, round and round with Tab.
  const inside = () => running.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null);
  expect(await inside(), "focus in the dialog").toBe(true);
  for (let press = 0; press < 8; press++) {
    await running.keyboard.press("Tab");
    expect(await inside(), `focus after ${press + 1} Tab`).toBe(true);
  }
  const waitingButton = running.getByRole("button", { name: /^Otwórz: / });
  // Escape closes it, returns the focus, and the header still shows that a release waits.
  await running.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(waitingButton).toBeFocused();
  await expect(running.getByText(UPDATE_CHECK.waiting)).toBeVisible();
  // The version line opens the dialog again; the cross closes it and the focus comes back.
  await waitingButton.click();
  await expect(dialog).toBeVisible();
  await button(running, UPDATE_CHECK.close).click();
  await expect(dialog).toHaveCount(0);
  await expect(waitingButton).toBeFocused();
  // "Later" closes it too, and the menu still shows that an update waits.
  await waitingButton.click();
  await expect(dialog).toBeVisible();
  await button(running, UPDATE_CHECK.later).click();
  await expect(dialog).toHaveCount(0);
  await expect(running.getByText(UPDATE_CHECK.waiting)).toBeVisible();
  await expect(waitingButton).toBeFocused();
});

test("the update dialog stays inside a short window", async ({ page, context }) => {
  const running = await openWaitingDialog(page, context);
  const dialog = updateDialog(running);
  await running.setViewportSize({ width: 800, height: 300 });
  await expect
    .poll(async () => {
      const box = await dialog.boundingBox();
      return box !== null && box.height <= 300 && box.y >= 0 && box.y + box.height <= 300;
    })
    .toBe(true);
});

test("the close button of the update dialog keeps its 48 px box with no padding or outset", async ({
  page,
  context,
}) => {
  const running = await openWaitingDialog(page, context);
  const close = button(running, UPDATE_CHECK.close);
  const box = await close.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      width: rect.width,
      height: rect.height,
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft],
      margin: [style.marginTop, style.marginRight, style.marginBottom, style.marginLeft],
    };
  });
  expect(box).toEqual({
    width: 48,
    height: 48,
    padding: ["0px", "0px", "0px", "0px"],
    margin: ["0px", "0px", "0px", "0px"],
  });
});

test("the update dialog does not open over a jump or a competition", async ({ page, context, traits }) => {
  const server = testServer();
  await openGame(page, server.origin);
  await requireServiceWorkers(page);
  await expectOfflineReady(page);
  await page.close();
  const running = await relaunchUntil(context, server.origin, RELEASE_A);
  await finishUpdateChecks(running);
  // A jump: the release waits in the background while the player jumps.
  await openHillList(running, traits);
  await openJump(running, traits);
  server.setRoot(RELEASE_B.dir);
  expect(await checkForUpdate(running)).toBe("installed");
  await running.waitForTimeout(2000);
  await expect(updateDialog(running)).toHaveCount(0);
  await openJumpControls(running, traits);
  await button(running, TEXT.toMainMenu).click();
  await expect(running.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(updateDialog(running)).toBeVisible();
  await button(running, UPDATE_CHECK.later).click();
  // A competition: the board between the jumps leaves the dialog closed too.
  await button(running, new RegExp(`^${TEXT.individual}`)).click();
  await expect(running.getByRole("heading", { name: TEXT.individual, exact: true })).toBeVisible();
  await button(running, TEXT.contestStart).click();
  await expect(running.locator(".contest-table")).toBeVisible();
  await running.waitForTimeout(2000);
  await expect(updateDialog(running)).toHaveCount(0);
});

test.describe("when the next release is damaged on the server", () => {
  // The test also takes the network away for a moment, to see the running release start without it.
  test.use({ expectedProblems: NO_NETWORK });

  test("a release that cannot be stored whole leaves the running one as it was", async ({ page, context }) => {
    const server = testServer();
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await page.close();
    const running = await relaunchUntil(context, server.origin, RELEASE_A);
    const cachesBefore = await cacheNames(running);

    server.setRoot(RELEASE_B.dir);
    for (const kind of ["missing", "corrupt"] as const) {
      server.setFaults([{ path: scriptPathOf(RELEASE_B), kind }]);
      expect(await checkForUpdate(running), `a ${kind} script`).toBe("redundant");
      // A failed worker turns redundant before its registration lets go of it, so the slot may empty a moment later.
      await expect.poll(() => workerStates(running)).toEqual({ installing: false, waiting: false, active: true });
      expect(await cacheNames(running), "no part of the failed release is kept").toEqual(cachesBefore);
      await expect(updateDialog(running)).toHaveCount(0);
      await expectOfflineReady(running);
    }

    // The running release still starts without a network.
    server.setOffline(true);
    await running.reload();
    await expect(running.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
    expect(await sourceShaSeenBy(running)).toBe(RELEASE_A.sourceSha);
    server.setOffline(false);

    // The next attempt, with the server whole, stores the release.
    server.setFaults([]);
    expect(await checkForUpdate(running)).toBe("installed");
    await expect(updateDialog(running)).toBeVisible();
  });
});

test("a release replaced on the server while it is being stored leaves no part of it", async ({ page, context }) => {
  const server = testServer();
  await openGame(page, server.origin);
  await requireServiceWorkers(page);
  await expectOfflineReady(page);
  await page.close();
  const running = await relaunchUntil(context, server.origin, RELEASE_A);
  const cachesBefore = await cacheNames(running);

  // The worker of release B arrives; then, at the request for B's script, the server is back on release A,
  // which has no such file.
  server.setRoot(RELEASE_B.dir);
  server.onRequest((request) => {
    if (request.path === scriptPathOf(RELEASE_B)) server.setRoot(RELEASE_A.dir);
  });
  expect(await checkForUpdate(running)).toBe("redundant");
  server.onRequest(null);
  expect(await cacheNames(running)).toEqual(cachesBefore);
  expect(await sourceShaSeenBy(running)).toBe(RELEASE_A.sourceSha);

  // The server settles on release B; the next check stores it.
  server.setRoot(RELEASE_B.dir);
  expect(await checkForUpdate(running)).toBe("installed");
});

test.describe("after the host goes back to the earlier release", () => {
  // A launch right after the newer release's last window closes may get its page without its script (a 404 in the
  // console); relaunchUntil closes it and launches again, as a player would (e2e/support/pwa.ts).
  test.use({ expectedProblems: /Failed to load resource.*404/ });
  test.describe.configure({ timeout: 180_000 });

  test("going back to the earlier release reaches a player who has the newer one, and keeps the data", async ({
    page,
    context,
    browser,
  }) => {
    const server = testServer();
    server.setRoot(RELEASE_B.dir);
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await page.close();
    const newer = await relaunchUntil(context, server.origin, RELEASE_B);
    await plantPlayerData(newer);

    // The host serves release A again. For the player's browser that is one more update.
    server.setRoot(RELEASE_A.dir);
    expect(await checkForUpdate(newer)).toBe("installed");
    await expect(updateDialog(newer)).toBeVisible();
    expect(await sourceShaSeenBy(newer)).toBe(RELEASE_B.sourceSha);
    await newer.close();

    const back = await relaunchUntil(context, server.origin, RELEASE_A);
    await expectOfflineReady(back);
    await expect.poll(() => storedReleases(back)).toHaveLength(1);
    expect(await playerData(back)).toEqual(PLANTED_DATA);

    // A player who comes for the first time gets release A too.
    const freshContext = await browser.newContext();
    try {
      const fresh = await freshContext.newPage();
      await openGame(fresh, server.origin);
      expect(await sourceShaSeenBy(fresh)).toBe(RELEASE_A.sourceSha);
    } finally {
      await freshContext.close();
    }
  });
});

test.describe("when a page of the release before is still open", () => {
  // The window that stands in for that page shows a text file. A browser asks for the icon of such a page at
  // /favicon.ico, which the game does not have, and one engine shows the text with a stylesheet of its own,
  // which the policy of the game refuses.
  test.use({ expectedProblems: /Failed to load resource.*404|Refused to apply a stylesheet/ });

  // What a browser can do right after an update: one more launch gets the page of the outgoing release, and the
  // worker of the new release takes over under it. The page then asks that worker for its script, which the
  // server no longer has. Here a window that is not the start page stands in for that page, so the moment does
  // not depend on timing.
  test("after a release has taken over, a page of the one before still gets its files", async ({ page, context }) => {
    const server = testServer();
    server.setRoot(RELEASE_B.dir);
    await openGame(page, server.origin);
    await requireServiceWorkers(page);
    await expectOfflineReady(page);
    await page.close();
    const before = await relaunchUntil(context, server.origin, RELEASE_B);

    server.setRoot(RELEASE_A.dir);
    expect(await checkForUpdate(before)).toBe("installed");
    await before.close();

    const script = scriptPathOf(RELEASE_B);
    const askedOfServer = (): number => server.requests.filter((request) => request.path === script).length;
    const aside = await openFileUntil(context, server.origin, LICENCE_PATH, RELEASE_A);
    const askedBefore = askedOfServer();
    const seen = await fileSeenBy(aside, script);
    expect(seen?.status).toBe(200);
    // Compared here, not by the assertion: a mismatch would print both scripts in full.
    const whole = seen?.body === readFileSync(join(RELEASE_B.dir, script), "utf8");
    expect(whole, "the body is the script of the release before").toBe(true);
    expect(askedOfServer(), "the server, which no longer has the file, is not asked").toBe(askedBefore);
    expect(await storedReleases(aside)).toHaveLength(2);

    // A page of the new release starts; the release before is not needed any more.
    const launched = await relaunchUntil(context, server.origin, RELEASE_A);
    await expect.poll(() => storedReleases(launched)).toHaveLength(1);
    await expectOfflineReady(launched);
  });
});

test.describe("when a script of the game cannot be fetched on a first visit", () => {
  // Each engine words the failure of a module script in its own way.
  test.use({ expectedProblems: /Failed to load resource|Loading (?:failed for the )?module|MIME type/ });

  // What a deployment can do to a visitor: the page comes from one release and, a moment later, its script
  // is asked of the next one, which does not have it.
  test("the page says so with a way to load it again, and does not reload itself", async ({ page }) => {
    const server = testServer();
    server.onRequest((request) => {
      if (request.path === scriptPathOf(RELEASE_A)) server.setRoot(RELEASE_B.dir);
    });
    await page.goto(`${server.origin}/`);
    const note = page.getByText(/Telemark: wczytywanie gry\./);
    await expect(note).toBeVisible();
    const again = page.getByRole("link", { name: "wczytaj stronę ponownie" });
    await expect(again).toBeVisible();
    // The note appears after a moment; by then a page that reloaded itself would have asked for itself again.
    expect(server.requests.filter((request) => request.path === "/")).toHaveLength(1);

    await again.click();
    await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
    await expect(note).toHaveCount(0);
    expect(await sourceShaSeenBy(page)).toBe(RELEASE_B.sourceSha);
  });
});
