import { describe, expect, it } from "vitest";
import { JUMP_TIMING } from "../../e2e/support/jump-timing";
import { PHASE } from "../sim/jump-logic";
import { OWN_HILLS, type HillChoice } from "./hill-choice";
import { isJumpOver, stepTrainingJump } from "./training-session";
import { startTestJump } from "./test-support/test-jump";

/**
 * The browser tests press by the state of the jump (e2e/support/jump-timing.ts), most on the first built-in hill,
 * those of the daily challenge on the hill of the day, which is any of them. A change of a hill or of the simulation
 * that moves the windows of those presses must move them too, and this test says so before the slow browser run does.
 */

const { TAKEOFF_LEAD_M, PRESS_HOLD_FRAMES: HOLD_FRAMES } = JUMP_TIMING;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
/**
 * How many frames a press may be late and the jump still ends clean. Half a second: only the measurement of the
 * frames lets the jump run on while a press is on its way; for the other tests it is a margin.
 */
const LATE_FRAMES = 35;
const FRAME_LIMIT = 6000;
/** Frames between the two taps of the takeoff on a touch screen, which a test sends together. */
const TAP_GAP_FRAMES = 3;
/**
 * Frames between the two taps when a test sent them one after the other: a round trip of the test runner apart, 4
 * to 24 frames in WebKit on the runner (traces of the failed runs, 2026-12-11 and 2026-12-12).
 */
const TAPS_APART_FRAMES = 15;
/**
 * How late the telemark tap of a touch test may come after the landing tap: one round trip of the test runner, as
 * far as 24 frames in WebKit on the runner. Waiting for a frame of its own before it added up to 29 frames under
 * load, past the window of 28 (a trace of a failed run, 2026-12-13).
 */
const TELEMARK_ROUND_TRIP_FRAMES = 24;

/** How late each press comes after the moment the script aims at, in frames. */
interface Lateness {
  takeoff: number;
  landing: number;
  telemark: number;
}

/**
 * WebKit on a developer's machine held the buttons of a scripted mouse chord about 48 frames, and a press reached
 * the page about 22 frames after the test saw its moment, measured from the page's events (2026-11-03).
 */
const SLOW_MOUSE_HOLD_FRAMES = 48;
const SLOW_MOUSE_LATE_FRAMES = 22;
/** The earlier script sent the telemark only once this many frames had passed since the landing was aimed. */
const OLD_TELEMARK_AFTER_LANDING_FRAMES = 7;

/**
 * How the test presses, and how late it may be: the mouse holds both buttons for a moment and lands with a chord;
 * a tap counts for one frame, and the telemark is a tap of its own, sent `telemarkAfterLanding` frames after the
 * landing was aimed at the earliest (0 now; the two hands of the earlier script waited longer).
 */
const HANDS = {
  mouse: {
    leadM: TAKEOFF_LEAD_M.mouse,
    holdFrames: HOLD_FRAMES,
    rightAfterLeftFrames: 0,
    telemarkApart: false,
    telemarkAfterLanding: 0,
    lateFrames: LATE_FRAMES,
  },
  "slow mouse": {
    leadM: TAKEOFF_LEAD_M.mouse,
    holdFrames: SLOW_MOUSE_HOLD_FRAMES,
    rightAfterLeftFrames: 0,
    telemarkApart: false,
    telemarkAfterLanding: 0,
    lateFrames: SLOW_MOUSE_LATE_FRAMES,
  },
  touch: {
    leadM: TAKEOFF_LEAD_M.touch,
    holdFrames: 1,
    rightAfterLeftFrames: TAP_GAP_FRAMES,
    telemarkApart: true,
    telemarkAfterLanding: 0,
    lateFrames: LATE_FRAMES,
  },
  /** How touch took off before: the right zone tapped a round trip of the test runner after the left one. */
  "touch tapping apart": {
    leadM: TAKEOFF_LEAD_M.touch,
    holdFrames: 1,
    rightAfterLeftFrames: TAPS_APART_FRAMES,
    telemarkApart: true,
    telemarkAfterLanding: OLD_TELEMARK_AFTER_LANDING_FRAMES,
    lateFrames: LATE_FRAMES,
  },
  /** How the mouse landed before: the left button pressed on its own after the right one. */
  "mouse pressing apart": {
    leadM: TAKEOFF_LEAD_M.mouse,
    holdFrames: HOLD_FRAMES,
    rightAfterLeftFrames: 0,
    telemarkApart: true,
    telemarkAfterLanding: OLD_TELEMARK_AFTER_LANDING_FRAMES,
    lateFrames: LATE_FRAMES,
  },
} as const;

/**
 * One jump as the browser test plays it: the left button held until the jumper leaves the gate, both buttons once
 * the edge is near (with touch, the right zone tapped a little after the left one), then the landing: with the
 * mouse both buttons again, with touch the right zone and then the left one.
 */
function landsClean(hill: HillChoice, seed: number, late: Lateness, hand: keyof typeof HANDS): boolean {
  const { leadM, holdFrames, rightAfterLeftFrames, telemarkApart, telemarkAfterLanding } = HANDS[hand];
  let jump = startTestJump(hill, seed);
  // The frame in which the test sees the moment of the takeoff; the press reaches the page `late.takeoff` later.
  let takeoffSeen = -1;
  for (let f = 0; f < FRAME_LIMIT && !isJumpOver(jump); f++) {
    const { logic, jumper } = jump.state;
    if (takeoffSeen < 0 && hill.profile.takeoffXM - jumper.xM <= leadM) {
      takeoffSeen = logic.frame;
    }
    const takeoffAt = takeoffSeen + late.takeoff;
    // As e2e/support/jump.ts does: the landing is aimed from the frame the takeoff was seen in, but never sooner than
    // a few frames after the takeoff press has ended; the telemark follows the landing press.
    const released = takeoffAt + rightAfterLeftFrames + holdFrames;
    const landingSeen = Math.max(
      takeoffSeen + JUMP_TIMING.LANDING_AFTER_TAKEOFF_FRAMES,
      released + JUMP_TIMING.FRAMES_AFTER_RELEASE,
    );
    const landingAt = landingSeen + late.landing;
    // The telemark is sent once the landing press has ended, so it never comes before it.
    const telemarkAt = telemarkApart
      ? Math.max(landingSeen + telemarkAfterLanding, landingAt) + late.telemark
      : landingAt;
    const held = (from: number) => takeoffSeen >= 0 && logic.frame >= from && logic.frame < from + holdFrames;
    jump = stepTrainingJump(jump, {
      left: logic.phase === PHASE.gate || held(takeoffAt) || held(telemarkAt),
      right: held(takeoffAt + rightAfterLeftFrames) || held(landingAt),
      dy: 0,
    });
  }
  const logic = jump.state.logic;
  return isJumpOver(jump) && logic.fallType === 0 && logic.distanceM > 0;
}

const ON_TIME: Lateness = { takeoff: 0, landing: 0, telemark: 0 };
/** One animation frame runs at most 8 steps, so a test may see its moment this many frames after it came. */
const SEEN_LATE_FRAMES = 7;

const casesFor = (late: number): [string, Lateness][] => [
  ["on time", ON_TIME],
  ["takeoff late", { ...ON_TIME, takeoff: late }],
  ["landing late", { ...ON_TIME, landing: late }],
  ["telemark late", { ...ON_TIME, telemark: late / 2 }],
  ["every press late", { takeoff: late / 2, landing: late / 2, telemark: late / 2 }],
];

describe("presses of the browser tests", () => {
  const [hill] = OWN_HILLS;
  if (hill === undefined) throw new Error("no built-in hill");

  it.each(
    (["mouse", "slow mouse", "touch"] as const).flatMap((hand) =>
      casesFor(HANDS[hand].lateFrames).map(([name, late]) => [hand, name, late] as const),
    ),
  )("give a clean landing on the built-in hill with the %s: %s", (hand, _, late) => {
    expect(SEEDS.filter((seed) => !landsClean(hill, seed, late, hand))).toEqual([]);
  });

  it.each(OWN_HILLS.map((each) => [each.name, each] as const))("give a clean landing on %s", (_, each) => {
    const seenLate = { ...ON_TIME, takeoff: SEEN_LATE_FRAMES, landing: SEEN_LATE_FRAMES };
    const unclean = (["mouse", "slow mouse", "touch"] as const).flatMap((hand) =>
      [ON_TIME, seenLate].flatMap((late) =>
        SEEDS.filter((seed) => !landsClean(each, seed, late, hand)).map((seed) => [hand, late.takeoff, seed]),
      ),
    );
    expect(unclean).toEqual([]);
  });

  it("give a clean landing on touch when the telemark tap comes a whole round trip after the landing tap", () => {
    const late = { ...ON_TIME, telemark: TELEMARK_ROUND_TRIP_FRAMES };
    expect(SEEDS.filter((seed) => !landsClean(hill, seed, late, "touch"))).toEqual([]);
  });

  it("let a mouse that presses the telemark apart fall when it comes as late as in WebKit on the runner", () => {
    // 2026-11-14, traces of the failed runs: the left button came 27 to 38 frames after the right one, which is 20
    // to 31 frames later than the script aims at.
    const late = { ...ON_TIME, telemark: 31 };
    expect(SEEDS.filter((seed) => !landsClean(hill, seed, late, "mouse pressing apart")).length).toBeGreaterThan(0);
  });

  it("let a takeoff tapped one zone after the other fall when the taps come as far apart as in WebKit on the runner", () => {
    // The right tap comes in flight and prepares the landing at once; the jumper fell at 18 to 22 m in those runs.
    expect(SEEDS.filter((seed) => landsClean(hill, seed, ON_TIME, "touch tapping apart"))).toEqual([]);
  });
});

const { CHORD_HOLD_FRAMES } = JUMP_TIMING;

/**
 * One jump played with chords: both buttons near the edge, both again at the start of the flight. `secondCounts`
 * false loses the left button of the landing chord, as a page that drops the second button of a chord would.
 */
function chordJump(hill: HillChoice, seed: number, late: number, secondCounts: boolean) {
  let jump = startTestJump(hill, seed);
  let takeoffAt = -1;
  for (let f = 0; f < FRAME_LIMIT && !isJumpOver(jump); f++) {
    const { logic, jumper } = jump.state;
    if (takeoffAt < 0 && hill.profile.takeoffXM - jumper.xM <= TAKEOFF_LEAD_M.mouse) takeoffAt = logic.frame + late;
    const landingAt = takeoffAt + JUMP_TIMING.LANDING_CHORD_AFTER_TAKEOFF_FRAMES + late;
    const held = (from: number) => takeoffAt >= 0 && logic.frame >= from && logic.frame < from + CHORD_HOLD_FRAMES;
    jump = stepTrainingJump(jump, {
      left: logic.phase === PHASE.gate || held(takeoffAt) || (secondCounts && held(landingAt)),
      right: held(takeoffAt) || held(landingAt),
      dy: 0,
    });
  }
  return { over: isJumpOver(jump), fell: jump.state.logic.fallType !== 0, distanceM: jump.state.logic.distanceM };
}

describe("chords of the browser tests", () => {
  const [hill] = OWN_HILLS;
  if (hill === undefined) throw new Error("no built-in hill");

  it.each([0, LATE_FRAMES / 2])("land clean when both buttons count, %s frames late", (late) => {
    const unclean = SEEDS.filter((seed) => {
      const end = chordJump(hill, seed, late, true);
      return !end.over || end.fell || end.distanceM <= 0;
    });
    expect(unclean).toEqual([]);
  });

  it("fall when the second button of the landing chord is lost", () => {
    expect(SEEDS.filter((seed) => !chordJump(hill, seed, 0, false).fell)).toEqual([]);
  });
});
