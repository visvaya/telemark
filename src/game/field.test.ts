import { describe, expect, it } from "vitest";
import { field } from "./field";

describe("the property of an unknown value", () => {
  it("is read from an object", () => {
    expect(field({ a: 1 }, "a")).toBe(1);
    expect(field({ a: 1 }, "b")).toBeUndefined();
  });

  it("is undefined for what is not an object, and for an array", () => {
    for (const v of [null, undefined, 3, "text", true, [4, 5]]) expect(field(v, "length")).toBeUndefined();
    expect(field([4, 5], "0")).toBeUndefined();
  });
});
