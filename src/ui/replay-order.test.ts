import { describe, expect, it } from "vitest";
import type { ShelfKind } from "../storage/replay-shelf";
import { groupEntries, GROUPS } from "./replay-order";

const entry = (id: string, kind: ShelfKind) => ({ id, kind });

describe("the replay groups", () => {
  it("stand in their fixed order", () => {
    expect(GROUPS).toEqual(["record", "kept", "recent", "loaded"]);
  });

  it("show the newest replay of a group first", () => {
    const shelf = [entry("k1", "kept"), entry("r1", "record"), entry("k2", "kept"), entry("r2", "record")];
    expect(groupEntries(shelf, "kept").map((e) => e.id)).toEqual(["k2", "k1"]);
    expect(groupEntries(shelf, "record").map((e) => e.id)).toEqual(["r2", "r1"]);
    expect(groupEntries(shelf, "loaded")).toEqual([]);
  });
});
