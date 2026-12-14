import { describe, expect, it } from "vitest";
import { typedCount, typedPositive } from "./typed-number";

describe("a number field's text", () => {
  it("is a positive number, and nothing for empty, zero, negative or no number", () => {
    expect(typedPositive("365")).toBe(365);
    expect(typedPositive("0.5")).toBe(0.5);
    expect(typedPositive("")).toBeNull();
    expect(typedPositive("0")).toBeNull();
    expect(typedPositive("-3")).toBeNull();
    expect(typedPositive("abc")).toBeNull();
  });

  it("is a whole count from 1, never a number the player did not type", () => {
    expect(typedCount("10")).toBe(10);
    expect(typedCount("2.9")).toBe(2);
    expect(typedCount("")).toBeNull();
    expect(typedCount("0")).toBeNull();
    expect(typedCount("0.5")).toBeNull();
    expect(typedCount("-1")).toBeNull();
    expect(typedCount("1e999")).toBeNull();
  });
});
