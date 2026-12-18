import { describe, expect, it } from "vitest";
import { flashTold, startLight } from "./start-light";

/** The seconds left at a frame of a jump that never starts: 16 at first, one less from frame 35 of every 70. */
const secondsAt = (frame: number) => 16 - Math.floor((frame + 35) / 70);
const FRAMES = Array.from({ length: 16 * 70 - 35 }, (_, i) => i + 1);

describe("start light", () => {
  it("is red, then green for five seconds, then flashes ten times, then is red again", () => {
    const changes = FRAMES.map((f) => [f, startLight(secondsAt(f), f)] as const).filter(
      ([f, light]) => f === 1 || light !== startLight(secondsAt(f - 1), f - 1),
    );
    expect(changes.slice(0, 5)).toEqual([
      [1, "red"],
      [35, "green"],
      [385, "dark"],
      [420, "green"],
      [445, "dark"],
    ]);
    expect(changes.filter(([, light]) => light === "green")).toHaveLength(11);
    expect(changes.at(-1)).toEqual([1085, "red"]);
  });

  it("tells each flash in the frame it lights up, and the last three again eight frames later", () => {
    const told = FRAMES.map((f) => [f, flashTold(secondsAt(f), f)] as const).filter(([, what]) => what !== null);
    expect(told.filter(([, what]) => what === "first").map(([f]) => f)).toEqual([
      420, 490, 560, 630, 700, 770, 840, 910, 980, 1050,
    ]);
    expect(told.filter(([, what]) => what === "again").map(([f]) => f)).toEqual([918, 988, 1058]);
  });
});
