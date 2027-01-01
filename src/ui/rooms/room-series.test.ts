import { describe, expect, it } from "vitest";
import { OWN_HILLS } from "../../game/hill-choice";
import {
  competitionsOf,
  hillLabelOf,
  leavingLosesJumps,
  lobbyHillsValue,
  nextHillTitleOf,
  seriesHillTitleOf,
} from "./room-model";
import { settleSubview } from "./room-navigation";
import { cupRows, winnersOf } from "./room-results";
import { stageBottom } from "./room-screen";
import { playerOf, viewOf } from "./test-support/views";

const [first = "", second = "", third = ""] = OWN_HILLS.map((hill) => hill.id);
const three = { hillIds: [first, second, third], hillId: first };
const one = { hillIds: [first], hillId: first };

const p = (id: string, name: string, extra: Parameters<typeof playerOf>[0] = {}) =>
  playerOf({ id, name, own: false, host: false, ...extra });

/** "2 z 3" as a title holds it: with spaces that do not break. */
const counter = (at: number, of: number): string => [at, "z", of].join(String.fromCodePoint(160));

describe("where a competition of several hills is", () => {
  it("names the hill alone in a room of one hill, and with its number among several", () => {
    expect(competitionsOf(viewOf(one))).toBe(1);
    expect(seriesHillTitleOf(viewOf({ ...one, phase: "round", round: 2 }))).toBe(hillLabelOf(first));
    const onSecond = viewOf({ ...three, hillId: second, phase: "round", round: 3 });
    expect(seriesHillTitleOf(onSecond)).toBe(`${hillLabelOf(second)}, ${counter(2, 3)}`);
  });

  it("counts a doubled series twice", () => {
    const doubled = viewOf({ ...one, doubleCup: true, phase: "between", round: 2 });
    expect(competitionsOf(doubled)).toBe(2);
    expect(nextHillTitleOf(doubled)).toBe(`${hillLabelOf(first)}, ${counter(2, 2)}`);
  });

  it("names the next hill only in the break after a hill", () => {
    expect(nextHillTitleOf(viewOf({ ...three, phase: "between", round: 2 }))).toBe(
      `${hillLabelOf(second)}, ${counter(2, 3)}`,
    );
    expect(nextHillTitleOf(viewOf({ ...three, phase: "between", round: 1 }))).toBeNull();
    expect(nextHillTitleOf(viewOf({ ...three, phase: "round", round: 2 }))).toBeNull();
    expect(nextHillTitleOf(viewOf({ ...three, phase: "finished", round: 6 }))).toBeNull();
    expect(nextHillTitleOf(viewOf({ ...one, phase: "between", round: 1 }))).toBeNull();
  });

  it("shows the lobby the one hill, or how many competitions there are", () => {
    expect(lobbyHillsValue(viewOf(one))).toBe(hillLabelOf(first));
    expect(lobbyHillsValue(viewOf(three))).toBe("3 konkursy");
    expect(lobbyHillsValue(viewOf({ ...one, doubleCup: true }))).toBe("2 konkursy");
  });
});

const leaving = (phase: "lobby" | "round" | "between" | "finished", round: number, joinsFromRound: number) =>
  leavingLosesJumps(viewOf({ phase, round, players: [playerOf({ id: "me", own: true, joinsFromRound })] }));

describe("what leaving takes from the results", () => {
  it("warns a player who takes part while the contest goes on, between hills too", () => {
    expect(leaving("round", 1, 1)).toBe(true);
    expect(leaving("between", 2, 1)).toBe(true);
  });

  it("does not warn one who does not jump yet, nor before or after the contest", () => {
    expect(leaving("round", 2, 3)).toBe(false);
    expect(leaving("between", 2, 3)).toBe(false);
    expect(leaving("lobby", 0, 1)).toBe(false);
    expect(leaving("finished", 2, 1)).toBe(false);
  });
});

describe("the cup classification of a room", () => {
  const view = viewOf({
    ...three,
    hillId: third,
    phase: "finished",
    round: 6,
    players: [
      p("late", "Late", { cupPlace: null, cupPoints: 0, lastCupPoints: 0, place: null }),
      p("b", "Bo", { cupPlace: 2, cupPoints: 180, lastCupPoints: 100, place: 1 }),
      p("a", "Ala", { cupPlace: 1, cupPoints: 260, lastCupPoints: 80, place: 2, own: true }),
    ],
  });

  it("orders by the cup place, with the points added by the last hill and the total", () => {
    expect(cupRows(view).map((row) => [row.place, row.name, row.cells[0], row.totalText])).toEqual([
      [1, "Ala", { kind: "points", text: "+80" }, "260"],
      [2, "Bo", { kind: "points", text: "+100" }, "180"],
      [null, "Late", { kind: "points", text: "0" }, "0"],
    ]);
  });

  it("names the winner of the cup, not of the last hill", () => {
    expect(winnersOf(view)).toEqual(["Ala"]);
    expect(stageBottom(view, { rows: [], jumping: [], late: [] }, null, false)).toEqual({
      name: "Wygrywa",
      value: "Ala",
    });
  });

  it("says in the break after a hill that the next hill comes", () => {
    const between = viewOf({ ...three, phase: "between", round: 2 });
    expect(stageBottom(between, { rows: [], jumping: [], late: [] }, "40 s", false)).toEqual({
      name: "Następna skocznia",
      value: "40 s",
    });
  });
});

describe("the screen where the hills are chosen", () => {
  const leading = viewOf({ hostId: "me" });

  it("stays while the leader is in the lobby", () => {
    expect(settleSubview(leading, leading, { kind: "hills" })).toEqual({ kind: "hills" });
  });

  it("closes when the lead passes or a round starts", () => {
    const passed = viewOf({ hostId: "one" });
    expect(settleSubview(leading, passed, { kind: "hills" })).toEqual({ kind: "room" });
    const started = viewOf({ hostId: "me", phase: "round", round: 1 });
    expect(settleSubview(leading, started, { kind: "hills" })).toEqual({ kind: "room" });
  });
});
