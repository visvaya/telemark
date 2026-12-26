import { describe, expect, it } from "vitest";
import {
  boardRows,
  contestJumpHud,
  neededDistanceM,
  neededToLead,
  placeBeforeJump,
  resultAfterJump,
  teamBoardRows,
} from "./competition-board";
import {
  DEFAULT_COMPETITION_SETTINGS,
  startTeamCompetition,
  competitionReducer,
  currentJumper,
  startCompetition,
  type CompetitionSettings,
  type CompetitionState,
} from "./competition";

const settings: CompetitionSettings = {
  ...DEFAULT_COMPETITION_SETTINGS,
  players: [true, true, false, false, false, false, false, false],
};
const scored = (s: CompetitionState, points: number, distanceM = 100) =>
  competitionReducer(s, { type: "scored", score: { distanceM, points, fell: false } });
const fresh = () => startCompetition(settings, 7);

describe("the board's rows", () => {
  it("list everybody in start order with no place before the first jump", () => {
    const s = fresh();
    const rows = boardRows(s);
    expect(rows.map((r) => r.competitor)).toEqual(s.startOrder);
    expect(rows.every((r) => r.place === null && r.totalPoints === null)).toBe(true);
    expect(rows.map((r) => r.startNumber)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("keep each competitor's start number through both rounds, as the first round's start list gives it", () => {
    let s = fresh();
    const numberOf = (c: number) => s.startOrder.indexOf(c) + 1;
    while (s.round === 1) s = scored(s, 40 + (currentJumper(s) ?? 0));
    s = scored(s, 70);
    expect(s.round).toBe(2);
    for (const row of boardRows(s)) expect(row.startNumber).toBe(numberOf(row.competitor));
  });

  it("put those who jumped first, by total with shared places, the rest below in start order", () => {
    let s = fresh();
    s = scored(s, 50);
    s = scored(s, 80);
    s = scored(s, 50);
    const rows = boardRows(s);
    expect(rows.map((r) => r.place)).toEqual([1, 2, 2, null, null, null]);
    expect(rows[0]?.competitor).toBe(s.startOrder[1]);
    expect(rows.slice(1, 3).map((r) => r.competitor)).toEqual([s.startOrder[0], s.startOrder[2]]);
    expect(rows.slice(3).map((r) => r.competitor)).toEqual(s.startOrder.slice(3));
    expect(rows[0]?.totalPoints).toBe(80);
    expect(rows[3]?.scores).toEqual([null, null]);
  });

  it("rank a disqualified jump under fis with its 0 points and a place", () => {
    let s = startCompetition({ ...settings, disqualification: "fis" }, 7);
    const first = currentJumper(s) ?? -1;
    s = competitionReducer(s, { type: "scored", score: { distanceM: 0, points: -120, fell: true } });
    const second = currentJumper(s) ?? -1;
    s = scored(s, 80);
    const rows = boardRows(s);
    expect(rows.find((r) => r.competitor === first)).toMatchObject({ place: 2, totalPoints: 0 });
    expect(rows.find((r) => r.competitor === second)).toMatchObject({ place: 1, totalPoints: 80 });
    expect(rows.slice(2).every((r) => r.place === null && r.totalPoints === null)).toBe(true);
  });
});

describe("points needed to lead", () => {
  it("are nothing before anybody jumped", () => {
    const s = fresh();
    expect(neededToLead(s, currentJumper(s) ?? -1)).toBeNull();
  });

  it("are the leader's total in the first round", () => {
    let s = scored(fresh(), 114.9);
    s = scored(s, 60);
    expect(neededToLead(s, currentJumper(s) ?? -1)).toBe(114.9);
  });

  it("are the leader's total less the jumper's own in the second round, nothing for the leader", () => {
    let s = fresh();
    [100, 70.3, 50, 40, 30, 20].forEach((p) => {
      s = scored(s, p);
    });
    expect(s.round).toBe(2);
    const first = currentJumper(s) ?? -1;
    expect(neededToLead(s, first)).toBe(80);
    expect(neededToLead(s, s.startOrder[1] ?? -1)).toBe(29.7);
    expect(neededToLead(s, s.startOrder[0] ?? -1)).toBeNull();
  });

  it("are counted to the hundredth, as the totals are", () => {
    let s = scored(fresh(), Math.fround(114.93));
    s = scored(s, Math.fround(60.01));
    expect(neededToLead(s, currentJumper(s) ?? -1)).toBe(114.93);
    expect(resultAfterJump({ totalBeforePoints: 60.01, otherTotalsPoints: [114.93] }, Math.fround(54.91))).toEqual({
      totalPoints: 114.92,
      place: 2,
    });
  });

  it("are nothing when the leader has no points above zero", () => {
    let s = scored(fresh(), -41.5);
    expect(neededToLead(s, currentJumper(s) ?? -1)).toBeNull();
    s = scored(s, 0);
    expect(neededToLead(s, currentJumper(s) ?? -1)).toBeNull();
  });
});

describe("the distance needed", () => {
  it("inverts the points of a jump with 57 style points, in whole metres", () => {
    expect(neededDistanceM(114.9, 105)).toBe(104);
    expect(neededDistanceM(156.4, 105)).toBe(127);
    expect(neededDistanceM(122.0, 70)).toBe(73);
    expect(neededDistanceM(29.5, 70)).toBe(26);
    expect(neededDistanceM(97.0, 70)).toBe(60);
  });

  it("uses the factor of the big hills from K 145 and never goes below zero", () => {
    expect(neededDistanceM(177, 145)).toBe(145);
    expect(neededDistanceM(178.2, 145)).toBe(146);
    expect(neededDistanceM(57, 90)).toBe(60);
    expect(neededDistanceM(1, 20)).toBe(0);
  });
});

describe("a team competition on the board and in the jump view", () => {
  const start = startTeamCompetition(DEFAULT_COMPETITION_SETTINGS.team, "original", 1);

  /** `count` jumps, each worth its place in the start list: 1, 2, 3 and so on points. */
  const jumped = (count: number) =>
    Array.from({ length: count }, (_v, i) => i).reduce(
      (s, i) => competitionReducer(s, { type: "scored", score: { distanceM: 90, points: i + 1, fell: false } }),
      start,
    );

  it("lists every team before its first jump, in the drawn order, with its jumpers in member order", () => {
    const blocks = teamBoardRows(start);
    expect(blocks.map((b) => b.slot)).toEqual(start.team?.teams.map((t) => t.slot));
    expect(blocks.map((b) => [b.place, b.totalPoints])).toEqual(Array.from({ length: 4 }, () => [null, null]));
    expect(blocks[0]?.members.map((m) => m.competitor)).toEqual(start.team?.teams[0]?.members);
    expect(blocks[0]?.members.map((m) => m.startNumber)).toEqual([1, 5, 9, 13]);
  });

  it("orders the teams by their totals and adds up each jumper", () => {
    const state = jumped(5);
    const blocks = teamBoardRows(state);
    // The first drawn team has jumped twice (1 and 5 points), the others once (2, 3, 4).
    expect(blocks.map((b) => [b.place, b.totalPoints])).toEqual([
      [1, 6],
      [2, 4],
      [3, 3],
      [4, 2],
    ]);
    expect(blocks[0]?.members.map((m) => m.totalPoints)).toEqual([1, 5, null, null]);
    expect(blocks[0]?.members.every((m) => m.place === null)).toBe(true);
  });

  it("gives the jump view the team's total, and what it needs from the leading team", () => {
    const state = jumped(5);
    const jumper = currentJumper(state) ?? -1;
    const hud = contestJumpHud(state, jumper, 105);
    expect(hud.totalBeforePoints).toBe(2);
    expect(hud.neededPoints).toBe(4);
    expect([...hud.otherTotalsPoints].toSorted((a, b) => a - b)).toEqual([3, 4, 6]);
    expect(placeBeforeJump(state, jumper)).toBe(4);
  });
});

describe("the jump view's competition values", () => {
  it("give the needed points and distance, the total so far and the others' totals", () => {
    let s = fresh();
    [100, 70.3, 50, 40, 30, 20].forEach((p, i) => {
      s = scored(s, p, 90 + i);
    });
    const jumper = s.startOrder[1] ?? -1;
    const hud = contestJumpHud(s, jumper, 105);
    expect(hud.neededPoints).toBe(29.7);
    expect(hud.neededDistanceM).toBe(neededDistanceM(29.7, 105));
    expect(hud.totalBeforePoints).toBe(70.3);
    expect(hud.firstDistanceM).toBe(91);
    expect(hud.otherTotalsPoints.toSorted((a, b) => b - a)).toEqual([100, 50, 40, 30, 20]);
  });

  it("give no needed values or first distance for the first jump", () => {
    const s = fresh();
    const hud = contestJumpHud(s, currentJumper(s) ?? -1, 105);
    expect(hud.neededPoints).toBeNull();
    expect(hud.neededDistanceM).toBeNull();
    expect(hud.firstDistanceM).toBeNull();
    expect(hud.otherTotalsPoints).toEqual([]);
  });

  it("tell the total and the place after the jump, ties sharing a place", () => {
    const hud = { totalBeforePoints: 20.1, otherTotalsPoints: [100, 50.4, 30] };
    expect(resultAfterJump(hud, 30.3)).toEqual({ totalPoints: 50.4, place: 2 });
    expect(resultAfterJump(hud, 90)).toEqual({ totalPoints: 110.1, place: 1 });
    expect(resultAfterJump({ totalBeforePoints: 0, otherTotalsPoints: [] }, -41.5)).toEqual({
      totalPoints: -41.5,
      place: 1,
    });
  });
});
