import { describe, expect, it } from "vitest";

import { START_MIN_FRAME, type FrameInput } from "../sim/jump-logic";
import { encodeInputs } from "../storage/input-codec";
import { challengeHill, checkJump, startChallengeJump, waitsOnGate } from "./jump-check";
import { stepTrainingJump } from "../game/training-session";
import { pilotJump } from "./test-support/pilot-jump";

const HILL_ID = "own-15";
const SEED = 77;
const hill = challengeHill(HILL_ID);
if (hill === null) throw new Error("the hill of the test is gone");
const { inputs, logic } = pilotJump(HILL_ID, SEED, 5);
const startIndex = inputs.findIndex((input) => input.left);
const START: FrameInput = { left: true, right: false, dy: 0 };
const IDLE: FrameInput = { left: false, right: false, dy: 0 };
const check = (list: readonly FrameInput[]) => checkJump(hill, SEED, encodeInputs(list));

describe("the check of a jump", () => {
  it("comes to the result the game came to", () => {
    expect(check(inputs)).toEqual({
      ok: true,
      jump: { distanceM: logic.distanceM, points: logic.points, fell: logic.fallType !== 0, frames: logic.frame },
    });
  });

  it("refuses a start later than the first frame that allows it, which would meet another wind", () => {
    expect(check(inputs.toSpliced(startIndex, 0, IDLE))).toEqual({ ok: false, error: "badInputs" });
  });

  it("refuses input before the gate opens", () => {
    expect(check(inputs.with(3, { ...IDLE, dy: 1 }))).toEqual({ ok: false, error: "badInputs" });
  });

  it.each([
    ["ends before the score", inputs.slice(0, -1)],
    ["goes on after the score", [...inputs, IDLE]],
    ["is empty", []],
    ["never starts", Array.from({ length: 3000 }, () => IDLE)],
    ["is longer than any jump", Array.from({ length: 6001 }, () => IDLE)],
  ])("refuses input that %s", (_what, list) => {
    expect(check(list)).toEqual({ ok: false, error: "badInputs" });
  });

  it.each(["", "2:", "2:!!", "\u0000", "A".repeat(16_001)])("refuses text that is no input", (text) => {
    expect(checkJump(hill, SEED, text)).toEqual({ ok: false, error: "badInputs" });
  });

  it("stands on the gate until the start press, in the one frame that takes it", () => {
    let jump = startChallengeJump(hill, SEED);
    while (!waitsOnGate(jump, IDLE)) jump = stepTrainingJump(jump, IDLE);
    expect(jump.state.logic.frame).toBe(START_MIN_FRAME - 1);
    expect(waitsOnGate(jump, START)).toBe(false);
  });

  it("knows no hill of another game", () => {
    expect(challengeHill("original-1")).toBeNull();
  });

  it("gives the same hill object for the same id", () => {
    expect(challengeHill(HILL_ID)).toBe(challengeHill(HILL_ID));
  });
});
