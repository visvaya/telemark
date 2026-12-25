import { describe, expect, it, vi } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { jumpKind } from "./challenge-run";

const IDLE = { left: false, right: false, dy: 0 };

describe("a challenge jump that ends before the edge", () => {
  it("uses its attempt all the same", () => {
    const [hill] = OWN_HILLS;
    if (!hill) throw new Error("no hill");
    const onUsed = vi.fn<() => void>();
    const kind = jumpKind(hill, () => ({ seed: 77, onUsed, onScored: vi.fn<() => void>() }));
    const start = kind.start("centimetre");
    const disqualified = { ...start, state: { ...start.state, logic: { ...start.state.logic, finished: true } } };
    kind.step(kind.step(disqualified, IDLE), IDLE);
    expect(onUsed).toHaveBeenCalledTimes(1);
  });
});
