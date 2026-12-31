import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, currentJumper, type CompetitionSettings, type JumpScore } from "./competition";
import { competitionOf, startRun, withScore, type CompetitionRun } from "./competition-run";
import { keptOf, runOfKept, type SavedContest } from "./contest-save";
import { OWN_HILLS, type HillChoice } from "./hill-choice";
import { RIVALS } from "./competition-rivals";
import { competitorName } from "../ui/competition-names";
import {
  DEFAULT_TURNS_SETUP,
  isKnownTurns,
  TURNS_PLAYER_COUNT,
  parseTurnsSetup,
  turnsCanStart,
  turnsCompetitionSettings,
  turnsHill,
  turnsPlayerCount,
  turnsResult,
  turnsStageOf,
} from "./turns";

const hills = OWN_HILLS;
const firstHill = hills[0];
const secondHill = hills[1];
if (firstHill === undefined || secondHill === undefined) throw new Error("two own hills expected");
const first: HillChoice = firstHill;
const second: HillChoice = secondHill;

const seeds = () => {
  let n = 0;
  return () => ++n;
};

const players = (...slots: number[]): boolean[] =>
  Array.from({ length: TURNS_PLAYER_COUNT }, (_value, slot) => slots.includes(slot));

const score = (points: number, distanceM = 90): JumpScore => ({ distanceM, points, fell: false });

/** A finished run of turns with `count` players, each jump scoring `pointsFor` that competitor. */
function finishedRun(
  settings: CompetitionSettings,
  count: number,
  pointsFor: (competitor: number) => number,
): CompetitionRun {
  const run = startRun([first], settings, 7, seeds(), "dsj2");
  if (run === null) throw new Error("no run");
  let current = run;
  for (;;) {
    const state = competitionOf(current);
    if (state.finished) return current;
    const jumper = currentJumper(state);
    if (jumper === null) throw new Error("no jumper");
    current = withScore(current, score(pointsFor(jumper % count)));
  }
}

describe("the setup of turns on one device", () => {
  it("starts with two of eight ticked and reads an older setup as that default", () => {
    expect(DEFAULT_TURNS_SETUP.players.filter(Boolean)).toHaveLength(2);
    expect(DEFAULT_TURNS_SETUP.hillId).toBeNull();
    expect(parseTurnsSetup(undefined)).toEqual(DEFAULT_TURNS_SETUP);
    expect(parseTurnsSetup({})).toEqual(DEFAULT_TURNS_SETUP);
    expect(parseTurnsSetup({ players: "x", hillId: 7 })).toEqual(DEFAULT_TURNS_SETUP);
    expect(parseTurnsSetup({ players: [true, "yes", false], hillId: "own-3" })).toEqual({
      players: [true, true, false, false, false, false, false, false],
      hillId: "own-3",
    });
    expect(parseTurnsSetup({ hillId: "x".repeat(65) }).hillId).toBeNull();
  });

  it("cannot start with one player ticked, and can with eight", () => {
    const one = { players: players(3), hillId: null };
    expect(turnsPlayerCount(one)).toBe(1);
    expect(turnsCanStart(one)).toBe(false);
    const eight = { players: players(0, 1, 2, 3, 4, 5, 6, 7), hillId: null };
    expect(turnsPlayerCount(eight)).toBe(8);
    expect(turnsCanStart(eight)).toBe(true);
    expect(turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, eight.players, first.id).players).toEqual(
      players(0, 1, 2, 3, 4, 5, 6, 7),
    );
  });

  it("keeps its checked players and hill out of the individual competition's choices", () => {
    const base: CompetitionSettings = {
      ...DEFAULT_COMPETITION_SETTINGS,
      hillIds: [first.id],
      players: players(0),
      playerDetails: [{ name: "Ala" }, {}, {}, {}, {}, {}, {}, {}],
      disqualification: "fis",
      rivalLanding: "improved",
    };
    const setup = { players: players(0, 2, 4, 6), hillId: second.id };
    const settings = turnsCompetitionSettings(base, setup.players, second.id);
    expect(settings).toMatchObject({
      kind: "individual",
      hillIds: [second.id],
      doubleCup: false,
      players: players(0, 2, 4, 6),
      watchCpu: false,
      disqualification: "fis",
      rivalLanding: "improved",
      turns: true,
    });
    expect(settings.cpus.every((cpu) => !cpu.on)).toBe(true);
    expect(settings.playerDetails[0]?.name).toBe("Ala");
    expect(base.hillIds).toEqual([first.id]);
    expect(base.players).toEqual(players(0));
    expect(base.turns).toBeUndefined();
  });

  it("starts every one of eight players and no rival", () => {
    const settings = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, players(0, 1, 2, 3, 4, 5, 6, 7), first.id);
    const run = startRun([first], settings, 11, seeds(), "centimetre");
    expect(run?.cup.entrants).toHaveLength(8);
    expect(run?.cup.entrants.every((entrant) => entrant.kind === "player")).toBe(true);
    expect(run?.cup.schedule).toEqual([first.id]);
  });

  it("uses the remembered hill when the device has it, else the first of the list", () => {
    expect(turnsHill({ players: players(0, 1), hillId: second.id }, hills)?.id).toBe(second.id);
    expect(turnsHill({ players: players(0, 1), hillId: "original-99" }, [first, second])?.id).toBe(first.id);
    expect(turnsHill({ players: players(0, 1), hillId: null }, hills)?.id).toBe(first.id);
  });
});

describe("the end of a contest of turns", () => {
  const two = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, players(0, 1), first.id);

  it("gives every equal first place to all who share it", () => {
    const run = finishedRun(two, 2, () => 100);
    const { rows, winners, longest } = turnsResult(competitionOf(run));
    expect(rows.map((row) => row.place)).toEqual([1, 1]);
    expect(winners).toHaveLength(2);
    expect(new Set(winners.map((row) => row.competitor)).size).toBe(2);
    expect(longest).toEqual({ distanceM: 90, competitor: rows[0]?.competitor });
  });

  it("keeps two players of one name apart in the rows and in the winners", () => {
    const named: CompetitionSettings = {
      ...two,
      playerDetails: [{ name: "Ala" }, { name: "Ala" }, {}, {}, {}, {}, {}, {}],
    };
    const run = finishedRun(named, 2, () => 80);
    const state = competitionOf(run);
    const { rows, winners } = turnsResult(state);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.competitor)).size).toBe(2);
    expect(winners).toHaveLength(2);
    const names = rows.map((row) => competitorName({ kind: "player", slot: row.competitor }, RIVALS, named));
    expect(names).toEqual(["Ala", "Ala"]);
  });

  it("has no longest jump and gives everyone first place when everybody is disqualified", () => {
    const fis: CompetitionSettings = { ...two, disqualification: "fis" };
    const run = startRun([first], fis, 9, seeds(), "centimetre");
    if (run === null) throw new Error("no run");
    let current = run;
    for (;;) {
      const state = competitionOf(current);
      if (state.finished) break;
      current = withScore(current, { distanceM: 0, points: 0, fell: false });
    }
    const { rows, winners, longest } = turnsResult(competitionOf(current));
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.totalPoints === 0)).toBe(true);
    expect(winners).toHaveLength(2);
    expect(longest).toBeNull();
  });

  it("tells the turn, the board between rounds and the result apart", () => {
    let run = startRun([first], two, 3, seeds(), "centimetre");
    if (run === null) throw new Error("no run");
    expect(turnsStageOf(run)).toBe("turn");
    run = withScore(run, score(50));
    expect(turnsStageOf(run)).toBe("turn");
    run = withScore(run, score(40));
    expect(turnsStageOf(run)).toBe("board");
    run = withScore(run, score(10));
    expect(turnsStageOf(run)).toBe("turn");
    run = withScore(run, score(20));
    expect(competitionOf(run).finished).toBe(true);
    expect(turnsStageOf(run)).toBe("result");
  });

  it("cannot resume a saved contest of turns whose hill is gone", () => {
    const run = startRun([first], two, 5, seeds(), "centimetre");
    if (run === null) throw new Error("no run");
    const saved = keptOf(run, "board");
    expect(runOfKept(saved, [first])).not.toBeNull();
    expect(runOfKept(saved, [second])).toBeNull();
  });
});

describe("the game of turns a window knows", () => {
  const settings = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, players(0, 1), first.id);
  /** The game drawn from `seed` after `jumps` jumps, each of the given points. */
  const gameAfter = (seed: number, jumps: number, points = 100): SavedContest => {
    let run = startRun([first], settings, seed, seeds(), "dsj2");
    if (run === null) throw new Error("no run");
    for (let jump = 0; jump < jumps; jump++) run = withScore({ ...run, roundStarted: true }, score(points));
    return keptOf(run, "board");
  };

  it("is the game drawn from the same seed, told apart from one that looks the same", () => {
    const mine = gameAfter(7, 0);
    const another = { ...mine, drawSeed: 8 };
    expect(isKnownTurns(mine, mine)).toBe(true);
    expect(isKnownTurns(another, mine)).toBe(false);
    expect(isKnownTurns(null, mine)).toBe(false);
  });

  it("holds no jump the window has not seen", () => {
    expect(isKnownTurns(gameAfter(7, 1), gameAfter(7, 2))).toBe(true);
    expect(isKnownTurns(gameAfter(7, 2), gameAfter(7, 1))).toBe(false);
    expect(isKnownTurns(gameAfter(7, 4), gameAfter(7, 3))).toBe(false);
    expect(isKnownTurns(gameAfter(7, 4), gameAfter(7, 4))).toBe(true);
    expect(isKnownTurns(gameAfter(7, 2, 90), gameAfter(7, 2, 100))).toBe(false);
  });

  it("is none when neither was kept with a seed", () => {
    const older = { ...gameAfter(7, 0), drawSeed: null };
    expect(isKnownTurns(older, older)).toBe(false);
  });
});
