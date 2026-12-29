import { describe, expect, it } from "vitest";

import { JUMP_CLOCK_ALLOWANCE_MS, JUMP_FRAMES_PER_SECOND, isTooFast } from "./jump-time";

describe("a jump sent sooner than it lasts", () => {
  it("gives a jump its own length and the clock allowance", () => {
    expect(JUMP_CLOCK_ALLOWANCE_MS).toBe(2000);
    expect(JUMP_FRAMES_PER_SECOND).toBe(70);
    // 280 frames last four seconds; two of them may be still to come at the moment of sending.
    expect(isTooFast(280, 1999)).toBe(true);
    expect(isTooFast(280, 2000)).toBe(false);
    expect(isTooFast(140, 0)).toBe(false);
  });
});
