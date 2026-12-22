import type { Page } from "@playwright/test";
import { button, loseFocus, openJumpControls, openJumpFromStart, press, TEXT } from "./support/app";
import { AUDIBLE_LEVEL, audioState, installAudioProbe, SILENT_LEVEL } from "./support/audio-probe";
import { expect, test } from "./support/fixtures";
import { scrollState } from "./support/geometry";
import { frameNow, playCleanJump } from "./support/jump";
import { expectTouchZonesPlaced } from "./support/touch-zones";

/** How long the page stays hidden in the middle of the inrun. */
const HIDDEN_MS = 1500;
/** Frames the game may step between the reads around the hidden time: far fewer than the 105 of that time. */
const FRAMES_AROUND_HIDING = 35;
/** How long the test leaves a jump that waits; had it kept running it would be some 70 frames further on. */
const AWAY_MS = 1000;

const level = (page: Page) => async (): Promise<number> => (await audioState(page)).level;
const hidden = (page: Page) => (): Promise<boolean> => page.evaluate(() => document.hidden);

test.describe("turning the phone in the middle of a jump", () => {
  test.skip(({ traits }) => !traits.touch || traits.project.startsWith("tablet"), "phones only");

  test("leaves a valid layout and a jump that can be finished", async ({ page, traits, viewport }) => {
    const upright = viewport ?? { width: 0, height: 0 };
    const turned = { width: upright.height, height: upright.width };
    let turns = 0;
    await openJumpFromStart(page, traits);

    // The turn comes during the inrun; the zones are then found again where the new layout puts them, and a
    // clean landing shows that they still reach the game.
    await playCleanJump(page, traits, {
      afterStart: async () => {
        turns++;
        const screen = turns % 2 === 1 ? turned : upright;
        await page.setViewportSize(screen);
        await expectTouchZonesPlaced(page, screen);
        expect(await scrollState(page)).toEqual({ overflowXPx: 0, overflowYPx: 0, scrolledXPx: 0, scrolledYPx: 0 });
      },
    });
    expect(turns).toBe(1);
  });
});

test.describe("hiding the page in the middle of a jump", () => {
  // Playwright cannot hide a page in Firefox or WebKit. In Chromium the window is minimised through the DevTools
  // protocol, and the test goes on only if that really hides the page. In every Chromium the test runner has
  // started so far (headless and with a window; a background tab and switching focus emulation off were tried
  // too) the page stays visible, so the test skips itself and the steps after the skip have never run. Hiding
  // the page is checked by hand on a device (docs/testing.md).
  test.skip(({ browserName }) => browserName !== "chromium", "only Chromium lets a test hide the page");

  test("pauses and silences the game, and showing it again resumes without a jump in time", async ({
    page,
    traits,
  }) => {
    const devtools = await page.context().newCDPSession(page);
    const { windowId } = await devtools.send("Browser.getWindowForTarget");
    const setWindow = (windowState: "minimized" | "normal") =>
      devtools.send("Browser.setWindowBounds", { windowId, bounds: { windowState } });

    await installAudioProbe(page);
    await openJumpFromStart(page, traits);

    // The simulation stands still while the page is hidden and goes on from where it was: had it kept running,
    // or skipped ahead on return, it would be many frames further on.
    await playCleanJump(page, traits, {
      afterStart: async () => {
        await expect.poll(level(page), "the inrun is heard").toBeGreaterThan(AUDIBLE_LEVEL);
        await setWindow("minimized");
        const wentHidden = await expect
          .poll(hidden(page), { timeout: 2000 })
          .toBe(true)
          .then(
            () => true,
            () => false,
          );
        test.skip(!wentHidden, "this browser has no window to minimise: the page stays visible");
        const frameBefore = await frameNow(page);
        // oxlint-disable-next-line playwright/no-wait-for-timeout -- the time the page stays hidden is what is measured
        await page.waitForTimeout(HIDDEN_MS);
        expect((await audioState(page)).level, "silent while hidden").toBeLessThan(SILENT_LEVEL);
        await setWindow("normal");
        await expect.poll(hidden(page)).toBe(false);
        expect((await frameNow(page)) - frameBefore, "frames that went by while hidden").toBeLessThan(
          FRAMES_AROUND_HIDING,
        );
        await press(button(page, TEXT.held), traits);
      },
    });
    await setWindow("normal");
  });
});

test.describe("something taking the page's focus in the middle of a jump", () => {
  test("makes the jump wait, and a click goes on from there without pressing anything", async ({ page, traits }) => {
    await openJumpFromStart(page, traits);
    const veil = button(page, TEXT.held);
    await playCleanJump(page, traits, {
      afterStart: async () => {
        await loseFocus(page);
        await expect(veil).toBeFocused();
        const frameBefore = await frameNow(page);
        // oxlint-disable-next-line playwright/no-wait-for-timeout -- the time the jump is left to wait
        await page.waitForTimeout(AWAY_MS);
        expect((await frameNow(page)) - frameBefore, "frames that went by while waiting").toBeLessThan(
          FRAMES_AROUND_HIDING,
        );
        await press(veil, traits);
        await expect(veil).toHaveCount(0);
      },
    });
    // The result is final, so there is nothing left to wait with.
    await loseFocus(page);
    await expect(veil).toHaveCount(0);
    // A replay needs no hands, so it goes on too.
    await openJumpControls(page, traits);
    const jumpEndFrame = await frameNow(page);
    await press(button(page, TEXT.watchReplay), traits);
    await expect(page.locator(".game.replaying")).toBeVisible();
    // The probe holds the jump's last frame until the replay steps for the first time.
    await expect.poll(() => frameNow(page), "the replay has started").toBeLessThan(jumpEndFrame);
    await loseFocus(page);
    const frameInReplay = await frameNow(page);
    await expect.poll(() => frameNow(page), "the replay goes on").toBeGreaterThan(frameInReplay + FRAMES_AROUND_HIDING);
    await expect(veil).toHaveCount(0);
  });

  test("by taking the captured mouse opens the menu, and the way back to the jump takes the mouse again", async ({
    page,
    traits,
  }) => {
    test.skip(!traits.desktop, "the capture of the mouse belongs to the desktop");
    await openJumpFromStart(page, traits);
    const captured = () => page.evaluate(() => document.pointerLockElement !== null);
    await playCleanJump(page, traits, {
      afterStart: async () => {
        test.skip(!(await captured()), "this engine refused to capture the mouse");
        await page.evaluate(() => document.exitPointerLock());
        await button(page, TEXT.resume).click();
        await expect(button(page, TEXT.held)).toHaveCount(0);
        await expect.poll(captured).toBe(true);
      },
    });
  });

  test("by Escape as a key while the mouse is captured is the same as taking the mouse", async ({ page, traits }) => {
    test.skip(!traits.desktop, "the capture of the mouse belongs to the desktop");
    await openJumpFromStart(page, traits);
    const captured = () => page.evaluate(() => document.pointerLockElement !== null);
    await playCleanJump(page, traits, {
      afterStart: async () => {
        test.skip(!(await captured()), "this engine refused to capture the mouse");
        await page.keyboard.press("Escape");
        await expect(button(page, TEXT.resume)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(button(page, TEXT.held)).toBeFocused();
        await button(page, TEXT.held).click();
        await expect.poll(captured).toBe(true);
      },
    });
  });

  test("closing that menu with Escape leaves the jump waiting for a click", async ({ page, traits }) => {
    test.skip(!traits.desktop, "the Escape key belongs to the desktop");
    await openJumpFromStart(page, traits);
    await playCleanJump(page, traits, {
      afterStart: async () => {
        await loseFocus(page);
        await page.keyboard.press("Escape");
        await expect(button(page, TEXT.resume)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(button(page, TEXT.held)).toBeFocused();
        await button(page, TEXT.held).click();
      },
    });
  });
});
