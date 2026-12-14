import { describe, expect, it } from "vitest";
import { frameAfterKey } from "./replay-bar";

describe("the arrow keys on the slider of a replay", () => {
  it("move it by a second of the replay, 70 frames, not by one frame", () => {
    expect(frameAfterKey("ArrowRight", 100, 700)).toBe(170);
    expect(frameAfterKey("ArrowUp", 100, 700)).toBe(170);
    expect(frameAfterKey("ArrowLeft", 300, 700)).toBe(230);
    expect(frameAfterKey("ArrowDown", 300, 700)).toBe(230);
  });

  it("stop at the ends of the replay", () => {
    expect(frameAfterKey("ArrowRight", 690, 700)).toBe(700);
    expect(frameAfterKey("ArrowLeft", 30, 700)).toBe(1);
  });

  it("leave the other keys to the slider", () => {
    expect(frameAfterKey("Home", 300, 700)).toBeNull();
    expect(frameAfterKey("Tab", 300, 700)).toBeNull();
  });
});
