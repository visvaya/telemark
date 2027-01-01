import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMPETITION_SETTINGS,
  MAX_CHOSEN_HILL_COUNT,
  MAX_HILL_ID_CHARS,
  currentJumper,
  openTeamCompetition,
  type CompetitionSettings,
  type JumpScore,
} from "./competition";
import {
  competitionOf,
  roundJustEnded,
  startRun,
  withNextCompetition,
  withNextRound,
  withScore,
  type CompetitionRun,
} from "./competition-run";
import { isSameContest, keptOf, parseSavedContest, runOfKept, type SavedContest } from "./contest-save";
import { competitionCupPoints, cupPhase, cupReducer } from "./cup";
import { OWN_HILLS, type HillChoice } from "./hill-choice";
import { DEFAULT_OUTFIT } from "./outfit";
import { DEFAULT_TEAM_SETTINGS, teamsWithMemberName, teamsWithDetail } from "./team-competition";

const seeds = () => {
  let n = 0;
  return () => ++n;
};

/** A jump's score from its number: some falls, some disqualified, points of every size. */
function scoreOf(n: number): JumpScore {
  if (n % 7 === 3) return { distanceM: 0, points: -12.5, fell: false };
  // Measured to the centimetre, in single precision as the simulation keeps it.
  return { distanceM: Math.fround(80.37 + (n % 11) * 1.5), points: 40 + ((n * 13) % 50) + 0.5, fell: n % 5 === 0 };
}

/**
 * Every state a run goes through, as kept: the start, after each jump, between rounds, the standings, the next
 * competition, the end.
 */
function keptStates(hills: readonly HillChoice[], settings: CompetitionSettings): SavedContest[] {
  let run: CompetitionRun | null = startRun(hills, settings, 4321, seeds(), "dsj2");
  if (run === null) throw new Error("no run");
  const out: SavedContest[] = [keptOf(run, "board")];
  let n = 0;
  for (let guard = 0; guard < 500; guard++) {
    const phase = cupPhase(run.cup);
    if (phase === "over") {
      if (hills.length > 1) out.push(keptOf(run, "end"));
      return out;
    }
    if (phase === "standings") {
      out.push(keptOf(run, "standings"));
      run = withNextCompetition(run, 99 + n, seeds());
    } else if (roundJustEnded(run)) run = withNextRound(run);
    else run = withScore(run, scoreOf(n++));
    out.push(keptOf(run, "board"));
  }
  throw new Error("the run did not end");
}

const inside = (o: unknown, key: string | number): unknown =>
  typeof o === "object" && o !== null ? Reflect.get(o, key) : undefined;

const json = <T>(v: T): T => structuredClone(v);

type Change = readonly [path: readonly (string | number)[], value: unknown];

/** A saved competition as JSON with a value at each path changed. */
function withChanges(base: SavedContest, changes: readonly Change[]): unknown {
  const copy: unknown = json(base);
  for (const [path, value] of changes) {
    const at = path.slice(0, -1).reduce(inside, copy);
    const last = path.at(-1);
    if (typeof at === "object" && at !== null && last !== undefined) Reflect.set(at, last, value);
  }
  return copy;
}

const [first, second] = OWN_HILLS;
const players: CompetitionSettings = {
  ...DEFAULT_COMPETITION_SETTINGS,
  players: [true, false, true, false, false, false, false, false],
};
const fis: CompetitionSettings = {
  ...players,
  disqualification: "fis",
  rivalLanding: "improved",
  cpus: players.cpus.map((c) => ({ ...c, level: 5 })),
};

describe.runIf(first && second)("a kept competition", () => {
  if (!first || !second) return;
  const single = keptStates([first], players);
  const cup = keptStates([first, second], players);
  const cupFis = keptStates([second, first, second], fis);
  const all = [...single, ...cup, ...cupFis];
  // Halfway through the first round of the first competition.
  const sample = cup.find((c) => c.cup.competition.round === 1 && c.cup.competition.position > 1);
  if (sample === undefined) throw new Error("no states");

  it("reads back every state of real runs, through JSON, as it was", () => {
    expect(single.length).toBeGreaterThan(10);
    expect(cup.some((c) => c.place === "standings")).toBe(true);
    expect(cup.at(-1)?.place).toBe("end");
    expect(cupFis.some((c) => !c.roundStarted)).toBe(true);
    for (const state of all) expect(parseSavedContest(json(state))).toEqual(json(state));
  });

  it("goes on as a run on the hills of its schedule, and not without one of them", () => {
    const run = runOfKept(sample, [second, first]);
    expect(run?.hill.id).toBe(sample.cup.schedule[sample.cup.index]);
    expect(run?.hills.map((h) => h.id)).toEqual(sample.cup.schedule);
    expect(run !== null && currentJumper(competitionOf(run))).toBe(currentJumper(sample.cup.competition));
    expect(runOfKept(sample, [first])).toBeNull();
  });

  /** The sample as JSON with one change at a path. */
  const changed = (path: Change[0], value: unknown): unknown => withChanges(sample, [[path, value]]);

  it("keeps the lots, and ranks ties in entrant order in a cup kept before lots were drawn", () => {
    const reversed = sample.cup.entrants.map((_e, i, list) => list.length - 1 - i);
    expect(parseSavedContest(changed(["cup", "lots"], reversed))?.cup.lots).toEqual(reversed);
    const older = parseSavedContest(changed(["cup", "lots"], undefined));
    expect(older?.cup.lots).toEqual(sample.cup.entrants.map((_e, i) => i));
  });

  it("reads a competition kept before the landing of computer jumpers could be chosen as one with the original's", () => {
    expect(sample.settings.rivalLanding).toBe("original");
    const improved = parseSavedContest(changed(["settings", "rivalLanding"], "improved"));
    expect(improved?.settings.rivalLanding).toBe("improved");
    expect(parseSavedContest(changed(["settings", "rivalLanding"], undefined))).toEqual(json(sample));
  });

  it("keeps the seed of a watched computer jump, and reads a competition kept before there was one", () => {
    expect(parseSavedContest(changed(["rivalSeed"], 0xffffffff))?.rivalSeed).toBe(0xffffffff);
    expect(parseSavedContest(changed(["rivalSeed"], undefined))?.rivalSeed).toBeNull();
    for (const bad of [-1, 0.5, 2 ** 32, "7"]) expect(parseSavedContest(changed(["rivalSeed"], bad))).toBeNull();
  });

  const threePlayers: CompetitionSettings = {
    ...players,
    players: [true, true, true, false, false, false, false, false],
    cpus: players.cpus.map((c) => ({ ...c, on: false })),
    watchCpu: true,
    disqualification: "fis",
  };

  /**
   * A save as the released version wrote it under fis: the disqualified jump keeps its penalty points and its
   * jumper is left out of the second round's order.
   */
  function legacyFis(
    hills: readonly HillChoice[],
    stage: "running" | "between" | "finished" | "allOut",
  ): { old: SavedContest; out: number; others: readonly [number, number] } {
    const original = { ...threePlayers, disqualification: "original" as const };
    const started = startRun(hills, original, 4321, seeds(), "dsj2");
    if (started === null) throw new Error("no run");
    let run = started;
    const [a, b, c] = competitionOf(run).startOrder;
    if (a === undefined || b === undefined || c === undefined) throw new Error("no jumpers");
    const disqualified: JumpScore = { distanceM: 0, points: -120, fell: false };
    const firstScores: Record<number, JumpScore> =
      stage === "allOut"
        ? { [a]: disqualified, [b]: disqualified, [c]: disqualified }
        : {
            [a]: disqualified,
            [b]: { distanceM: 90, points: 100, fell: false },
            [c]: { distanceM: 80, points: 80, fell: false },
          };
    while (competitionOf(run).round === 1 && !competitionOf(run).finished) {
      const jumper = currentJumper(competitionOf(run));
      const score = jumper === null ? undefined : firstScores[jumper];
      if (score === undefined) throw new Error("no score");
      run = withScore(run, score);
    }
    const state = competitionOf(run);
    const firstRoundScores = state.scores[0] ?? [];
    const emptySecond = state.scores[1]?.map(() => null);
    if (emptySecond === undefined) throw new Error("no second round");
    if (stage === "allOut") {
      const oldState = {
        ...state,
        disqualification: "fis" as const,
        round: 1,
        order: state.startOrder,
        position: state.startOrder.length,
        scores: [firstRoundScores, emptySecond],
        finished: true,
      };
      return {
        old: {
          ...keptOf(run, "board"),
          settings: threePlayers,
          cup: { ...run.cup, competition: oldState, points: [oldState.competitors.map(() => 0)] },
          roundStarted: true,
          place: "board",
        },
        out: a,
        others: [b, c],
      };
    }
    const secondRoundScores = emptySecond.map((_s, i) => {
      if (stage === "between") return null;
      if (i === c) return { distanceM: 90, points: 90, fell: false };
      if (stage === "finished" && i === b) return { distanceM: 90, points: 60, fell: false };
      return null;
    });
    const order = [c, b];
    const position = stage === "running" ? 1 : stage === "between" ? 0 : order.length;
    const oldState = {
      ...state,
      disqualification: "fis" as const,
      order,
      position,
      scores: [firstRoundScores, secondRoundScores],
      finished: stage === "finished",
    };
    const points =
      stage === "finished" ? [oldState.competitors.map((_x, i) => (i === a ? 0 : i === b ? 80 : 100))] : [];
    return {
      old: {
        ...keptOf(run, "board"),
        settings: threePlayers,
        cup: { ...run.cup, competition: oldState, points },
        roundStarted: stage !== "between",
        place: "board",
      },
      out: a,
      others: [b, c],
    };
  }

  it("loads and finishes a competition or cup saved with the fis rule and a jumper already out in the second round", () => {
    for (const hills of [[first], [first, second]]) {
      const { old, out } = legacyFis(hills, "running");
      const read = parseSavedContest(json(old));
      expect(read).not.toBeNull();
      let run = runOfKept(read ?? old, [first, second]);
      if (run === null) throw new Error("not read");
      const state = competitionOf(run);
      expect(state.order).toContain(out);
      expect(state.scores[0]?.[out]?.points).toBe(0);
      // A save again after going on with the jumper back in the order reads as it is.
      const again = parseSavedContest(json(keptOf(run, "board")));
      expect(again).not.toBeNull();
      while (!competitionOf(run).finished) run = withScore(run, { distanceM: 90, points: 50, fell: false });
      expect(competitionOf(run).scores[1]?.[out]?.points).toBe(50);
      expect(run.cup.points[0]?.[out]).toBeGreaterThan(0);
    }
  });

  it("puts a jumper left out back into the second round of a save between the rounds", () => {
    const { old, out } = legacyFis([first], "between");
    const read = parseSavedContest(json(old));
    expect(read).not.toBeNull();
    const run = runOfKept(read ?? old, [first, second]);
    if (run === null) throw new Error("not read");
    expect(read?.roundStarted).toBe(false);
    const order = competitionOf(run).order;
    expect(order.at(-1)).toBe(out);
    expect(order).toHaveLength(3);
  });

  it("reads a finished fis save and its cup points by place, as the fis rule now counts them", () => {
    const { old, out } = legacyFis([first], "finished");
    const read = parseSavedContest(json(old));
    expect(read).not.toBeNull();
    const run = runOfKept(read ?? old, [first, second]);
    expect(run !== null && competitionOf(run).finished).toBe(true);
    expect(read?.cup.points[0]?.[out]).toBe(60);
  });

  it("reads a first round ended with everyone out under the released fis rule", () => {
    const { old } = legacyFis([first], "allOut");
    const read = parseSavedContest(json(old));
    expect(read).not.toBeNull();
    const run = runOfKept(read ?? old, [first, second]);
    expect(run !== null && competitionOf(run).finished).toBe(true);
    expect(read?.cup.points[0]?.every((p) => p === 100)).toBe(true);
  });

  it("keeps a negative sum a fis save already scored, so that the save stays readable", () => {
    const run = startRun([first], threePlayers, 4321, seeds(), "dsj2");
    if (run === null) throw new Error("no run");
    const jumper = competitionOf(run).order[0] ?? 0;
    const kept = keptOf(withScore(run, { distanceM: 12.5, points: 10, fell: false }), "board");
    const state = kept.cup.competition;
    const scores = state.scores.map((round, i) =>
      i === 0 ? round.map((s, c) => (c === jumper && s !== null ? { ...s, points: -41.5 } : s)) : round,
    );
    const read = parseSavedContest({ ...kept, cup: { ...kept.cup, competition: { ...state, scores } } });
    expect(read?.cup.competition.scores[0]?.[jumper]?.points).toBe(-41.5);
  });

  it("ignores fields it does not know", () => {
    const extra = { ...sample, note: "x", cup: { ...sample.cup, more: [1] } };
    expect(parseSavedContest(extra)).toEqual(json(sample));
  });

  it.each([
    ["not an object", null],
    ["an array", []],
    ["a string", "contest"],
    ["no settings", changed(["settings"], undefined)],
    ["settings with seven players", changed(["settings", "players"], [true, false, false, false, false, false, false])],
    ["a level out of range", changed(["settings", "cpus", 0, "level"], 6)],
    ["an unknown rule", changed(["settings", "disqualification"], "none")],
    ["an unknown landing", changed(["settings", "rivalLanding"], "late")],
    ["an unknown place", changed(["place"], "jump")],
    ["roundStarted as a string", changed(["roundStarted"], "true")],
    ["an empty schedule", changed(["cup", "schedule"], [])],
    [
      "more competitions than a double cup over every hill the setup lets a player choose",
      changed(
        ["cup", "schedule"],
        Array.from({ length: 2 * MAX_CHOSEN_HILL_COUNT + 1 }, () => "x"),
      ),
    ],
    ["a hill id too long", changed(["cup", "schedule", 0], "x".repeat(MAX_HILL_ID_CHARS + 1))],
    ["an index past the schedule", changed(["cup", "index"], 2)],
    ["a fractional index", changed(["cup", "index"], 0.5)],
    ["a slot of 8", changed(["cup", "entrants", 0, "slot"], 8)],
    ["a form of NaN as a string", changed(["cup", "entrants", 2, "record", "form1"], "NaN")],
    ["a form beyond any drawn", changed(["cup", "entrants", 2, "record", "form1"], 1e308)],
    ["a talent far beyond the widest drawn", changed(["cup", "entrants", 2, "record", "talent2"], 5)],
    ["a level of 5 in a record", changed(["cup", "entrants", 2, "record", "level"], 5)],
    [
      "17 entrants",
      changed(
        ["cup", "entrants"],
        Array.from({ length: 17 }, () => sample.cup.entrants[0]),
      ),
    ],
    ["competitors other than the entrants", changed(["cup", "competition", "competitors", 0, "slot"], 1)],
    ["a round of 3", changed(["cup", "competition", "round"], 3)],
    ["a position past the order", changed(["cup", "competition", "position"], 99)],
    ["a negative position", changed(["cup", "competition", "position"], -1)],
    ["a duplicated order entry", changed(["cup", "competition", "order", 1], sample.cup.competition.order[0])],
    ["an order index out of range", changed(["cup", "competition", "order", 0], 6)],
    ["a short start order", changed(["cup", "competition", "startOrder"], [0])],
    ["three rounds of scores", changed(["cup", "competition", "scores", 2], [])],
    ["a short round of scores", changed(["cup", "competition", "scores", 0], [null])],
    ["finished with jumps to come", changed(["cup", "competition", "finished"], true)],
    ["a rule other than the settings'", changed(["cup", "competition", "disqualification"], "fis")],
    ["points of the wrong count", changed(["cup", "points"], [[], [], [], [], []])],
    ["lots as a string", changed(["cup", "lots"], "0,1,2,3,4,5")],
    ["lots short of an entrant", changed(["cup", "lots"], [0, 1, 2, 3, 4])],
    ["an entrant drawn twice", changed(["cup", "lots"], [0, 0, 2, 3, 4, 5])],
    ["lots of null", changed(["cup", "lots"], null)],
  ])("refuses %s", (_name, value) => {
    expect(parseSavedContest(value)).toBeNull();
  });

  it("refuses scores where the state has no jump, and missing ones where it has", () => {
    const state = sample.cup.competition;
    const jumped = state.order[0] ?? 0;
    const notYet = state.order.at(-1) ?? 0;
    const roundIndex = state.round - 1;
    expect(state.position).toBeGreaterThan(0);
    expect(parseSavedContest(changed(["cup", "competition", "scores", roundIndex, notYet], scoreOf(1)))).toBeNull();
    expect(state.round).toBe(1);
    expect(parseSavedContest(changed(["cup", "competition", "scores", 0, jumped], null))).toBeNull();
    expect(
      parseSavedContest(
        changed(["cup", "competition", "scores", roundIndex, jumped], { distanceM: 0.123, points: 1, fell: false }),
      ),
    ).toBeNull();
    expect(
      parseSavedContest(
        changed(["cup", "competition", "scores", roundIndex, jumped], { distanceM: 90, points: Infinity, fell: false }),
      ),
    ).toBeNull();
  });

  it("refuses a state between the rounds that is not at the start of the second round", () => {
    expect(parseSavedContest(changed(["roundStarted"], false))).toBeNull();
  });

  it("refuses a second round whose order does not follow from the first", () => {
    const secondStart = cup.find((c) => c.cup.competition.round === 2 && c.cup.competition.position === 0);
    if (secondStart === undefined) throw new Error("no second round");
    const order = [...secondStart.cup.competition.order];
    expect(order.length).toBeGreaterThan(1);
    expect(parseSavedContest(json(secondStart))).toEqual(json(secondStart));
    const [a, b] = order;
    const swapped = order.with(0, b ?? 0).with(1, a ?? 0);
    const state = { ...secondStart.cup.competition, order: swapped };
    expect(parseSavedContest({ ...secondStart, cup: { ...secondStart.cup, competition: state } })).toBeNull();
  });

  it("refuses a first round marked finished while jumpers are left for the second", () => {
    // The first round as it stands when the last jumper has jumped, but marked as the end of the competition.
    const between = cup.find((c) => c.cup.index === 0 && c.cup.competition.round === 2 && !c.roundStarted);
    if (between === undefined) throw new Error("no start of the second round");
    const { competition } = between.cup;
    const ended = {
      ...competition,
      round: 1,
      order: competition.startOrder,
      position: competition.startOrder.length,
      finished: true,
    };
    const whole = { ...between, roundStarted: true, place: "standings", cup: { ...between.cup, competition: ended } };
    const points = [competitionCupPoints(ended)];
    expect(parseSavedContest({ ...whole, cup: { ...whole.cup, points } })).toBeNull();
  });

  it("refuses a place the cup is not at", () => {
    const running = cup.find((c) => c.place === "board" && !c.cup.competition.finished);
    expect(parseSavedContest({ ...running, place: "standings" })).toBeNull();
    expect(parseSavedContest({ ...running, place: "end" })).toBeNull();
    const last = single.at(-1);
    expect(parseSavedContest({ ...last, place: "end" })).toBeNull();
  });

  it("refuses cup points that do not follow from the finished competition", () => {
    const standings = cup.find((c) => c.place === "standings");
    if (standings === undefined) throw new Error("no standings");
    const points = standings.cup.points.map((row) => row.map((p) => (p === 100 ? 80 : p)));
    expect(parseSavedContest({ ...standings, cup: { ...standings.cup, points } })).toBeNull();
  });

  it("never throws, whatever it is given", () => {
    const hostile: unknown[] = [
      undefined,
      0,
      Number.NaN,
      "x".repeat(10_000_000),
      { settings: { players: { length: 8 } } },
      Object.create(null),
      {
        cup: new Proxy(
          {},
          {
            get: () => {
              throw new Error("trap");
            },
          },
        ),
        settings: json(sample.settings),
      },
    ];
    for (const v of hostile) expect(parseSavedContest(v)).toBeNull();
  });
});

/** The default teams: "Gracz 1" and three computer jumpers against three teams of computer jumpers. */
const teamSettings: CompetitionSettings = { ...DEFAULT_COMPETITION_SETTINGS, kind: "team" };

const swapped = <T>(list: readonly T[], a: number, b: number): (T | undefined)[] =>
  list.map((v, i) => (i === a ? list[b] : i === b ? list[a] : v));

describe.runIf(first && second)("a kept team competition", () => {
  if (!first || !second) return;
  const fisOrder = keptStates([first], teamSettings);
  const dsj = keptStates([first], {
    ...teamSettings,
    disqualification: "fis",
    team: { ...teamSettings.team, secondRound: "original", watchCpu: true },
  });
  // Halfway through the second round.
  const sample = fisOrder.find((c) => c.cup.competition.round === 2 && c.cup.competition.position > 5);
  const team = sample?.cup.competition.team;
  const [drawnFirst, drawnSecond] = team?.teams ?? [];
  if (sample === undefined || team === undefined || drawnFirst === undefined || drawnSecond === undefined) {
    throw new Error("no states");
  }

  it("reads back every state of real runs, through JSON, as it was", () => {
    expect(team.teams).toHaveLength(4);
    expect(sample.cup.entrants).toHaveLength(16);
    for (const state of [...fisOrder, ...dsj]) expect(parseSavedContest(json(state))).toEqual(json(state));
  });

  it("goes on in the middle of either round with the jumper it left at", () => {
    for (const round of [1, 2]) {
      const kept = fisOrder.find((c) => c.cup.competition.round === round && c.cup.competition.position > 2);
      if (kept === undefined) throw new Error("no state");
      const read = parseSavedContest(json(kept));
      const run = read === null ? null : runOfKept(read, [first]);
      expect(run && currentJumper(competitionOf(run))).toBe(currentJumper(kept.cup.competition));
      expect(run && competitionOf(run).round).toBe(round);
    }
  });

  it("reads a competition kept before there were kinds as an individual one", () => {
    const run = startRun([first], players, 7, seeds(), "dsj2");
    if (run === null) throw new Error("no run");
    const kept = keptOf(run, "board");
    const { kind: _kind, team: _team, ...older } = kept.settings;
    expect(parseSavedContest(json({ ...kept, settings: older }))).toEqual(json(kept));
  });

  it("keeps no cup points of single jumpers, also once the competition is over", () => {
    const done = fisOrder.at(-1);
    if (done === undefined) throw new Error("no state");
    expect(done.cup.competition.finished).toBe(true);
    expect(done.cup.points).toEqual([]);
    expect(parseSavedContest(json(done))).toEqual(json(done));
    const row = Array.from({ length: 16 }, () => 0);
    expect(parseSavedContest(withChanges(done, [[["cup", "points"], [row]]]))).toBeNull();
  });

  it("reads a team competition kept without a setting the run does not need, with its default", () => {
    const { hillIds: _hills, doubleCup: _double, watchCpu: _watch, ...needed } = sample.settings.team;
    const read = parseSavedContest(json({ ...sample, settings: { ...sample.settings, team: needed } }));
    expect(read?.settings.team).toEqual({ ...needed, hillIds: null, doubleCup: false, watchCpu: false });
  });

  it("keeps the teams' countries, and reads a broken one as the team's own", () => {
    const teams = teamsWithDetail(teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "country", "PL"), 2, "country", null);
    const chosen = { ...sample, settings: { ...sample.settings, team: { ...sample.settings.team, teams } } };
    expect(parseSavedContest(json(chosen))?.settings.team.teams.map((t) => t.country)).toEqual([
      undefined,
      "PL",
      null,
      undefined,
    ]);
    const broken = json(chosen);
    Object.assign(broken.settings.team.teams[1] ?? {}, { country: "XX" });
    expect(parseSavedContest(broken)?.settings.team.teams[1]).not.toHaveProperty("country");
  });

  it("keeps the jumpers' details, reads a broken one as its default, and reads a competition kept without any", () => {
    const { playerDetails, cpus } = DEFAULT_COMPETITION_SETTINGS;
    const settings: CompetitionSettings = {
      ...DEFAULT_COMPETITION_SETTINGS,
      playerDetails: playerDetails.map((none, i) => (i === 0 ? { name: "Bolek", country: "PL" } : none)),
      cpus: cpus.map((cpu, i) => (i === 1 ? { ...cpu, name: "Lolek", outfit: DEFAULT_OUTFIT } : cpu)),
    };
    const run = startRun([first], settings, 7, seeds(), "dsj2");
    if (!run) throw new Error("no run");
    const kept = keptOf(run, "board");
    expect(parseSavedContest(json(kept))).toEqual(json(kept));
    const broken = json(kept);
    Object.assign(broken.settings.playerDetails[0] ?? {}, { name: 5 });
    expect(parseSavedContest(broken)?.settings.playerDetails[0]).toEqual({ country: "PL" });
    const { playerDetails: _none, ...older } = kept.settings;
    expect(parseSavedContest(json({ ...kept, settings: older }))?.settings.playerDetails).toEqual(playerDetails);
  });

  it("reads a team competition on one hill as released versions kept it, under way and finished", () => {
    for (const kept of [sample, fisOrder.at(-1)]) {
      if (kept === undefined) throw new Error("no state");
      // Released versions kept the one team hill, and no cup points of teams.
      const { hillIds: _hills, doubleCup: _double, ...rest } = kept.settings.team;
      const released = { ...kept, settings: { ...kept.settings, team: { ...rest, hillId: first.id } } };
      const read = parseSavedContest(json(released));
      expect(read?.cup).toEqual(json(kept.cup));
      expect(read?.settings.team.hillIds).toEqual([first.id]);
    }
  });

  const teams = ["cup", "competition", "team", "teams"] as const;
  const member = ["settings", "team", "teams", 1, "members", 0] as const;
  const { startOrder, order, scores } = sample.cup.competition;

  it.each<[string, readonly Change[]]>([
    ["a kind of competition it does not know", [[["settings", "kind"], "doubles"]]],
    ["five teams", [[teams, [...team.teams, drawnFirst]]]],
    ["a team twice", [[[...teams, 1], drawnFirst]]],
    ["a member in two teams", [[[...teams, 1, "members", 0], drawnFirst.members[0]]]],
    ["a member in no team", [[[...teams, 0, "members"], drawnFirst.members.slice(1)]]],
    ["a team place out of range", [[[...teams, 0, "slot"], drawnFirst.slot + 4]]],
    [
      "a slot out of range",
      [
        [["cup", "entrants", 9, "slot"], 16],
        [["cup", "competition", "competitors", 9, "slot"], 16],
      ],
    ],
    ["a second round order the rules do not give", [[["cup", "competition", "order"], swapped(order, 0, 1)]]],
    ["a first round order the rules do not give", [[["cup", "competition", "startOrder"], swapped(startOrder, 0, 1)]]],
    ["the other rule of the second round", [[["cup", "competition", "team", "secondRound"], "original"]]],
    ["a jump nobody has reached", [[["cup", "competition", "scores", 1], scores[0]]]],
    ["no teams in the competition", [[["cup", "competition", "team"], undefined]]],
    ["a control it does not know", [[[...member, "control"], "robot"]]],
    ["a level it does not know", [[[...member, "level"], 9]]],
    [
      "a team of five in the settings",
      [[["settings", "team", "teams", 0, "members", 4], { control: "cpu", level: 2 }]],
    ],
    [
      "a second hill with the lots of a single competition",
      [
        [
          ["cup", "schedule"],
          [first.id, second.id],
        ],
      ],
    ],
  ])("refuses %s", (_name, changes) => {
    expect(parseSavedContest(withChanges(sample, []))).not.toBeNull();
    expect(parseSavedContest(withChanges(sample, changes))).toBeNull();
  });
});

describe.runIf(first && second)("a kept team cup", () => {
  if (!first || !second) return;
  const twoHills = keptStates([first, second], teamSettings);
  const doubled = keptStates([first, second, first, second], {
    ...teamSettings,
    disqualification: "fis",
    team: { ...teamSettings.team, secondRound: "original", doubleCup: true },
  });
  const standingsAt = twoHills.find((c) => c.place === "standings");
  // Some way into the second competition.
  const sample = twoHills.find((c) => c.cup.index === 1 && c.cup.competition.position > 2);
  const done = twoHills.at(-1);
  if (standingsAt === undefined || sample === undefined || done === undefined) throw new Error("no states");

  it("reads back every state of real cups, through JSON, as it was", () => {
    expect(done.place).toBe("end");
    expect(done.cup.points).toHaveLength(2);
    expect(doubled.at(-1)?.cup.points).toHaveLength(4);
    for (const state of [...twoHills, ...doubled]) expect(parseSavedContest(json(state))).toEqual(json(state));
  });

  it("goes on from the standings and in the middle of a later competition", () => {
    for (const kept of [standingsAt, sample]) {
      const read = parseSavedContest(json(kept));
      const run = read === null ? null : runOfKept(read, [first, second]);
      expect(run?.hill.id).toBe([first, second][kept.cup.index]?.id);
      expect(run && currentJumper(competitionOf(run))).toBe(currentJumper(kept.cup.competition));
    }
  });

  const [row = []] = sample.cup.points;
  const { lots } = sample.cup;
  /** The row with the points of its winner changed, which leaves the order of the teams as it was. */
  const notByRules = row.map((p) => (p === 200 ? 190 : p));

  it.each<[string, SavedContest, readonly Change[]]>([
    ["points no competition gives", sample, [[["cup", "points", 0], notByRules]]],
    [
      "points of a place two teams did not take",
      sample,
      [
        [
          ["cup", "points", 0],
          [120, 200, 100, 120],
        ],
      ],
    ],
    ["no points of the finished competition", sample, [[["cup", "points"], []]]],
    [
      "points of a competition not finished",
      sample,
      [
        [
          ["cup", "points"],
          [row, row],
        ],
      ],
    ],
    ["points by jumper", sample, [[["cup", "points", 0], sample.cup.entrants.map(() => 0)]]],
    [
      "a last row the competition does not give",
      standingsAt,
      [[["cup", "points", 0], swapped(standingsAt.cup.points[0] ?? [], 0, 1)]],
    ],
    ["no lots", sample, [[["cup", "lots"], undefined]]],
    ["a lot twice", sample, [[["cup", "lots"], lots.with(0, lots[1] ?? 0)]]],
    ["lots of the jumpers", sample, [[["cup", "lots"], sample.cup.entrants.map((_e, i) => i)]]],
  ])("refuses %s", (_name, base, changes) => {
    expect(parseSavedContest(json(base))).not.toBeNull();
    expect(parseSavedContest(withChanges(base, changes))).toBeNull();
  });

  it("refuses a later competition whose teams do not start in the reverse of the standings", () => {
    const next = cupReducer(standingsAt.cup, { type: "nextCompetition", seed: 1 });
    const team = next.competition.team;
    if (team === undefined) throw new Error("no teams");
    const [a, b, ...rest] = team.teams;
    if (a === undefined || b === undefined) throw new Error("two teams expected");
    const { competitors, disqualification } = next.competition;
    const started = { ...standingsAt, place: "board", cup: next };
    expect(parseSavedContest(json(started))).toEqual(json(started));
    const competition = openTeamCompetition(competitors, { ...team, teams: [b, a, ...rest] }, disqualification);
    expect(parseSavedContest(json({ ...started, cup: { ...next, competition } }))).toBeNull();
  });

  it("keeps the names and colours of the teams a competition started with, and repairs hostile ones", () => {
    let teams = teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "name", "Orły");
    teams = teamsWithMemberName(teams, { slot: 1, member: 0 }, "Bolek");
    teams = teamsWithMemberName(teams, { slot: 0, member: 0 }, "Ala");
    teams = teamsWithDetail(teams, 0, "outfit", { ...DEFAULT_OUTFIT, pants: 3 });
    const editedSettings: CompetitionSettings = {
      ...DEFAULT_COMPETITION_SETTINGS,
      kind: "team",
      team: { ...DEFAULT_COMPETITION_SETTINGS.team, teams },
    };
    const run = startRun([first], editedSettings, 4321, seeds(), "dsj2");
    if (run === null) throw new Error("no run");
    const kept = keptOf(run, "board");
    const read = parseSavedContest(json(kept));
    expect(read).toEqual(json(kept));
    expect(read?.settings.team.teams[1]?.name).toBe("Orły");
    expect(read?.settings.team.teams[1]?.members[0]?.name).toBe("Bolek");
    expect(read?.settings.team.teams[0]?.outfit).toEqual({ ...DEFAULT_OUTFIT, pants: 3 });

    const hostile = withChanges(kept, [
      [["settings", "team", "teams", 0, "name"], "  @\u202eAla  "],
      [["settings", "team", "teams", 0, "members", 0, "name"], 42],
      [["settings", "team", "teams", 0, "outfit"], { pants: 99, sleeves: "2", gloves: 7 }],
      [["settings", "team", "teams", 1, "name"], "x".repeat(5000)],
    ]);
    const repaired = parseSavedContest(hostile);
    expect(repaired).not.toBeNull();
    expect(repaired?.settings.team.teams[0]?.name).toBe("Ala");
    expect(repaired?.settings.team.teams[0]?.members[0]).not.toHaveProperty("name");
    expect(repaired?.settings.team.teams[0]?.outfit).toEqual({ ...DEFAULT_OUTFIT, gloves: 7 });
    expect(repaired?.settings.team.teams[1]?.name).toBe("x".repeat(16));
  });
});

describe("the rule of the points of a kept competition", () => {
  const hill = OWN_HILLS[0];
  if (!hill) return;
  // A draw with computer jumpers ahead of the player, so scores are in as the competition starts.
  const run = startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, seeds(), "centimetre");
  if (run === null) throw new Error("no run");
  const kept = keptOf(run, "board");

  it("is kept with the competition and goes on once it is read back", () => {
    const read = parseSavedContest(json(kept));
    expect(read?.pointsRule).toBe("centimetre");
    expect(read === null ? null : runOfKept(read, [hill])?.pointsRule).toBe("centimetre");
  });

  it("is worked out from the scores when an older game has written the competition back without it", () => {
    const written = parseSavedContest(withChanges(kept, [[["pointsRule"], undefined]]));
    expect(written?.pointsRule).toBe("centimetre");
  });

  it("is DSJ2's for a competition kept before it could be chosen", () => {
    const before = startRun([hill], DEFAULT_COMPETITION_SETTINGS, 3, seeds(), "dsj2");
    if (before === null) throw new Error("no run");
    const old = withChanges(keptOf(before, "board"), [[["pointsRule"], undefined]]);
    expect(parseSavedContest(old)?.pointsRule).toBe("dsj2");
  });

  it("refuses a rule the game does not have", () => {
    expect(parseSavedContest(withChanges(kept, [[["pointsRule"], "metre"]]))).toBeNull();
  });
});

describe("a contest kept with the mark of players taking turns", () => {
  const hill = OWN_HILLS[0];
  if (!hill) return;
  const two: CompetitionSettings = {
    ...DEFAULT_COMPETITION_SETTINGS,
    hillIds: [hill.id],
    players: DEFAULT_COMPETITION_SETTINGS.players.map((_on, slot) => slot < 2),
    cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((cpu) => ({ ...cpu, on: false })),
    watchCpu: false,
  };

  /** A contest after `jumps` of its four jumps, and the same as earlier releases wrote it: marked, with a draw seed. */
  const keptAfter = (jumps: number) => {
    let run = startRun([hill], two, 21, seeds(), "centimetre");
    if (run === null) throw new Error("no run");
    for (let jump = 0; jump < jumps; jump++) {
      run = withScore(jump === 2 ? withNextRound(run) : run, { distanceM: 90, points: 100, fell: false });
    }
    const plain = json(keptOf(run, "board"));
    return { plain, old: { ...plain, settings: { ...plain.settings, turns: true }, drawSeed: 21 } };
  };

  it.each([
    ["before the first jump", 0],
    ["in the middle", 2],
    ["finished", 4],
  ])("is read as a plain individual contest %s, and never written with the mark again", (_stage, jumps) => {
    const { plain, old } = keptAfter(jumps);
    const read = parseSavedContest(json(old));
    expect(read).toStrictEqual(plain);
    const run = read === null ? null : runOfKept(read, [hill]);
    expect(run === null ? null : keptOf(run, "board")).toStrictEqual(plain);
  });

  it("goes on from there with the next jumper", () => {
    const read = parseSavedContest(keptAfter(2).old);
    const run = read === null ? null : runOfKept(read, [hill]);
    if (run === null) throw new Error("no run");
    const next = withNextRound(run);
    expect(currentJumper(competitionOf(withScore(next, { distanceM: 91, points: 101, fell: false })))).not.toBeNull();
  });

  it("reads whatever stands in place of the mark without throwing it away", () => {
    const { plain } = keptAfter(1);
    const odd = { ...plain, settings: { ...plain.settings, turns: "yes" } };
    expect(parseSavedContest(odd)).toStrictEqual(plain);
  });
});

/** A competition as a reload reads it. */
const readBack = (contest: SavedContest) => parseSavedContest(JSON.parse(JSON.stringify(contest)));

describe.runIf(first && second)("whether a stored competition is still the one a window put there", () => {
  const runs =
    first && second
      ? [keptStates([first], players), keptStates([first, second], players), keptStates([first], teamSettings)]
      : [];

  it("is, for every state of a run read back from the storage", () => {
    for (const state of runs.flat()) expect(isSameContest(readBack(state), state)).toBe(true);
  });

  it("is not for the state before or after it, nor for none", () => {
    for (const states of runs) {
      const pairs = states.slice(1).map((state, index) => [states[index] ?? null, state] as const);
      for (const [before, state] of pairs) expect(isSameContest(before, state)).toBe(false);
      expect(states.map((state) => isSameContest(null, state))).not.toContain(true);
    }
  });
});
