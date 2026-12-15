import { describe, expect, it } from "vitest";
import type { ShelfKind } from "../storage/replay-shelf";
import { replayAfterRemoval } from "./replay-order";

const entry = (id: string, kind: ShelfKind) => ({ id, kind });
// Shown: record r1, then the kept k2 and k1 (the newest first), then the last jump j1.
const SHELF = [entry("r1", "record"), entry("k1", "kept"), entry("k2", "kept"), entry("j1", "recent")];

describe("replayAfterRemoval", () => {
  it("goes to the next replay of the list, across groups", () => {
    expect(replayAfterRemoval(SHELF, new Set(["r1"]), "r1")).toBe("k2");
    expect(replayAfterRemoval(SHELF, new Set(["k1"]), "k1")).toBe("j1");
  });

  it("goes to the previous one after the last", () => {
    expect(replayAfterRemoval(SHELF, new Set(["j1"]), "j1")).toBe("k1");
  });

  it("skips the replays removed with it", () => {
    expect(replayAfterRemoval(SHELF, new Set(["k2", "k1"]), "k2")).toBe("j1");
    expect(replayAfterRemoval(SHELF, new Set(["j1", "k1"]), "j1")).toBe("k2");
  });

  it("goes nowhere when nothing is left", () => {
    expect(replayAfterRemoval([entry("k1", "kept")], new Set(["k1"]), "k1")).toBeNull();
  });
});
