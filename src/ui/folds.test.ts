import { describe, expect, it } from "vitest";
import { setFold, toggleFold } from "./folds";

describe("folded state", () => {
  it("adds and removes an item of a set without changing the set given", () => {
    const open = new Set<"calendar" | "table">();
    const folded = setFold(open, "table", true);
    expect(open.size).toBe(0);
    expect([...folded]).toEqual(["table"]);
    expect([...setFold(folded, "table", false)]).toEqual([]);
  });

  it("toggles one section of a record without changing the record given", () => {
    const folded = { calendar: false, table: false, data: true };
    const next = toggleFold(folded, "data");
    expect(folded.data).toBe(true);
    expect(next).toEqual({ calendar: false, table: false, data: false });
    expect(toggleFold(next, "calendar").calendar).toBe(true);
  });
});
