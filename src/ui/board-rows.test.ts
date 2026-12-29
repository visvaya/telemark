import { describe, expect, it } from "vitest";
import { boardSlice } from "./board-rows";

/** How many rows a long table keeps at its top. */
const BOARD_TOP_ROWS = 8;

const rows = (count: number) => Array.from({ length: count }, (_v, index) => index);
const shown = (slice: ReturnType<typeof boardSlice<number>>) =>
  slice.items.map((item) => (item.kind === "row" ? item.row : "..."));

describe("the rows of a long table", () => {
  it("shows a short table whole, with nothing to expand", () => {
    const slice = boardSlice(rows(BOARD_TOP_ROWS), () => false, false);
    expect(shown(slice)).toEqual(rows(BOARD_TOP_ROWS));
    expect(slice.canExpand).toBe(false);
  });

  it("keeps the best eight, the player's places and the last, marking the skipped places", () => {
    const players = new Set([1, 11]);
    const slice = boardSlice(rows(23), (row) => players.has(row), false);
    expect(shown(slice)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, "...", 11, "...", 22]);
    expect(slice.canExpand).toBe(true);
  });

  it("leaves no mark after the last place when it is the player's own", () => {
    const players = new Set([11, 15]);
    const slice = boardSlice(rows(16), (row) => players.has(row), false);
    expect(shown(slice)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, "...", 11, "...", 15]);
  });

  it("shows a table where every row left out is a player's whole, and the whole table on request", () => {
    const all = boardSlice(rows(12), () => true, false);
    expect(shown(all)).toEqual(rows(12));
    expect(all.canExpand).toBe(false);
    const whole = boardSlice(rows(23), (row) => row === 11, true);
    expect(shown(whole)).toEqual(rows(23));
    expect(whole.canExpand).toBe(true);
  });

  it("adds no mark when the last place fills the gap", () => {
    const slice = boardSlice(rows(BOARD_TOP_ROWS + 1), () => false, false);
    expect(shown(slice)).toEqual(rows(BOARD_TOP_ROWS + 1));
    expect(slice.canExpand).toBe(false);
  });
});
