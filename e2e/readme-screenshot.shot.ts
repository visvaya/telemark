import type { Settings } from "../src/storage/save-data";
import { jumpCanvas, openJumpFromStart, SAVE_KEY } from "./support/app";
import { expect, test } from "./support/fixtures";
import { holdFor, nearTheEdge, startWithMouse, stopNearTheEdge, whenReached } from "./support/jump";
import { JUMP_TIMING } from "./support/jump-timing";

// The picture at the top of the README: a jump on the built-in hill, taken in flight, only with
// BROWSER_TESTS_SCREENSHOTS set (playwright.config.ts). Only the jump picture is taken: it is drawn in the game's
// own pixel font, so the picture does not depend on the fonts of the machine that takes it.

const SCREENSHOT_PATH = "docs/readme-screenshot.png";
/** A fixed look, without the hints over the picture and without sound. */
const LOOK = {
  scenery: "dusk",
  weather: "snow",
  hillHints: false,
  sound: false,
} as const satisfies Partial<Settings>;
/** How long after the takeoff the picture is taken: the jumper is well clear of the takeoff, high above the hill. */
const FLIGHT_FRAMES = 45;

test("the README picture: a jump in flight", async ({ page, context, traits }) => {
  await context.addInitScript(
    ({ key, settings }) => localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, records: {}, settings })),
    { key: SAVE_KEY, settings: LOOK },
  );
  await openJumpFromStart(page, traits);
  await stopNearTheEdge(page, "mouse");
  await startWithMouse(page);
  const takeoff = await nearTheEdge(page, "mouse");
  expect(takeoff, "the jump ended before the takeoff").not.toBeNull();
  await Promise.all([page.mouse.down({ button: "left" }), page.mouse.down({ button: "right" })]);
  await holdFor(page, JUMP_TIMING.PRESS_HOLD_FRAMES);
  await Promise.all([page.mouse.up({ button: "right" }), page.mouse.up({ button: "left" })]);
  expect(await whenReached(page, (takeoff ?? 0) + FLIGHT_FRAMES), "the jump ended in the air").not.toBeNull();
  await jumpCanvas(page).screenshot({ path: SCREENSHOT_PATH, animations: "allow" });
});
