import { describe, expect, it } from "vitest";
import { BorlandRandom } from "./borland-random";
import { ORIGINAL_POSES } from "./data/pose-table";
import { landingArcLengthM, type HillProfile } from "./hill-profile";
import { PHASE, stepLogic, type JumpLogicState, type PointsRule } from "./jump-logic";
import { createJump, jumpRunning, stepFrame, type JumpSetup } from "./jump-sim";
import { FRAME_DT_S, f32 } from "./physics-constants";
import {
  REGRESSION_FRAME_LIMIT,
  REGRESSION_SCENARIOS,
  regressionSetup,
  type RegressionScenario,
} from "./test-support/regression-scenarios";
import { calmWind, makeBot, syntheticHill } from "./test-support/synthetic";

const hill = syntheticHill();
const RULES: readonly PointsRule[] = ["centimetre", "dsj2"];
/** The K points of the three kinds of hill, with what each counts: points at K, and tenths of a point per metre. */
const HILLS = [
  { k: 90, base: 60, perMetreTenths: 20 },
  { k: 120, base: 60, perMetreTenths: 18 },
  { k: 185, base: 120, perMetreTenths: 12 },
] as const;
type Kind = (typeof HILLS)[number];

/** The distance points in hundredths, the third decimal cut, worked out in whole numbers only. */
const exactHundredths = (kind: Kind, cm: number): number =>
  Math.trunc((kind.base * 1000 + (cm - kind.k * 100) * kind.perMetreTenths) / 10);

/** The same in single precision, as a plain formula would compute it. */
const naiveHundredths = (kind: Kind, cm: number): number =>
  Math.trunc(f32(kind.base + (f32(cm / 100) - kind.k) * (kind.perMetreTenths / 10)) * 100);

/** A place along the landing hill whose measured distance is `cm` centimetres. */
function placeAt(on: HillProfile, cm: number): number {
  let low = on.takeoffXM;
  let high = low + 400;
  for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (landingArcLengthM(on, on.takeoffXM, f32(middle), 0.1) * 100 < cm + 0.5) low = middle;
    else high = middle;
  }
  return f32(low);
}

/** The logic of a jump in the frame it is scored, having come down at `xM`. */
function scoredAt(xM: number, kPointM: number, pointsRule: PointsRule): JumpLogicState {
  const setup: JumpSetup = {
    hill,
    kPointM,
    poses: ORIGINAL_POSES,
    wind: calmWind(),
    randomSeed: 1,
    points: 0,
    presentation: true,
    pointsRule,
  };
  const state = createJump(setup);
  state.logic.phase = PHASE.outrun;
  state.jumper.xM = xM;
  stepLogic(
    { logic: state.logic, jumper: state.jumper, pose: state.pose, windSpeedMPerS: 0, windDirectionRad: 0 },
    { left: false, right: false, dy: 0 },
    { hill, kPointM, poses: ORIGINAL_POSES, dtS: FRAME_DT_S, presentation: true, pointsRule },
    new BorlandRandom(7),
  );
  return state.logic;
}

const countedNotes = (logic: JumpLogicState): number =>
  logic.judges.reduce((sum, judge) => sum + (judge.counted ? judge.note : 0), 0);

/** Every ninth of a list, and its last item: enough places to cover it. */
const sample = <T>(all: readonly T[]): T[] =>
  all.filter((_item, i) => i % Math.ceil(all.length / 9) === 0 || i === all.length - 1);

describe("points counted to the centimetre", () => {
  it.each(HILLS)("are whole hundredths of the measured distance on a K $k hill, below and above K", (kind) => {
    const around = Array.from({ length: 6001 }, (_v, i) => kind.k * 100 - 3000 + i);
    // Where the plain formula in single precision comes out a hundredth short.
    const fragile = around.filter((cm) => naiveHundredths(kind, cm) !== exactHundredths(kind, cm));
    const below = fragile.filter((cm) => cm < kind.k * 100);
    const above = fragile.filter((cm) => cm > kind.k * 100);
    expect(below.length).toBeGreaterThan(0);
    expect(above.length).toBeGreaterThan(0);

    for (const cm of [...sample(below), ...sample(above), kind.k * 100, kind.k * 100 + 1]) {
      const logic = scoredAt(placeAt(hill, cm), kind.k, "centimetre");
      expect(logic.distanceM).toBe(f32(cm / 100));
      const expected = exactHundredths(kind, cm) + Math.round(countedNotes(logic) * 100);
      expect(logic.points, `${cm} cm`).toBe(f32(expected / 100));
    }
  });

  it("leaves a disqualified jump the points DSJ2 gives it", () => {
    // K 92: in single precision the original's cut to a tenth takes a tenth off the penalty; both rules keep that.
    const [exact, original] = RULES.map((rule) => scoredAt(hill.takeoffXM - 1, 92, rule));
    expect(exact?.distanceM).toBe(0);
    expect(exact?.points).toBe(original?.points);
  });
});

/** Every frame of a scripted jump but for its points, and the points it ends with. */
function playedWith(scenario: RegressionScenario, pointsRule: PointsRule): { frames: string[]; points: number } {
  const setup = { ...regressionSetup(scenario), pointsRule };
  let state = createJump(setup);
  const bot = makeBot(setup.hill, scenario.bot, () => state);
  const frames: string[] = [];
  for (let f = 0; f < REGRESSION_FRAME_LIMIT && jumpRunning(state); f++) {
    state = stepFrame(state, setup, bot);
    frames.push(JSON.stringify({ ...state, logic: { ...state.logic, points: 0 } }));
  }
  return { frames, points: state.logic.points };
}

describe("the rule of the points", () => {
  it.each(REGRESSION_SCENARIOS)("changes nothing but the points: $name", (scenario) => {
    const exact = playedWith(scenario, "centimetre");
    const original = playedWith(scenario, "dsj2");
    expect(exact.frames).toEqual(original.frames);
    expect(exact.points).not.toBe(original.points);
  });
});
