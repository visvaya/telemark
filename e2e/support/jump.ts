import { errors, type Locator, type Page } from "@playwright/test";
import { announcement, button, jumpCanvas, openJumpControls, press, TEXT } from "./app";
import { expect, type DeviceTraits } from "./fixtures";
import { aimBeforeStart, gateFrames, letGo, runTo } from "./frame-gate";
import { STARTED } from "./jump-texts";
import { JUMP_TIMING } from "./jump-timing";

/** The last sentence of the announcement made once the jumper has stopped: in a competition the press goes on. */
const RESULT = /(jeszcze raz|dalej)\.$/;

const { TAKEOFF_LEAD_M, LANDING_AFTER_TAKEOFF_FRAMES, FRAMES_AFTER_RELEASE, PRESS_HOLD_FRAMES } = JUMP_TIMING;
/** What presses the buttons: it decides how far before the edge they go down. */
type Hand = keyof typeof TAKEOFF_LEAD_M;
export const handOf = (traits: DeviceTraits): Hand => (traits.touch ? "touch" : "mouse");
/** How long a press outside the jump, where no frame is aimed at, holds its button down. */
const PRESS_HOLD_MS = 60;
/** A tap on the left zone starts the jump only once the gate opens, about a second in; until then it is repeated. */
const START_TAP_WAIT_MS = 200;
const START_TAP_LIMIT = 60;
const START_TIMEOUT_MS = 20_000;
const RESULT_TIMEOUT_MS = 40_000;
/** Presses that start the next jump early: how many, and the wait after each. */
const EARLY_PRESS_LIMIT = 80;
const EARLY_PRESS_WAIT_MS = 100;

export interface JumpOutcome {
  kind: "landed" | "fell" | "disqualified";
  /** The distance as announced, with a decimal comma; null for a disqualification. */
  distance: string | null;
  announcement: string;
}

interface JumpOptions {
  /** Runs right after the jumper leaves the gate, during the inrun; the presses wait for where the jumper is. */
  afterStart?: () => Promise<void>;
  /** The jump never stands still for a press: for a measurement of its frames, where a late press is accepted. */
  neverStops?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export async function centerOf(target: Locator): Promise<Point> {
  const box = await target.boundingBox();
  if (!box) throw new Error("The element has no box: it is not rendered");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Counts the clicks the page gets from now on, wherever they land; the result reads the count. */
export async function countClicks(page: Page): Promise<() => Promise<unknown>> {
  await page.evaluate(() => {
    Reflect.set(globalThis, "clickCount", 0);
    const count = () => Reflect.set(globalThis, "clickCount", Number(Reflect.get(globalThis, "clickCount")) + 1);
    document.addEventListener("click", count, true);
  });
  return () => page.evaluate(() => Reflect.get(globalThis, "clickCount") as unknown);
}

function parseOutcome(text: string): JumpOutcome {
  const landed = /^Lądowanie: (\d+,\d{1,2}) metra\./.exec(text);
  if (landed) return { kind: "landed", distance: landed[1] ?? null, announcement: text };
  const fell = /^Upadek: (\d+,\d{1,2}) metra\./.exec(text);
  if (fell) return { kind: "fell", distance: fell[1] ?? null, announcement: text };
  if (text.startsWith("Dyskwalifikacja: ")) return { kind: "disqualified", distance: null, announcement: text };
  throw new Error(`Not an announcement of a result: "${text}"`);
}

export const pageNow = (page: Page): Promise<number> => page.evaluate(() => performance.now());

/** What the page says right now, read at once rather than on an animation frame; null once it has left the jump. */
const saidNow = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.querySelector("p[aria-live]")?.textContent ?? null);

/** Whether what the page says tells how the jump ended (a landing, a fall, a disqualification) or the jump is left. */
const tellsTheEnd = (said: string | null): boolean => said === null || (said !== "" && said !== STARTED);

/** Runs the jump on to where the jumper is close enough to the edge to take off; null once the jump has ended. */
export const nearTheEdge = (page: Page, hand: Hand): Promise<number | null> =>
  runTo(page, "edge", TAKEOFF_LEAD_M[hand]);

/** Before the start: the jump will stop where `nearTheEdge` waits for it, however late that call comes. */
export const stopNearTheEdge = (page: Page, hand: Hand): Promise<void> =>
  aimBeforeStart(page, "edge", TAKEOFF_LEAD_M[hand]);

/** Runs the jump on to `frame`, where it stops; null once the jump has ended. */
export const whenReached = (page: Page, frame: number): Promise<number | null> => runTo(page, "frame", frame);

/**
 * Runs the jump on to the flight, where a finger on the left zone leans, or null once the jump
 * has ended. A count of frames from the takeoff is no measure of it: how long the takeoff lasts depends on when its
 * taps arrived.
 */
export const inFlight = (page: Page): Promise<number | null> => runTo(page, "flight");

/** The frame the simulation is in now. */
export const frameNow = (page: Page): Promise<number> => page.evaluate(() => globalThis.telemarkJumpProbe?.frame ?? -1);

interface Hands {
  hand: Hand;
  takeoff: () => Promise<void>;
  /** Prepares the landing; when there is no `telemark`, it also puts the telemark down. */
  landing: () => Promise<void>;
  telemark?: () => Promise<void>;
}

/**
 * The presses after the start, as a player who watches the jumper: both buttons as the edge comes near, then the
 * landing, and the telemark when the hand presses it apart. The jump stands still at the moment of each press
 * (`runTo`), so a slow press (WebKit takes 130 to 250 ms for each step of the mouse) comes in its frame all the
 * same. The landing is counted in frames of the simulation from the moment of the takeoff. Nothing more once the
 * jump has ended.
 */
async function pressThroughJump(page: Page, hands: Hands): Promise<void> {
  const takeoffSeen = await nearTheEdge(page, hands.hand);
  if (takeoffSeen === null) return;
  await hands.takeoff();
  const released = await frameNow(page);
  const landingAt = Math.max(takeoffSeen + LANDING_AFTER_TAKEOFF_FRAMES, released + FRAMES_AFTER_RELEASE);
  const landingSeen = await whenReached(page, landingAt);
  if (landingSeen === null) return;
  await hands.landing();
  await hands.telemark?.();
  await letGo(page);
}

/** Waits on the page's clock, checked every animation frame, so the delay of the test runner does not add up. */
export async function waitForPageTime(page: Page, targetMs: number): Promise<void> {
  await page.waitForFunction((target) => performance.now() >= target, targetMs, { polling: "raf" });
}

/** The page time at which the start was announced, or null when it was not within the timeout. */
export async function startAnnouncedAt(page: Page, timeoutMs: number): Promise<number | null> {
  try {
    const handle = await page.waitForFunction(
      (text) => (document.querySelector("p[aria-live]")?.textContent === text ? performance.now() : null),
      STARTED,
      { polling: "raf", timeout: timeoutMs },
    );
    return await handle.jsonValue();
  } catch (error) {
    if (error instanceof errors.TimeoutError) return null;
    throw error;
  }
}

async function clickMouse(page: Page, side: "left" | "right"): Promise<void> {
  await page.mouse.down({ button: side });
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the press is held for the game's frame clock
  await page.waitForTimeout(PRESS_HOLD_MS);
  await page.mouse.up({ button: side });
}

/** Holds the left button on the picture until the jumper leaves the gate; returns the page time of the start. */
export async function startWithMouse(page: Page): Promise<number> {
  const middle = await centerOf(jumpCanvas(page));
  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  const startedAt = await startAnnouncedAt(page, START_TIMEOUT_MS);
  await page.mouse.up();
  if (startedAt === null) throw new Error("The jump did not start while the left mouse button was held");
  return startedAt;
}

/** Lets the jump run for the frames a hand holds a button down. */
export async function holdFor(page: Page, frames: number): Promise<void> {
  await whenReached(page, (await frameNow(page)) + frames);
}

/** Both buttons as one chord, the right one first. */
async function mouseChord(page: Page): Promise<void> {
  await Promise.all([page.mouse.down({ button: "right" }), page.mouse.down({ button: "left" })]);
  await holdFor(page, PRESS_HOLD_FRAMES);
  await Promise.all([page.mouse.up({ button: "right" }), page.mouse.up({ button: "left" })]);
}

/**
 * The mouse lands with a chord: its right button prepares the landing and its left one puts the telemark down at
 * once. Pressed apart, the left button came 27 to 38 frames after the right one in WebKit on the runner, past the
 * window of 28 frames, and the jumper fell.
 */
async function driveWithMouse(page: Page, options: JumpOptions): Promise<void> {
  await stopNearTheEdge(page, "mouse");
  await startWithMouse(page);
  await options.afterStart?.();
  await pressThroughJump(page, { hand: "mouse", takeoff: () => mouseChord(page), landing: () => mouseChord(page) });
}

/** The takeoff on the touch zones, both thumbs in one frame: the jump stands still until both taps have arrived. */
export async function touchTakeoff(page: Page, left: Point, right: Point): Promise<void> {
  await page.touchscreen.tap(left.x, left.y);
  await page.touchscreen.tap(right.x, right.y);
}

/** Taps the left zone until the jumper leaves the gate. */
export async function startWithTouch(page: Page, left: Point): Promise<void> {
  for (let attempt = 0; attempt < START_TAP_LIMIT; attempt++) {
    await page.touchscreen.tap(left.x, left.y);
    if ((await startAnnouncedAt(page, START_TAP_WAIT_MS)) !== null) return;
    // Read once more at once: on a loaded machine a frame can take longer than the wait, and a tap on the inrun
    // spoils the jump.
    const said = await saidNow(page);
    if (said === STARTED) return;
    if (said !== null && tellsTheEnd(said)) throw new Error(`The jump ended before its start was seen: "${said}"`);
  }
  throw new Error("The jump did not start after repeated taps on the left zone");
}

async function driveWithTouch(page: Page, options: JumpOptions): Promise<void> {
  await stopNearTheEdge(page, "touch");
  await startWithTouch(page, await centerOf(button(page, TEXT.leftPad)));
  await options.afterStart?.();
  // Measured after the start: what happens right after it may move the zones (a turn of the phone).
  const left = await centerOf(button(page, TEXT.leftPad));
  const right = await centerOf(button(page, TEXT.rightPad));
  const tap = (at: Point) => page.touchscreen.tap(at.x, at.y);
  await pressThroughJump(page, {
    hand: "touch",
    takeoff: () => touchTakeoff(page, left, right),
    landing: async () => {
      await tap(right);
      // In one frame the two taps would be a chord; apart, the left zone has to press again once the landing is
      // prepared, after it only leaned in flight.
      await holdFor(page, PRESS_HOLD_FRAMES);
    },
    telemark: () => tap(left),
  });
}

/** Leaves the gate, takes off and stops the jump in the flight, where it stands until `letGo` or the next aim. */
export async function jumpIntoFlight(page: Page, traits: DeviceTraits): Promise<void> {
  await stopNearTheEdge(page, handOf(traits));
  if (traits.touch) {
    await startWithTouch(page, await centerOf(button(page, TEXT.leftPad)));
    await nearTheEdge(page, "touch");
    await touchTakeoff(page, await centerOf(button(page, TEXT.leftPad)), await centerOf(button(page, TEXT.rightPad)));
  } else {
    await startWithMouse(page);
    await nearTheEdge(page, "mouse");
    await mouseChord(page);
  }
  expect(await inFlight(page), "the jumper is in flight").not.toBeNull();
}

/** Waits until the jumper has stopped and returns what the page announced. */
export async function finishedOutcome(page: Page): Promise<JumpOutcome> {
  await expect(announcement(page)).toHaveText(RESULT, { timeout: RESULT_TIMEOUT_MS });
  return parseOutcome((await announcement(page).textContent()) ?? "");
}

/**
 * One whole jump with the input the device has, from the gate until the jumper has stopped. However it ends,
 * the outcome is returned: a fall is a whole jump too.
 */
export async function playJump(page: Page, traits: DeviceTraits, options: JumpOptions = {}): Promise<JumpOutcome> {
  if (options.neverStops === true) await gateFrames(page, false);
  await (traits.touch ? driveWithTouch(page, options) : driveWithMouse(page, options));
  return finishedOutcome(page);
}

/** One jump up to the touchdown: the page has announced the landing, and the jumper still slides out. */
export async function jumpToTouchdown(page: Page, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? driveWithTouch(page, {}) : driveWithMouse(page, {}));
  await expect(announcement(page)).toHaveText(/^(Lądowanie|Upadek): |^Dyskwalifikacja: /, {
    timeout: RESULT_TIMEOUT_MS,
  });
}

/**
 * One jump with the mouse up to its landing, then presses of the left button, as a player starts the next jump
 * as soon as the game lets them, while the jumper still slides out. Returns the landing as it was announced, or
 * null when the jumper fell or stopped before a press was taken.
 */
export async function jumpAndGoOnEarly(page: Page, traits: DeviceTraits): Promise<string | null> {
  await jumpToTouchdown(page, traits);
  const landed = /^Lądowanie: (\d+,\d{1,2}) metra\./.exec((await announcement(page).textContent()) ?? "");
  if (landed === null) return null;
  for (let attempt = 0; attempt < EARLY_PRESS_LIMIT; attempt++) {
    const said = (await announcement(page).textContent()) ?? "";
    // The jumper stopped first: the jump ended the usual way, which tells nothing here.
    if (RESULT.test(said)) return null;
    if (said === "") return landed[1] ?? null;
    await clickMouse(page, "left");
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- paces the presses for the game's frame clock
    await page.waitForTimeout(EARLY_PRESS_WAIT_MS);
  }
  return null;
}

export async function restartJump(page: Page, traits: DeviceTraits): Promise<void> {
  await openJumpControls(page, traits);
  await press(button(page, TEXT.jumpAgain), traits);
  await expect(announcement(page)).toHaveText("");
}

/**
 * One jump that must end in a clean landing: the presses follow the state of the jump, so a fall means the page
 * lost or misread a press, however loaded the machine.
 */
export async function playCleanJump(page: Page, traits: DeviceTraits, options: JumpOptions = {}): Promise<JumpOutcome> {
  const outcome = await playJump(page, traits, options);
  if (outcome.kind !== "landed") throw new Error(`No clean landing: ${outcome.announcement}`);
  return outcome;
}
