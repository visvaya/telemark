import type { Page } from "@playwright/test";
import { button, openJumpFromStart, TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";
import {
  centerOf,
  holdFor,
  inFlight,
  nearTheEdge,
  startWithTouch,
  stopNearTheEdge,
  touchTakeoff,
  type Point,
} from "./support/jump";

/** How far the finger moves, in CSS pixels, and in how many moves. */
const DRAG_PX = 60;
const DRAG_MOVES = 6;
/**
 * The least change of the lean a drag must make. At the default sensitivity a pixel is a unit of the lean, which
 * turns the body by 1.5/70 rad, so the drag turns it by about 1.3 rad; the body turns by itself far less meanwhile.
 */
const MIN_TURN_RAD = 0.3;
/** Frames the body gets to follow a drag; a few, so that both drags fit in the flight. */
const TURN_FRAMES = 4;

const bodyAngle = (page: Page): Promise<number> =>
  page.evaluate(() => globalThis.telemarkJumpProbe?.bodyAngleRad ?? Number.NaN);

// Playwright's touchscreen only taps; a finger held down and moved is sent through the DevTools protocol, which
// only Chromium has.
test.skip(
  ({ browserName, traits }) => browserName !== "chromium" || !traits.touch,
  "a dragged finger needs a touch screen in Chromium",
);

test("a finger dragged on the left zone leans the jumper in flight, down one way and up the other", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await stopNearTheEdge(page, "touch");
  await startWithTouch(page, await centerOf(button(page, TEXT.leftPad)));
  expect(await nearTheEdge(page, "touch"), "the jumper reaches the edge").not.toBeNull();
  const left = await centerOf(button(page, TEXT.leftPad));
  const right = await centerOf(button(page, TEXT.rightPad));
  await touchTakeoff(page, left, right);
  expect(await inFlight(page), "the jumper flies").not.toBeNull();

  const devtools = await page.context().newCDPSession(page);
  const drag = async (from: Point, byPx: number) => {
    await devtools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    for (let move = 1; move <= DRAG_MOVES; move++) {
      const point = { x: from.x, y: from.y + (byPx * move) / DRAG_MOVES };
      await devtools.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
    }
    await devtools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };

  // The jump stands still while the finger moves; the body turns in the frames that follow.
  const before = await bodyAngle(page);
  await drag(left, DRAG_PX);
  await holdFor(page, TURN_FRAMES);
  const leaned = await bodyAngle(page);
  expect(leaned, "a drag down leans one way").toBeLessThan(before - MIN_TURN_RAD);
  await drag(left, -DRAG_PX);
  await holdFor(page, TURN_FRAMES);
  expect(await bodyAngle(page), "a drag up leans the other way").toBeGreaterThan(leaned + MIN_TURN_RAD);
});
