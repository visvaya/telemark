import { describe, expect, it } from "vitest";
import {
  DEFAULT_COMPETITION_SETTINGS,
  MAX_CHOSEN_HILL_COUNT,
  competitionReducer,
  countedPoints,
  currentJumper,
  parseCompetitionSettings,
  participantCount,
  placeOf,
  secondRoundOrder,
  standings,
  startCompetition,
  withLineUp,
  type CompetitionSettings,
  type CompetitionState,
  type JumpScore,
} from "./competition";
import { PLAYER_OUTFITS } from "./competition-rivals";
import { ORIGINAL_HILL_COUNTRY, OWN_HILLS } from "./hill-choice";

const score = (points: number, distanceM = 100): JumpScore => ({ distanceM, points, fell: false });
const scored = (s: CompetitionState, points: number) => competitionReducer(s, { type: "scored", score: score(points) });

const allOff: CompetitionSettings = {
  ...DEFAULT_COMPETITION_SETTINGS,
  players: DEFAULT_COMPETITION_SETTINGS.players.map(() => false),
  cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((c) => ({ ...c, on: false })),
};

describe("competition settings", () => {
  it("take who takes part and where from a competition played, and keep everything else as saved", () => {
    const saved: CompetitionSettings = {
      ...allOff,
      doubleCup: true,
      playerDetails: allOff.playerDetails.map(() => ({ name: "Ola" })),
      cpus: allOff.cpus.map((cpu) => ({ ...cpu, level: 4, name: "Rywal" })),
      watchCpu: true,
    };
    const played: CompetitionSettings = {
      ...DEFAULT_COMPETITION_SETTINGS,
      hillIds: ["played"],
      players: allOff.players.map((_off, slot) => slot === 2),
      cpus: allOff.cpus.map((cpu, slot) => ({ ...cpu, on: slot === 1 })),
      playerDetails: allOff.playerDetails.map(() => ({ name: "Bolek" })),
      team: { ...DEFAULT_COMPETITION_SETTINGS.team, doubleCup: true },
    };
    expect(withLineUp(saved, played)).toEqual({
      ...saved,
      hillIds: ["played"],
      doubleCup: false,
      players: played.players,
      cpus: saved.cpus.map((cpu, slot) => ({ ...cpu, on: slot === 1 })),
    });
  });

  it("keeps what is set for each jumper's place, and reads a bad field as its default", () => {
    const read = parseCompetitionSettings({
      playerDetails: [
        { name: " Bolek ", country: "PL" },
        { name: 3, country: "XX", outfit: { pants: 5 } },
      ],
      cpus: [
        { on: true, level: 3, name: "", country: null, outfit: "red" },
        { on: false, level: 1, name: "Lolek" },
      ],
    });
    expect(read.playerDetails.slice(0, 3)).toEqual([
      { name: "Bolek", country: "PL" },
      { outfit: { ...PLAYER_OUTFITS[0], pants: 5 } },
      {},
    ]);
    expect(read.cpus.slice(0, 3)).toEqual([
      { on: true, level: 3, country: null },
      { on: false, level: 1, name: "Lolek" },
      DEFAULT_COMPETITION_SETTINGS.cpus[2],
    ]);
    expect(DEFAULT_COMPETITION_SETTINGS.playerDetails).toEqual(Array.from({ length: 8 }, () => ({})));
  });

  it("draws the same competition from a seed whatever is set for the jumpers", () => {
    const { playerDetails, cpus } = DEFAULT_COMPETITION_SETTINGS;
    const named: CompetitionSettings = {
      ...DEFAULT_COMPETITION_SETTINGS,
      playerDetails: playerDetails.map(() => ({ name: "Bolek", country: "PL" })),
      cpus: cpus.map((cpu) => ({ ...cpu, name: "Lolek", country: null })),
    };
    expect(startCompetition(named, 7)).toEqual(startCompetition(DEFAULT_COMPETITION_SETTINGS, 7));
  });

  it("can hold every hill the game offers, own and original, so 'select all' keeps them all", () => {
    expect(OWN_HILLS.length + ORIGINAL_HILL_COUNTRY.length).toBeLessThanOrEqual(MAX_CHOSEN_HILL_COUNT);
  });

  it("default to player 1 and computer jumpers 1-4 at average, good, weak and super", () => {
    const d = DEFAULT_COMPETITION_SETTINGS;
    expect(d.players).toEqual([true, false, false, false, false, false, false, false]);
    expect(d.cpus.map((c) => c.on)).toEqual([true, true, true, true, false, false, false, false]);
    expect(d.cpus.slice(0, 4).map((c) => c.level)).toEqual([2, 3, 1, 4]);
    expect(d.watchCpu).toBe(false);
    expect(d.disqualification).toBe("original");
    expect(d.rivalLanding).toBe("original");
    expect(participantCount(d)).toBe(5);
  });

  it("read what is stored and default the rest", () => {
    const stored = {
      hillId: "own-3",
      players: [false, true],
      cpus: [{ on: false, level: 5 }, { level: 9 }],
      watchCpu: true,
    };
    const s = parseCompetitionSettings(stored);
    expect(s.hillIds).toEqual(["own-3"]);
    expect(s.doubleCup).toBe(false);
    expect(s.players.slice(0, 3)).toEqual([false, true, false]);
    expect(s.cpus[0]).toEqual({ on: false, level: 5 });
    expect(s.cpus[1]).toEqual({ on: true, level: 3 });
    expect(s.watchCpu).toBe(true);
    expect(s.disqualification).toBe("original");
    expect(parseCompetitionSettings({ disqualification: "fis" }).disqualification).toBe("fis");
    expect(parseCompetitionSettings({ disqualification: "x" }).disqualification).toBe("original");
    expect(s.rivalLanding).toBe("original");
    expect(parseCompetitionSettings({ rivalLanding: "improved" }).rivalLanding).toBe("improved");
    expect(parseCompetitionSettings({ rivalLanding: "late" }).rivalLanding).toBe("original");
    expect(parseCompetitionSettings(undefined)).toEqual(DEFAULT_COMPETITION_SETTINGS);
    expect(DEFAULT_COMPETITION_SETTINGS.kind).toBe("individual");
    const team = { hillIds: ["b", "a"], doubleCup: true, watchCpu: true, secondRound: "original" };
    const read = parseCompetitionSettings({ kind: "team", team });
    expect(read.kind).toBe("team");
    expect(read.team).toMatchObject(team);
    expect(read.team.teams).toEqual(DEFAULT_COMPETITION_SETTINGS.team.teams);
    expect(parseCompetitionSettings({ kind: "cup", team: { hillId: 3, watchCpu: 1 } })).toEqual(
      DEFAULT_COMPETITION_SETTINGS,
    );
  });

  it("read the chosen hills and the double cup, and drop what is not a hill id", () => {
    const long = "x".repeat(65);
    const s = parseCompetitionSettings({ hillIds: ["a", "b", "a", "", 7, long, "c"], doubleCup: true });
    expect(s.hillIds).toEqual(["a", "b", "c"]);
    expect(s.doubleCup).toBe(true);
    expect(parseCompetitionSettings({ hillIds: [], hillId: "x" }).hillIds).toEqual([]);
    expect(parseCompetitionSettings({ hillIds: "a" }).hillIds).toBeNull();
    expect(parseCompetitionSettings({ hillIds: { 0: "a" } }).hillIds).toBeNull();
    expect(parseCompetitionSettings({ hillId: 3 }).hillIds).toBeNull();
    expect(parseCompetitionSettings({ hillId: "" }).hillIds).toBeNull();
    expect(parseCompetitionSettings({ doubleCup: "yes" }).doubleCup).toBe(false);
    const huge = Array.from({ length: 10_000 }, (_v, i) => `h${i}`);
    expect(parseCompetitionSettings({ hillIds: huge }).hillIds).toEqual(huge.slice(0, 64));
  });

  it("never read as a competition without anybody", () => {
    expect(participantCount(parseCompetitionSettings(allOff))).toBeGreaterThan(0);
  });
});

describe("a competition", () => {
  const settings: CompetitionSettings = {
    ...DEFAULT_COMPETITION_SETTINGS,
    players: [true, true, false, false, false, false, false, false],
  };

  it("draws the same start from the same seed, with every participant once", () => {
    const a = startCompetition(settings, 1234);
    expect(startCompetition(settings, 1234)).toEqual(a);
    expect(a.competitors.map((c) => `${c.kind}${c.slot}`)).toEqual([
      "player0",
      "player1",
      "cpu0",
      "cpu1",
      "cpu2",
      "cpu3",
    ]);
    expect(a.order.toSorted((x, y) => x - y)).toEqual([0, 1, 2, 3, 4, 5]);
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => startCompetition(settings, seed).order.join()));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("gives computer jumpers their level, or a drawn one for the random setting", () => {
    const s = startCompetition(
      { ...allOff, cpus: allOff.cpus.map((_c, i) => ({ on: i < 2, level: i === 0 ? 4 : 5 })) },
      99,
    );
    const levels = s.competitors.map((c) => (c.kind === "cpu" ? c.record.level : -1));
    expect(levels[0]).toBe(4);
    expect(levels[1]).toBeGreaterThanOrEqual(0);
    expect(levels[1]).toBeLessThanOrEqual(4);
  });

  it("runs the second round in reverse order of the first round's classification", () => {
    let s = startCompetition(settings, 7);
    const first = [...s.order];
    // The n-th jumper of the first round scores 10 * n points: the last one leads.
    first.forEach((_c, n) => {
      s = scored(s, 10 * (n + 1));
    });
    expect(s.round).toBe(2);
    expect(s.position).toBe(0);
    expect(s.order).toEqual(first);
    expect(secondRoundOrder(s)).toEqual(first);
    expect(currentJumper(s)).toBe(first[0]);
  });

  it("keeps a jump's distance as it was measured", () => {
    const s = startCompetition(settings, 3);
    const jumper = currentJumper(s) ?? -1;
    const next = competitionReducer(s, { type: "scored", score: score(80, 111.99) });
    expect(next.scores[0]?.[jumper]?.distanceM).toBe(111.99);
    const disqualified = competitionReducer(s, { type: "scored", score: score(-129, 0) });
    expect(disqualified.scores[0]?.[jumper]?.distanceM).toBe(0);
  });

  it("ends after the second round with the total of both jumps", () => {
    let s = startCompetition(settings, 3);
    for (let i = 0; i < 12; i++) s = scored(s, 50.1);
    expect(s.finished).toBe(true);
    expect(currentJumper(s)).toBeNull();
    expect(scored(s, 10)).toBe(s);
    expect(standings(s).every((r) => r.totalPoints === 100.2)).toBe(true);
  });

  it("gives tied competitors one place and keeps them in start order", () => {
    let s = startCompetition(settings, 5);
    const [a, b, c] = s.order;
    s = scored(s, 120);
    s = scored(s, 130);
    s = scored(s, 120);
    const rows = standings(s);
    expect(rows.map((r) => [r.competitor, r.place])).toEqual([
      [b, 1],
      [a, 2],
      [c, 2],
    ]);
    expect(placeOf(s, c ?? -1)).toBe(2);
    expect(placeOf(s, s.order[5] ?? -1)).toBeNull();
  });

  it("counts single-precision points to a tenth, so equal shown totals tie", () => {
    let s = startCompetition(settings, 11);
    s = scored(s, Math.fround(120.3));
    s = scored(s, 120.3);
    expect(standings(s).map((r) => r.place)).toEqual([1, 1]);
  });

  it("tells totals apart by a hundredth, and adds the hundredths up", () => {
    let s = startCompetition(settings, 11);
    const [a, b] = s.order;
    s = scored(s, Math.fround(120.31));
    s = scored(s, Math.fround(120.34));
    expect(standings(s).map((r) => [r.competitor, r.place, r.totalPoints])).toEqual([
      [b, 1, 120.34],
      [a, 2, 120.31],
    ]);
  });

  it("counts no jump below zero under the rule of real competitions, and leaves the original's alone", () => {
    const short = { distanceM: 12.5, points: -41.5 };
    const disqualified = { distanceM: 0, points: -120 };
    const positivePenalty = { distanceM: 0, points: 20 };
    expect(countedPoints(short, "fis")).toBe(0);
    expect(countedPoints(disqualified, "fis")).toBe(0);
    expect(countedPoints(positivePenalty, "fis")).toBe(0);
    expect(countedPoints({ distanceM: 90, points: 20 }, "fis")).toBe(20);
    expect(countedPoints(short, "original")).toBe(-41.5);
    expect(countedPoints(disqualified, "original")).toBe(-120);
    expect(countedPoints(positivePenalty, "original")).toBe(20);
  });

  it("counts a short negative jump as 0 under the rule of real competitions", () => {
    let s = startCompetition({ ...settings, disqualification: "fis" }, 5);
    const [a] = s.order;
    s = competitionReducer(s, { type: "scored", score: { distanceM: 12.5, points: -41.5, fell: false } });
    expect(s.scores[0]?.[a ?? -1]?.points).toBe(0);
    expect(standings(s)).toMatchObject([{ competitor: a, totalPoints: 0, place: 1 }]);
  });

  it("counts a disqualification's penalty points and keeps the jumper in, as the original does", () => {
    let s = startCompetition(settings, 5);
    const [a, b] = s.order;
    s = competitionReducer(s, { type: "scored", score: { distanceM: 0, points: -120, fell: true } });
    for (let i = 1; i < 6; i++) s = scored(s, 100);
    expect(standings(s).at(-1)).toMatchObject({ competitor: a, totalPoints: -120, place: 6 });
    expect(s.order).toHaveLength(6);
    expect(s.order[0]).toBe(a);
    expect(placeOf(s, b ?? -1)).toBe(1);
  });

  it("gives a disqualified jump 0 points and keeps the jumper in under the rule of real competitions", () => {
    let s = startCompetition({ ...settings, disqualification: "fis" }, 5);
    const [a, b] = s.order;
    s = competitionReducer(s, { type: "scored", score: { distanceM: 0, points: -120, fell: true } });
    expect(s.scores[0]?.[a ?? -1]?.points).toBe(0);
    expect(standings(s)).toMatchObject([{ competitor: a, totalPoints: 0, place: 1 }]);
    expect(placeOf(s, a ?? -1)).toBe(1);
    for (let i = 1; i < 6; i++) s = scored(s, 100);
    // The second round goes on with the disqualified jumper, first after the zero-point round.
    expect(s.round).toBe(2);
    expect(s.order).toHaveLength(6);
    expect(s.order[0]).toBe(a);
    expect(s.order).toContain(b);
    expect(placeOf(s, b ?? -1)).toBe(1);
  });

  it("has a total and a place after both rounds even when both jumps are disqualified under fis", () => {
    let s = startCompetition({ ...settings, disqualification: "fis" }, 5);
    const disqualified = { type: "scored", score: { distanceM: 0, points: -120, fell: true } } as const;
    while (!s.finished) s = competitionReducer(s, disqualified);
    expect(s.finished).toBe(true);
    expect(currentJumper(s)).toBeNull();
    // Everyone has 0 points and shares the first place.
    const rows = standings(s);
    expect(rows).toHaveLength(s.competitors.length);
    expect(rows.every((r) => r.totalPoints === 0 && r.place === 1)).toBe(true);
    expect(rows.every((r) => r.scores.every((jump) => jump?.points === 0))).toBe(true);
  });

  it("does not change the state it was given", () => {
    const s = startCompetition(settings, 1);
    const copy = structuredClone(s);
    scored(s, 10);
    expect(s).toEqual(copy);
  });
});

const teamOf = (team: unknown) => parseCompetitionSettings({ team }).team;

describe("the hills of a team competition", () => {
  it("keeps the one hill chosen before there was a team cup", () => {
    expect(teamOf({ hillId: "a" })).toMatchObject({ hillIds: ["a"], doubleCup: false });
    expect(teamOf({ hillId: null }).hillIds).toBeNull();
  });

  it("is chosen apart from the individual one, double cup included", () => {
    const s = parseCompetitionSettings({ hillIds: ["x"], team: { hillIds: ["a", "a", 3], doubleCup: true } });
    expect(s).toMatchObject({ hillIds: ["x"], doubleCup: false, team: { hillIds: ["a"], doubleCup: true } });
    expect(teamOf({ hillIds: [], hillId: "a" }).hillIds).toEqual([]);
    expect(teamOf({ doubleCup: "yes" }).doubleCup).toBe(false);
  });
});
