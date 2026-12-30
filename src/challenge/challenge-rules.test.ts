import { describe, expect, it } from "vitest";
import { attemptNumber, CHALLENGE } from "./challenge-rules";

describe("the number of the next attempt", () => {
  it.each([
    [3, 1],
    [2, 2],
    [1, 3],
  ])("with %i attempts left it is %i", (left, number) => {
    expect(attemptNumber(left)).toBe(number);
  });

  it("counts the last attempt as the third of the three", () => {
    expect(attemptNumber(1)).toBe(CHALLENGE.ATTEMPTS_PER_DAY);
  });
});
