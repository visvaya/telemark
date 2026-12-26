import { describe, expect, it, vi } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { START_MIN_FRAME } from "../sim/jump-logic";
import { jumpKind, type ChallengeHooks } from "./challenge-run";

const IDLE = { left: false, right: false, dy: 0 };
const START = { left: true, right: false, dy: 0 };

const hooksWith = (given: Partial<ChallengeHooks>): ChallengeHooks => ({
  seed: 77,
  nowMs: () => 0,
  lastStartMs: 1000,
  onLapsed: vi.fn<() => void>(),
  onUsed: vi.fn<() => void>(),
  onScored: vi.fn<() => void>(),
  ...given,
});

describe("a challenge jump that ends before the edge", () => {
  it("uses its attempt all the same", () => {
    const [hill] = OWN_HILLS;
    if (!hill) throw new Error("no hill");
    const onUsed = vi.fn<() => void>();
    const hooks = hooksWith({ onUsed });
    const kind = jumpKind(hill, () => hooks);
    const start = kind.start("centimetre");
    const disqualified = { ...start, state: { ...start.state, logic: { ...start.state.logic, finished: true } } };
    kind.step(kind.step(disqualified, IDLE), IDLE);
    expect(onUsed).toHaveBeenCalledTimes(1);
  });
});

/** A challenge jump stepped up to the gate, and the clock it goes by. */
function atTheGate() {
  const [hill] = OWN_HILLS;
  if (!hill) throw new Error("no hill");
  const clock = { nowMs: 0 };
  const hooks = hooksWith({ nowMs: () => clock.nowMs });
  const kind = jumpKind(hill, () => hooks);
  let jump = kind.start("centimetre");
  while (jump.state.logic.frame < START_MIN_FRAME - 1) jump = kind.step(jump, IDLE);
  return { kind, hooks, clock, jump };
}

describe("a challenge jumper on the gate", () => {
  it("leaves it while the attempt has time for the jump", () => {
    const { kind, hooks, clock, jump } = atTheGate();
    clock.nowMs = 1000;
    expect(kind.step(jump, START).state.logic.frame).toBe(START_MIN_FRAME);
    expect(hooks.onLapsed).not.toHaveBeenCalled();
  });

  it("stays on it once the time is over, told once, with nothing used", () => {
    const { kind, hooks, clock, jump } = atTheGate();
    clock.nowMs = 1001;
    const later = kind.step(kind.step(jump, START), START);
    expect(later.state.logic.frame).toBe(START_MIN_FRAME - 1);
    expect(hooks.onLapsed).toHaveBeenCalledTimes(1);
    expect(hooks.onUsed).not.toHaveBeenCalled();
  });
});
