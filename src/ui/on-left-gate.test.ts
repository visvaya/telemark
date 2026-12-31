import { describe, expect, it, vi } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { START_MIN_FRAME, type FrameInput } from "../sim/jump-logic";
import { jumpKind, type JumpHooks } from "./challenge-run";

const STILL: FrameInput = { left: false, right: false, dy: 0 };
const START: FrameInput = { left: true, right: false, dy: 0 };

/** A jump of one hill stepped to the gate, with the clock and the gate hook the test gives. */
function jumpAtGate(clock: { nowMs: number }, onLeftGate: () => void) {
  const first = OWN_HILLS[0];
  if (first === undefined) throw new Error("no hill");
  const hooks: JumpHooks = {
    seed: 31,
    nowMs: () => clock.nowMs,
    lastStartMs: 5000,
    onLapsed: vi.fn<() => void>(),
    onUsed: vi.fn<() => void>(),
    onScored: vi.fn<() => void>(),
    onLeftGate,
  };
  const kind = jumpKind(first, () => hooks);
  let jump = kind.start("centimetre");
  while (jump.state.logic.frame < START_MIN_FRAME - 1) jump = kind.step(jump, STILL);
  return { kind, jump };
}

describe("the onLeftGate hook", () => {
  it("is told once in the step that makes the first frame off the gate", () => {
    const clock = { nowMs: 5000 };
    const onLeftGate = vi.fn<() => void>();
    const { kind, jump } = jumpAtGate(clock, onLeftGate);
    const left = kind.step(jump, START);
    expect(left.state.logic.frame).toBe(START_MIN_FRAME);
    expect(onLeftGate).toHaveBeenCalledTimes(1);
    kind.step(left, STILL);
    expect(onLeftGate).toHaveBeenCalledTimes(1);
  });

  it("is not told while the jumper stays on the gate after the time to start", () => {
    const clock = { nowMs: 5001 };
    const onLeftGate = vi.fn<() => void>();
    const { kind, jump } = jumpAtGate(clock, onLeftGate);
    const later = kind.step(kind.step(jump, START), START);
    expect(later.state.logic.frame).toBe(START_MIN_FRAME - 1);
    expect(onLeftGate).not.toHaveBeenCalled();
  });
});
