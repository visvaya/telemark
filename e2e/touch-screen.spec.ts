import type { Locator, Page } from "@playwright/test";
import { announcement, button, jumpCanvas, openJumpFromStart, storedSave, TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";
import { boxOf, receivesPointer } from "./support/geometry";
import {
  centerOf,
  countClicks,
  finishedOutcome,
  frameNow,
  holdFor,
  inFlight,
  nearTheEdge,
  startWithTouch,
  stopNearTheEdge,
  touchTakeoff,
  whenReached,
  type Point,
} from "./support/jump";
import { letGo } from "./support/frame-gate";
import { STARTED } from "./support/jump-texts";
import { JUMP_TIMING } from "./support/jump-timing";

const ZONES = "Dotyk: dwa pola";
const WHOLE_SCREEN = "Dotyk: cały ekran";
const LEFT_HALF = /^Lewa połowa ekranu/;
const RIGHT_HALF = /^Prawa połowa ekranu/;
/** How far the finger moves, in CSS pixels, and the frames the body gets to follow it. */
const DRAG_PX = 60;
const TURN_FRAMES = 4;
/** More than the body turns by itself in those frames, far less than the drag turns it (about 1.3 rad). */
const MIN_TURN_RAD = 0.3;
/** Frames after which the gate of a new jump has long opened. */
const GATE_OPEN_FRAMES = 200;

test.skip(({ traits }) => !traits.touch, "the touch settings show only on touch screens");

/**
 * A finger that stays down: the touch screen of a test only taps, so a resting finger is sent as the pointer
 * events a browser would send for it. As a real one, it cannot come down while it is down.
 */
function finger(target: Locator, pointerId: number) {
  let isDown = false;
  const send = (type: string, at: Point) =>
    target.dispatchEvent(type, { pointerId, pointerType: "touch", clientX: at.x, clientY: at.y });
  const lift = (type: string) => (at: Point) => {
    isDown = false;
    return send(type, at);
  };
  return {
    down: (at: Point) => {
      if (isDown) throw new Error(`Finger ${pointerId} is down already`);
      isDown = true;
      return send("pointerdown", at);
    },
    move: (at: Point) => send("pointermove", at),
    up: lift("pointerup"),
    lose: lift("lostpointercapture"),
  };
}

const bodyAngle = (page: Page): Promise<number> =>
  page.evaluate(() => globalThis.telemarkJumpProbe?.bodyAngleRad ?? Number.NaN);

const flying = (page: Page): Promise<boolean> => page.evaluate(() => globalThis.telemarkJumpProbe?.inFlight === true);

const tap = (page: Page, at: Point): Promise<void> => page.touchscreen.tap(at.x, at.y);

/**
 * A second thumb taps beside a finger that rests. Not a real tap: that one tells the game that no other touch is on
 * the screen.
 */
async function tapBeside(page: Page, half: RegExp, at: Point): Promise<void> {
  const second = finger(button(page, half), 90);
  await second.down(at);
  await second.up(at);
}

/** Chooses the whole screen in the menu of the jump screen and goes back to the jump. */
async function steerOnTheWholeScreen(page: Page): Promise<void> {
  await button(page, TEXT.pause).tap();
  await button(page, ZONES).tap();
  await expect(button(page, WHOLE_SCREEN)).toBeVisible();
  await button(page, TEXT.resume).tap();
  await expect(button(page, TEXT.resume)).toBeHidden();
}

/** From a fresh page to a jump steered on the whole screen, taken off with both thumbs; the halves' middles. */
async function takeOff(page: Page, traits: Parameters<typeof openJumpFromStart>[1]) {
  await openJumpFromStart(page, traits);
  await steerOnTheWholeScreen(page);
  const left = await centerOf(button(page, LEFT_HALF));
  const right = await centerOf(button(page, RIGHT_HALF));
  // The first thumb is the left button on either half: a tap on the right one starts the jump.
  await startWithTouch(page, right);
  const edgeFrame = await nearTheEdge(page);
  expect(edgeFrame, "the jumper reaches the edge").not.toBeNull();
  const resting = finger(button(page, LEFT_HALF), 11);
  await resting.down(left);
  await tapBeside(page, RIGHT_HALF, right);
  await resting.up(left);
  const takeoffFrame = await frameNow(page);
  expect(await inFlight(page), "the jumper flies").not.toBeNull();
  const landingFrame = Math.max(
    (edgeFrame ?? 0) + JUMP_TIMING.LANDING_AFTER_TAKEOFF_FRAMES,
    takeoffFrame + JUMP_TIMING.FRAMES_AFTER_RELEASE,
  );
  return { left, right, landingFrame };
}

test("the setting turns the zones into the two halves of the screen and is kept", async ({
  page,
  traits,
  viewport,
}) => {
  await openJumpFromStart(page, traits);
  await expect(button(page, TEXT.leftPad)).toBeVisible();
  await steerOnTheWholeScreen(page);
  await expect(button(page, TEXT.leftPad)).toHaveCount(0);
  await expect(jumpCanvas(page)).toHaveAccessibleName(/przesuwanie kciuka/);

  const screen = viewport ?? { width: 0, height: 0 };
  const left = await boxOf(button(page, LEFT_HALF));
  const right = await boxOf(button(page, RIGHT_HALF));
  expect(left.x).toBeCloseTo(0, 0);
  expect(left.width).toBeCloseTo(screen.width / 2, 0);
  expect(left.height).toBeCloseTo(screen.height, 0);
  expect(right.x).toBeCloseTo(screen.width / 2, 0);
  expect(right.width).toBeCloseTo(screen.width / 2, 0);
  expect(right.height).toBeCloseTo(screen.height, 0);
  // The pause button lies above the halves.
  expect(await receivesPointer(button(page, TEXT.pause))).toBe(true);

  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { touchArea: "screen" } });
  await openJumpFromStart(page, traits);
  await expect(button(page, RIGHT_HALF)).toBeVisible();
  await expect(button(page, TEXT.leftPad)).toHaveCount(0);
});

test("a whole jump is made with touches on the picture, and the pause button does not steer", async ({
  page,
  traits,
}) => {
  const { left, right, landingFrame } = await takeOff(page, traits);

  // One thumb leans, whichever half it is on: down one way, up the other.
  const thumb = finger(button(page, RIGHT_HALF), 12);
  await thumb.down(right);
  const before = await bodyAngle(page);
  await thumb.move({ x: right.x, y: right.y + DRAG_PX });
  await holdFor(page, TURN_FRAMES);
  const leaned = await bodyAngle(page);
  expect(leaned, "a drag down leans one way").toBeLessThan(before - MIN_TURN_RAD);
  await thumb.move(right);
  await holdFor(page, TURN_FRAMES);
  expect(await bodyAngle(page), "a drag up leans the other way").toBeGreaterThan(leaned + MIN_TURN_RAD);

  // With a thumb down, a second touch of the picture would land; the pause button is not one.
  await button(page, TEXT.pause).tap();
  await expect(button(page, TEXT.resume)).toBeVisible();
  await button(page, TEXT.resume).tap();
  await expect(button(page, TEXT.resume)).toBeHidden();
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "the jumper still flies").toBe(true);

  // The thumb held through the pause is still the first one: the second prepares the landing and, tapping again,
  // puts a telemark down.
  await whenReached(page, landingFrame);
  await tapBeside(page, LEFT_HALF, left);
  await holdFor(page, JUMP_TIMING.PRESS_HOLD_FRAMES);
  expect(await flying(page), "the second thumb lands").toBe(false);
  await tapBeside(page, LEFT_HALF, left);
  await letGo(page);
  expect((await finishedOutcome(page)).kind).toBe("landed");

  // Beside the thumb still down, a tap goes on to the next jump, which waits for another one to start.
  await tapBeside(page, LEFT_HALF, left);
  await expect(announcement(page)).toHaveText("");
  await holdFor(page, GATE_OPEN_FRAMES);
  await expect(announcement(page)).toHaveText("");
  await letGo(page);
  await tapBeside(page, LEFT_HALF, left);
  await expect(announcement(page)).toHaveText(STARTED);
});

test("a zone that becomes an action under a finger lets go, and the next jump lets go too", async ({
  page,
  traits,
}) => {
  test.skip(traits.landscape, "the upright phone shows the actions in the touch zones");
  await openJumpFromStart(page, traits);
  const left = await centerOf(button(page, TEXT.leftPad));
  const right = await centerOf(button(page, TEXT.rightPad));
  await stopNearTheEdge(page);
  await startWithTouch(page, left);
  const edgeFrame = await nearTheEdge(page);
  expect(edgeFrame, "the jumper reaches the edge").not.toBeNull();
  await touchTakeoff(page, left, right);
  const takeoffFrame = await frameNow(page);
  expect(await inFlight(page), "the jumper flies").not.toBeNull();
  const landingFrame = Math.max(
    (edgeFrame ?? 0) + JUMP_TIMING.LANDING_AFTER_TAKEOFF_FRAMES,
    takeoffFrame + JUMP_TIMING.FRAMES_AFTER_RELEASE,
  );
  await whenReached(page, landingFrame);
  await tap(page, right);
  await holdFor(page, JUMP_TIMING.PRESS_HOLD_FRAMES);
  await tap(page, left);
  // A finger rests on the zone through the landing, before the action takes its place there.
  const pad = page.locator(".touch-pad-left");
  const resting = finger(pad, 77);
  await resting.down(left);
  await letGo(page);
  await expect(pad).toHaveClass(/touch-pad-action/, { timeout: 40_000 });
  await resting.up(left);
  await expect(announcement(page)).toHaveText(/jeszcze raz\.$/, { timeout: 40_000 });
  // The action starts the next jump; a press and lift there leaves the button released.
  await tap(page, left);
  await expect(pad).not.toHaveClass(/touch-pad-action/);
  const next = finger(pad, 78);
  await next.down(left);
  await next.up(left);
  await whenReached(page, 120);
  await expect(announcement(page)).toHaveText("");
});

test("a tap on a zone makes no click, which could press a button of the screen that comes next", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  const clicks = await countClicks(page);
  await tap(page, await centerOf(button(page, TEXT.rightPad)));
  await tap(page, await centerOf(button(page, TEXT.leftPad)));
  // The button does make one, so by then a click of the zones would have come.
  await button(page, TEXT.pause).tap();
  await expect(button(page, TEXT.resume)).toBeVisible();
  expect(await clicks()).toBe(1);
});

test("two thumbs on one half are two buttons, and one the browser lets go of is no longer counted", async ({
  page,
  traits,
}) => {
  const { left, right } = await takeOff(page, traits);

  // A lost pointer leaves no thumb behind: the next touch is the first thumb again, which only leans.
  const lost = finger(button(page, LEFT_HALF), 13);
  await lost.down(left);
  await lost.lose(left);
  await tapBeside(page, RIGHT_HALF, right);
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "one thumb does not land").toBe(true);

  const first = finger(button(page, LEFT_HALF), 14);
  const second = finger(button(page, LEFT_HALF), 15);
  await first.down(left);
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "the jumper still flies").toBe(true);
  await second.down(left);
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "the second thumb lands, on the same half").toBe(false);
  await letGo(page);
  await expect(announcement(page)).toHaveText(/^(Lądowanie|Upadek): /, { timeout: 40_000 });
});

test("a finger lost with no event is forgotten by a touch that is alone, not by a mouse or a pen", async ({
  page,
  traits,
}) => {
  const { left, right } = await takeOff(page, traits);
  // A finger whose end never reaches the page.
  await finger(button(page, LEFT_HALF), 19).down(left);
  await tap(page, right);
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "one thumb does not land").toBe(true);

  // A mouse is primary beside any number of fingers: the thumb down is still counted.
  await finger(button(page, LEFT_HALF), 21).down(left);
  await button(page, RIGHT_HALF).dispatchEvent("pointerdown", {
    pointerId: 1,
    pointerType: "mouse",
    isPrimary: true,
    clientX: right.x,
    clientY: right.y,
  });
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "the second button lands").toBe(false);
});

test("a real finger held through the menu keeps its capture and is still the first one", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "a finger held down is sent through the DevTools protocol of Chromium");
  const { left, right } = await takeOff(page, traits);
  await page.evaluate(() => {
    document.addEventListener("lostpointercapture", () => (document.body.dataset["lost"] = "yes"), true);
  });
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [right] });
  // The menu, over which the halves are inert, opens by a key, so the finger stays the only one down.
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.resume)).toBeVisible();
  await button(page, TEXT.resume).dispatchEvent("click");
  await expect(button(page, TEXT.resume)).toBeHidden();
  await holdFor(page, TURN_FRAMES);
  await expect(page.locator("body")).not.toHaveAttribute("data-lost");

  await finger(button(page, LEFT_HALF), 17).down(left);
  await holdFor(page, TURN_FRAMES);
  expect(await flying(page), "the second thumb lands").toBe(false);
  await devtools.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
});

test("a finger moved over the open menu does not lean the jumper once Escape closes it", async ({ page, traits }) => {
  const { left } = await takeOff(page, traits);
  const resting = finger(button(page, LEFT_HALF), 12);
  await resting.down(left);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.resume)).toBeVisible();
  const before = await bodyAngle(page);
  await resting.move({ x: left.x, y: left.y + DRAG_PX });
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.resume)).toBeHidden();
  await holdFor(page, TURN_FRAMES);
  expect(Math.abs((await bodyAngle(page)) - before)).toBeLessThan(MIN_TURN_RAD);
});

test("a change of where to touch lets go of a finger that is down", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await steerOnTheWholeScreen(page);
  // The jump stands still on the gate, before it opens, while the choice changes. The menu is opened and closed
  // by its key, which leaves the hands as they are.
  await whenReached(page, 0);
  const at = await centerOf(button(page, RIGHT_HALF));
  const held = finger(button(page, RIGHT_HALF), 18);
  await held.down(at);
  await page.keyboard.press("Escape");
  await button(page, WHOLE_SCREEN).tap();
  await expect(button(page, ZONES)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.resume)).toBeHidden();
  await finger(button(page, TEXT.rightPad), 18).up(at);
  await holdFor(page, GATE_OPEN_FRAMES);
  await expect(announcement(page)).toHaveText("");
});

test("a screen turned under a resting thumb does not lean the jumper", async ({ page, traits, viewport }) => {
  test.skip(viewport === null, "needs a window of a known size");
  const { right } = await takeOff(page, traits);
  const size = viewport ?? { width: 0, height: 0 };
  const thumb = finger(button(page, RIGHT_HALF), 16);
  await thumb.down(right);
  await page.setViewportSize({ width: size.height, height: size.width });
  await holdFor(page, 1);
  const before = await bodyAngle(page);
  // Turned, the same finger is reported far from where it was.
  await thumb.move({ x: right.x, y: right.y + DRAG_PX });
  await holdFor(page, TURN_FRAMES);
  expect(Math.abs((await bodyAngle(page)) - before)).toBeLessThan(MIN_TURN_RAD);
  // From there on it leans again.
  const turned = await bodyAngle(page);
  await thumb.move({ x: right.x, y: right.y + 2 * DRAG_PX });
  await holdFor(page, TURN_FRAMES);
  const leaned = await bodyAngle(page);
  expect(leaned).toBeLessThan(turned - MIN_TURN_RAD);
  // A half turn keeps the width of the window and changes only the angle of the screen.
  await page.evaluate(() => {
    const angle = (screen.orientation.angle + 180) % 360;
    // On the prototype: WebKit may make the object anew, and a value set on the old one would be gone.
    Object.defineProperty(ScreenOrientation.prototype, "angle", { configurable: true, get: () => angle });
  });
  await thumb.move(right);
  await holdFor(page, TURN_FRAMES);
  expect(Math.abs((await bodyAngle(page)) - leaned)).toBeLessThan(MIN_TURN_RAD);
});

test.describe("with tilt steering", () => {
  test.use({ motionSensor: "steady" });

  test("the choice is not offered: the tilted phone takes the whole screen as it is", async ({ page, traits }) => {
    await openJumpFromStart(page, traits);
    await button(page, TEXT.pause).tap();
    await expect(button(page, "Pochylanie: przechył")).toBeVisible();
    await expect(button(page, /^Dotyk: /)).toHaveCount(0);
  });

  test("a finger that went down on a zone before the sensor answered does not stay held", async ({ page, traits }) => {
    // The answer is held back until the finger is down, as a browser that remembers the permission may be slow.
    await page.addInitScript(() => {
      Reflect.set(globalThis.DeviceOrientationEvent, "requestPermission", () => {
        const { promise, resolve } = Promise.withResolvers<string>();
        addEventListener("answer-tilt", () => resolve("granted"), { once: true });
        return promise;
      });
    });
    await openJumpFromStart(page, traits);
    await whenReached(page, 0);
    const at = await centerOf(button(page, TEXT.leftPad));
    await finger(button(page, TEXT.leftPad), 20).down(at);
    await page.evaluate(() => dispatchEvent(new Event("answer-tilt")));
    await finger(button(page, LEFT_HALF), 20).up(at);
    await holdFor(page, GATE_OPEN_FRAMES);
    await expect(announcement(page)).toHaveText("");
  });
});
