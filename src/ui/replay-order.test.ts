import { describe, expect, it } from "vitest";
import type { ShelfKind } from "../storage/replay-shelf";
import { foldedAfterChange, replayAfterRemoval } from "./replay-order";

const entry = (id: string, kind: ShelfKind) => ({ id, kind });
// Shown: record r1, then the kept k2 and k1 (the newest first), then the last jump j1.
const NONE_FOLDED: ReadonlySet<ShelfKind> = new Set();
const SHELF = [entry("r1", "record"), entry("k1", "kept"), entry("k2", "kept"), entry("j1", "recent")];

describe("replayAfterRemoval", () => {
  it("goes to the next replay of the list, across groups", () => {
    expect(replayAfterRemoval(SHELF, new Set(["r1"]), "r1", NONE_FOLDED)).toBe("k2");
    expect(replayAfterRemoval(SHELF, new Set(["k1"]), "k1", NONE_FOLDED)).toBe("j1");
  });

  it("goes to the previous one after the last", () => {
    expect(replayAfterRemoval(SHELF, new Set(["j1"]), "j1", NONE_FOLDED)).toBe("k1");
  });

  it("skips the replays removed with it", () => {
    expect(replayAfterRemoval(SHELF, new Set(["k2", "k1"]), "k2", NONE_FOLDED)).toBe("j1");
    expect(replayAfterRemoval(SHELF, new Set(["j1", "k1"]), "j1", NONE_FOLDED)).toBe("k2");
  });

  it("goes nowhere when nothing is left", () => {
    expect(replayAfterRemoval([entry("k1", "kept")], new Set(["k1"]), "k1", NONE_FOLDED)).toBeNull();
  });
});

describe("replayAfterRemoval with folded groups", () => {
  it("passes over the replays of a folded group, to the next one that shows", () => {
    expect(replayAfterRemoval(SHELF, new Set(["r1"]), "r1", new Set(["kept"]))).toBe("j1");
    expect(replayAfterRemoval(SHELF, new Set(["j1"]), "j1", new Set(["kept"]))).toBe("r1");
  });

  it("goes nowhere when only folded groups are left", () => {
    expect(replayAfterRemoval(SHELF, new Set(["r1"]), "r1", new Set(["kept", "recent"]))).toBeNull();
  });
});

describe("foldedAfterChange", () => {
  const folded: ReadonlySet<ShelfKind> = new Set(["kept", "recent"]);

  it("opens a folded group that got a replay, so the new one is seen, and leaves the other groups folded", () => {
    const after = [...SHELF, entry("k3", "kept")];
    expect([...foldedAfterChange(folded, SHELF, after)]).toEqual(["recent"]);
  });

  it("keeps the groups folded when replays only went", () => {
    expect(foldedAfterChange(folded, SHELF, SHELF.slice(0, 2))).toBe(folded);
  });

  it("keeps the groups folded when the same replays are on the shelf again", () => {
    expect(foldedAfterChange(folded, SHELF, [...SHELF].toReversed())).toBe(folded);
  });
});
