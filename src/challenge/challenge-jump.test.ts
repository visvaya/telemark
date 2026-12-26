import { describe, expect, it } from "vitest";
import { START_MIN_FRAME, type FrameInput } from "../sim/jump-logic";
import { challengeInput, stepChallengeJump } from "./challenge-jump";
import { challengeHill, startChallengeJump } from "./jump-check";
import { pilotJump } from "./test-support/pilot-jump";

const HILL_ID = "own-15";
const SEED = 20_270_115;
const WAITED_FRAMES = 50;
const RESTLESS: FrameInput = { left: true, right: true, dy: 3 };
const IDLE: FrameInput = { left: false, right: false, dy: 0 };

function onGate() {
  const hill = challengeHill(HILL_ID);
  if (hill === null) throw new Error("no such hill");
  let jump = startChallengeJump(hill, SEED);
  while (jump.state.logic.frame + 1 < START_MIN_FRAME) {
    jump = stepChallengeJump(jump, challengeInput(jump.state.logic, RESTLESS));
  }
  return jump;
}

describe("a jump of the challenge", () => {
  it("takes nothing from the hands before the gate opens, and everything after", () => {
    expect(challengeInput({ frame: START_MIN_FRAME - 2 }, RESTLESS)).toEqual(IDLE);
    expect(challengeInput({ frame: START_MIN_FRAME - 1 }, RESTLESS)).toEqual(RESTLESS);
  });

  it("stands still on the gate until the start press, while the scenery goes on", () => {
    const gate = onGate();
    const waited = stepChallengeJump(stepChallengeJump(gate, IDLE), { ...IDLE, right: true, dy: 2 });
    expect(waited.state).toBe(gate.state);
    expect(waited.heldFrames).toBe(gate.heldFrames + 2);
    expect(stepChallengeJump(waited, { ...IDLE, left: true }).state.logic.frame).toBe(START_MIN_FRAME);
  });

  it("comes to the same result however long the jumper waits", () => {
    const pilot = pilotJump(HILL_ID, SEED, 1);
    let jump = onGate();
    for (let i = 0; i < WAITED_FRAMES; i++) jump = stepChallengeJump(jump, IDLE);
    for (const input of pilot.inputs.slice(pilot.inputs.findIndex(({ left }) => left)))
      jump = stepChallengeJump(jump, input);
    expect(jump.state.logic).toEqual(pilot.logic);
  });
});
