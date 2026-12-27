import { describe, expect, it } from "vitest";
import { BorlandRandom } from "../sim/borland-random";
import { drawCpuForm, drawCpuTalents } from "../sim/cpu-pilot";
import {
  DEFAULT_COMPETITION_SETTINGS,
  competitionReducer,
  currentJumper,
  startCompetition,
  startTeamCompetition,
  type CompetitionState,
  type Competitor,
  type DisqualificationRule,
  type JumpScore,
} from "./competition";
import { shuffled } from "./competition-common";
import {
  DEFAULT_TEAM_SETTINGS,
  MAX_TEAM_NAME_CHARS,
  cleanTeamName,
  typeTeamName,
  parseTeamSettings,
  teamStandings,
  teamsWithMemberName,
  teamsWithMembers,
  teamsWithTeamOn,
  type TeamSettings,
  teamsWithDetail,
} from "./team-competition";
import { DEFAULT_OUTFIT } from "./outfit";

type Member = TeamSettings["teams"][number]["members"][number];

const player: Member = { control: "player", level: 2 };
const cpu: Member = { control: "cpu", level: 2 };
const cpuTeam = [cpu, cpu, cpu, cpu];

/** Teams of computer jumpers, the first `count` of them switched on. */
const cpuTeams = (count: number, secondRound: TeamSettings["secondRound"] = "fis"): TeamSettings => ({
  teams: DEFAULT_TEAM_SETTINGS.teams.map((_t, i) => ({ on: i < count, members: cpuTeam })),
  secondRound,
});

const start = (settings: TeamSettings, seed = 1, disqualification: DisqualificationRule = "original") =>
  startTeamCompetition(settings, disqualification, seed);

const teamsOf = (s: CompetitionState) => s.team?.teams ?? [];

/** Which team (by drawn order) and member a competitor is. */
function memberOf(s: CompetitionState, competitor: number | null): { team: number; member: number } {
  const team = teamsOf(s).findIndex((t) => t.members.includes(competitor ?? -1));
  return { team, member: teamsOf(s)[team]?.members.indexOf(competitor ?? -1) ?? -1 };
}

const scored = (s: CompetitionState, score: Partial<JumpScore>) =>
  competitionReducer(s, { type: "scored", score: { distanceM: 100, points: 0, fell: false, ...score } });

/** `count` jumps, each scoring what `points` gives for the jumper's team (by drawn order) and member. */
function jumps(s: CompetitionState, count: number, points: (team: number, member: number) => number) {
  let out = s;
  for (let i = 0; i < count; i++) {
    const { team, member } = memberOf(out, currentJumper(out));
    out = scored(out, { points: points(team, member) });
  }
  return out;
}

/** The order from `from` on as [team, member] pairs. */
const orderOf = (s: CompetitionState, from = 0, to = s.order.length) =>
  s.order.slice(from, to).map((c) => {
    const { team, member } = memberOf(s, c);
    return [team, member];
  });

const slotsOf = (competitors: readonly Competitor[], members: readonly number[]) =>
  members.map((c) => `${competitors[c]?.kind}${competitors[c]?.slot}`);

describe("team settings", () => {
  it("default to four teams, a player first in the first and computer jumpers at average otherwise", () => {
    expect(DEFAULT_TEAM_SETTINGS.teams.map((t) => t.on)).toEqual([true, true, true, true]);
    expect(DEFAULT_TEAM_SETTINGS.teams[0]?.members).toEqual([player, cpu, cpu, cpu]);
    for (const team of DEFAULT_TEAM_SETTINGS.teams.slice(1)) expect(team.members).toEqual(cpuTeam);
    expect(DEFAULT_TEAM_SETTINGS.secondRound).toBe("fis");
  });

  it("read what is stored and default the rest", () => {
    const s = parseTeamSettings({
      teams: [
        { on: false, members: [{ control: "cpu", level: 5 }, { control: "player" }] },
        { members: [{ level: 4 }] },
      ],
      secondRound: "original",
    });
    expect(s.teams.map((t) => t.on)).toEqual([false, true, true, true]);
    expect(s.teams[0]?.members).toEqual([{ control: "cpu", level: 5 }, player, cpu, cpu]);
    expect(s.teams[1]?.members).toEqual([{ control: "cpu", level: 4 }, cpu, cpu, cpu]);
    expect(s.secondRound).toBe("original");
    expect(parseTeamSettings(DEFAULT_TEAM_SETTINGS)).toEqual(DEFAULT_TEAM_SETTINGS);
  });

  it("default what is missing or of the wrong type", () => {
    for (const v of [undefined, null, 7, "teams", [], {}, { teams: 3 }, { teams: { 0: { on: false } } }]) {
      expect(parseTeamSettings(v)).toEqual(DEFAULT_TEAM_SETTINGS);
    }
    const wrong = { control: "robot", level: 9 };
    const members = [wrong, null, "x", { control: 1, level: "2" }];
    expect(
      parseTeamSettings({
        teams: [
          { on: "no", members },
          { on: 0, members: {} },
        ],
        secondRound: "x",
      }),
    ).toEqual(DEFAULT_TEAM_SETTINGS);
  });

  it("do not grow with oversized input", () => {
    const team = { on: true, members: Array.from({ length: 10_000 }, () => ({ ...cpu, extra: "x" })), extra: "x" };
    const s = parseTeamSettings({ teams: Array.from({ length: 10_000 }, () => team), secondRound: "fis", extra: "x" });
    expect(s).toEqual({ ...cpuTeams(4), secondRound: "fis" });
    expect(Object.keys(s)).toEqual(["teams", "secondRound"]);
    expect(Object.keys(s.teams[0]?.members[0] ?? {})).toEqual(["control", "level"]);
  });

  it("switch the default teams back on when none is on, and keep their members", () => {
    const off = { on: false, members: [player, player] };
    const s = parseTeamSettings({ teams: [off, off, off, off] });
    expect(s.teams.map((t) => t.on)).toEqual([true, true, true, true]);
    expect(s.teams[2]?.members).toEqual([player, player, cpu, cpu]);
  });
});

const onOf = (list: TeamSettings["teams"]) => list.map((t) => t.on);

describe("setting up the teams", () => {
  const teams = DEFAULT_TEAM_SETTINGS.teams;
  it("switches a team off and on again, keeping its members", () => {
    const off = teamsWithTeamOn(teams, 2, false);
    expect(onOf(off)).toEqual([true, true, false, true]);
    expect(off[2]?.members).toBe(teams[2]?.members);
    expect(teamsWithTeamOn(off, 2, true)).toEqual(teams);
  });

  it("keeps the last team on", () => {
    const one = [1, 2, 3].reduce((list, slot) => teamsWithTeamOn(list, slot, false), teams);
    expect(onOf(one)).toEqual([true, false, false, false]);
    expect(teamsWithTeamOn(one, 0, false)).toBe(one);
  });

  it("changes one member of one team, or all four of them", () => {
    const one = teamsWithMembers(teams, { slot: 1, member: 2 }, { control: "player" });
    expect(one.map((t) => t.members.map((m) => m.control))).toEqual([
      ["player", "cpu", "cpu", "cpu"],
      ["cpu", "cpu", "player", "cpu"],
      ["cpu", "cpu", "cpu", "cpu"],
      ["cpu", "cpu", "cpu", "cpu"],
    ]);
    const levelled = teamsWithMembers(one, { slot: 1, member: 2 }, { level: 4 });
    expect(levelled[1]?.members[2]).toEqual({ control: "player", level: 4 });
    const all = teamsWithMembers(levelled, { slot: 1 }, { control: "player" });
    expect(all[1]?.members.map((m) => m.control)).toEqual(["player", "player", "player", "player"]);
    // The levels stay for when the computer takes the members over again.
    expect(all[1]?.members.map((m) => m.level)).toEqual([2, 2, 4, 2]);
    expect(all[0]).toBe(teams[0]);
  });

  it("runs sixteen players, numbered team after team, to the end", () => {
    let settings = DEFAULT_TEAM_SETTINGS.teams;
    for (const slot of [0, 1, 2, 3]) settings = teamsWithMembers(settings, { slot }, { control: "player" });
    let s = start({ ...DEFAULT_TEAM_SETTINGS, teams: settings });
    expect(s.competitors).toEqual(Array.from({ length: 16 }, (_v, slot) => ({ kind: "player", slot })));
    const bySlot = teamsOf(s).toSorted((a, b) => a.slot - b.slot);
    expect(bySlot.map((t) => t.members)).toEqual([
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [8, 9, 10, 11],
      [12, 13, 14, 15],
    ]);
    // Every team's first member, then every second, in the drawn order of the teams.
    expect(s.order).toEqual([0, 1, 2, 3].flatMap((m) => teamsOf(s).map((t) => t.members[m])));
    for (let jump = 0; jump < 32; jump++) s = scored(s, { points: jump });
    expect(s.finished).toBe(true);
  });
});

describe("a team competition", () => {
  it("numbers the players across the switched-on teams and keeps computer jumpers to their places", () => {
    const off = { on: false, members: [player, player, player, player] };
    const s = start({
      teams: [
        { on: true, members: [player, cpu, player, { control: "cpu", level: 4 }] },
        off,
        { on: true, members: [cpu, player, cpu, cpu] },
        off,
      ],
      secondRound: "fis",
    });
    expect(s.competitors).toHaveLength(8);
    const bySlot = teamsOf(s).toSorted((a, b) => a.slot - b.slot);
    expect(bySlot.map((t) => t.slot)).toEqual([0, 2]);
    expect(bySlot.map((t) => slotsOf(s.competitors, t.members))).toEqual([
      ["player0", "cpu1", "player1", "cpu3"],
      ["cpu8", "player2", "cpu10", "cpu11"],
    ]);
    const levels = s.competitors.flatMap((c) => (c.kind === "cpu" ? [c.record.level] : []));
    expect(levels).toEqual([2, 4, 2, 2, 2]);
  });

  it("draws the computer jumpers as an individual competition does", () => {
    const individual = startCompetition(
      {
        ...DEFAULT_COMPETITION_SETTINGS,
        players: DEFAULT_COMPETITION_SETTINGS.players.map(() => false),
        cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((_c, i) => ({ on: i < 4, level: 5 })),
      },
      321,
    );
    const random: Member = { control: "cpu", level: 5 };
    const one = { on: true, members: [random, random, random, random] };
    const team = start({ ...cpuTeams(1), teams: [one] }, 321);
    expect(team.competitors).toEqual(individual.competitors);
  });

  it("draws all talents, then all forms, then the lot of the teams", () => {
    const random: Member = { control: "cpu", level: 5 };
    const members = [random, random, random, random];
    const rng = new BorlandRandom(321);
    const talents = Array.from({ length: 8 }, () => drawCpuTalents(5, rng));
    const records = talents.map((drawn) => ({ ...drawCpuForm(rng), ...drawn }));
    const lot = shuffled(2, rng);
    const team = start(
      {
        ...cpuTeams(2),
        teams: [
          { on: true, members },
          { on: true, members },
        ],
      },
      321,
    );
    expect(team.competitors).toEqual(records.map((record, slot) => ({ kind: "cpu", slot, record })));
    expect(teamsOf(team).map((t) => t.slot)).toEqual(lot);
  });

  it("draws the same competition from the same seed, and the teams' order by lot", () => {
    expect(start(DEFAULT_TEAM_SETTINGS, 99)).toEqual(start(DEFAULT_TEAM_SETTINGS, 99));
    const lots = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => teamsOf(start(cpuTeams(4), seed)).map((t) => t.slot));
    for (const lot of lots) expect(lot.toSorted((a, b) => a - b)).toEqual([0, 1, 2, 3]);
    expect(new Set(lots.map((lot) => lot.join())).size).toBeGreaterThan(1);
  });

  it("starts the first member of every team, then the second, and so on", () => {
    const s = start(cpuTeams(2));
    expect(orderOf(s)).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
      [0, 2],
      [1, 2],
      [0, 3],
      [1, 3],
    ]);
    expect(s.startOrder).toEqual(s.order);
  });

  it("repeats the start list in the second round under the original rule", () => {
    const first = start(cpuTeams(2, "original"));
    let s = jumps(first, 8, (team) => (team === 0 ? 50 : 60));
    expect(s.round).toBe(2);
    expect(s.position).toBe(0);
    expect(s.order).toEqual(first.order);
    s = jumps(s, 2, (team) => (team === 0 ? 200 : 10));
    expect(s.order).toEqual(first.order);
  });

  it("orders each group of the second round by the classification as the group starts, the leader last", () => {
    let s = jumps(start(cpuTeams(3)), 12, (team) => [50, 70, 60][team] ?? 0);
    expect(s.round).toBe(2);
    expect(orderOf(s, 0, 3)).toEqual([
      [0, 0],
      [2, 0],
      [1, 0],
    ]);
    // Team 0 takes the lead with the first jump of the group; the group keeps its order.
    const group = s.order.slice(0, 3);
    s = jumps(s, 1, () => 200);
    expect(s.order.slice(0, 3)).toEqual(group);
    s = jumps(s, 2, (team) => (team === 2 ? 100 : 10));
    // Totals: team 0 400, team 2 340, team 1 290.
    expect(s.position).toBe(3);
    expect(orderOf(s, 3, 6)).toEqual([
      [1, 1],
      [2, 1],
      [0, 1],
    ]);
    expect(s.order).toHaveLength(12);
    expect(new Set(s.order).size).toBe(12);
  });

  it("lets the team that jumped later in the first round go first among tied teams", () => {
    const s = jumps(start(cpuTeams(3)), 12, () => 50);
    expect(orderOf(s, 0, 3)).toEqual([
      [2, 0],
      [1, 0],
      [0, 0],
    ]);
    expect(teamStandings(s).map((r) => [r.team, r.place])).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
  });

  it("runs with a single team, its members in turn in both rounds", () => {
    const members = [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ];
    let s = start(cpuTeams(1));
    expect(orderOf(s)).toEqual(members);
    s = jumps(s, 4, () => 50);
    expect(s.round).toBe(2);
    expect(orderOf(s)).toEqual(members);
    s = jumps(s, 4, () => 50);
    expect(s.finished).toBe(true);
    expect(teamStandings(s)).toMatchObject([{ team: 0, place: 1, totalPoints: 400 }]);
  });

  it("totals the jumps of a team's members and shares places between teams on the same total", () => {
    const first = start(cpuTeams(4));
    expect(teamStandings(first)).toEqual([]);
    expect(teamStandings(jumps(first, 1, () => 30))).toMatchObject([{ team: 0, place: 1, totalPoints: 30 }]);
    // Points summed to a tenth, so single-precision points tie with the same points as shown.
    const points = [10.1, 120.3, Math.fround(120.3), 10.1];
    const s = jumps(first, 16, (team) => points[team] ?? 0);
    expect(teamStandings(s).map((r) => [r.team, r.place, r.totalPoints])).toEqual([
      [1, 1, 481.2],
      [2, 1, 481.2],
      [0, 3, 40.4],
      [3, 3, 40.4],
    ]);
  });

  it.each([
    ["original", -120, 180],
    ["fis", 0, 300],
  ] as const)("counts a disqualified jump in the team total as the %s rule says", (rule, counted, total) => {
    let s = start(cpuTeams(2), 1, rule);
    const jumper = currentJumper(s) ?? -1;
    s = scored(s, { distanceM: 0, points: -120, fell: true });
    expect(s.scores[0]?.[jumper]?.points).toBe(counted);
    s = jumps(s, 7, () => 100);
    expect(teamStandings(s).map((r) => [r.team, r.totalPoints])).toEqual([
      [1, 400],
      [0, total],
    ]);
  });

  it("is finished after the 32 jumps of four teams, and further actions change nothing", () => {
    let s = start(DEFAULT_TEAM_SETTINGS);
    const jumpers: number[] = [];
    while (!s.finished) {
      jumpers.push(currentJumper(s) ?? -1);
      s = scored(s, { points: jumpers.length });
    }
    expect(jumpers).toHaveLength(32);
    for (const c of s.competitors.keys()) expect(jumpers.filter((j) => j === c)).toHaveLength(2);
    expect(currentJumper(s)).toBeNull();
    expect(scored(s, { points: 100 })).toBe(s);
    expect(teamStandings(s).reduce((sum, r) => sum + r.totalPoints, 0)).toBe((32 * 33) / 2);
  });

  it("does not change the state it was given", () => {
    const s = jumps(start(cpuTeams(2)), 9, () => 50);
    const copy = structuredClone(s);
    jumps(s, 1, () => 500);
    expect(s).toEqual(copy);
  });
});

const drawsForTest = (ch: string): boolean => ch !== "@" && ch !== "\u0000" && ch !== "\u202e";

describe("team names and colours", () => {
  it("drops characters the font does not draw, trims the ends and cuts to 16 code points", () => {
    const draws = drawsForTest;
    expect(typeTeamName("A@B\u0000C\u202eD", draws)).toEqual({ name: "ABCD", missing: true });
    expect(typeTeamName("  Jan   Kowalski  ", draws).name).toBe("Jan   Kowalski  ");
    expect(typeTeamName("12345678901234567", draws).name).toBe("1234567890123456");
    expect(cleanTeamName("  Jan   Kowalski  ", draws)).toBe("Jan   Kowalski");
    expect(cleanTeamName("@ \u0000 \u202e", draws)).toBeUndefined();
    expect(cleanTeamName("  \u0105\u0107\u0119\u0142\u0144\u00f3\u015b\u017a\u017c0123456789", (_ch) => true)).toBe(
      "ąćęłńóśźż0123456",
    );
    expect(Array.from(cleanTeamName("x".repeat(100), draws) ?? "")).toHaveLength(MAX_TEAM_NAME_CHARS);
    expect(cleanTeamName(7, draws)).toBeUndefined();
    // A letter and a combining mark are one letter, typed or stored.
    expect(typeTeamName("a\u0328").name).toBe("\u0105");
    expect(cleanTeamName("a\u0328")).toBe("\u0105");
  });

  it("says what it left out and cuts a name a spelling made longer", () => {
    expect(typeTeamName("Jan 佐藤")).toEqual({ name: "Jan ", missing: true });
    expect(typeTeamName("Щ".repeat(10))).toEqual({ name: "Shch".repeat(4), missing: false });
    expect(cleanTeamName(`${"x".repeat(15)}Щ`)).toBe(`${"x".repeat(15)}S`);
    // The server reads the same letters as the game did.
    expect(cleanTeamName("Шевченко")).toBe("Shevchenko");
  });

  it("reads stored names and colours, with the default for each bad field", () => {
    const stored = {
      teams: [
        {
          name: "  Orzeł @ 1  ",
          outfit: { pants: 0, sleeves: 11, gloves: 3, helmet: 99, skis: "4" },
          members: [
            { name: "  Jan  ", control: "player" },
            { name: "@", control: "cpu", level: 4 },
          ],
        },
      ],
      secondRound: "original",
    };
    const s = parseTeamSettings(stored);
    expect(s.teams[0]?.name).toBe("Orzeł  1");
    expect(s.teams[0]?.outfit).toEqual({ pants: 0, sleeves: 11, gloves: 3, helmet: 9, skis: 4 });
    expect(s.teams[0]?.members[0]).toEqual({ control: "player", level: 2, name: "Jan" });
    expect(s.teams[0]?.members[1]).toEqual({ control: "cpu", level: 4 });
    expect(s.teams[1]).toEqual(DEFAULT_TEAM_SETTINGS.teams[1]);
    // A wrong type for the whole outfit is no colours of its own at all.
    expect(parseTeamSettings({ teams: [{ outfit: "red" }] }).teams[0]?.outfit).toBeUndefined();
    expect(parseTeamSettings({ teams: [{ outfit: null }] }).teams[0]?.outfit).toBeUndefined();
  });

  it("changes one name or outfit without mutating the settings, and takes a default back", () => {
    const teams = DEFAULT_TEAM_SETTINGS.teams;
    const named = teamsWithDetail(teams, 1, "name", "Orzeł");
    expect(named[1]?.name).toBe("Orzeł");
    expect(teams[1]).not.toHaveProperty("name");
    expect(teamsWithDetail(named, 1, "name", undefined)[1]).not.toHaveProperty("name");
    const member = teamsWithMemberName(named, { slot: 1, member: 2 }, "Nowak");
    expect(member[1]?.members[2]?.name).toBe("Nowak");
    expect(member[1]?.members[1]).toBe(teams[1]?.members[1]);
    expect(teamsWithMemberName(member, { slot: 1, member: 2 }, undefined)[1]?.members[2]).not.toHaveProperty("name");
    const outfit = { ...DEFAULT_OUTFIT, pants: 2 };
    const dressed = teamsWithDetail(named, 2, "outfit", outfit);
    expect(dressed[2]?.outfit).toEqual(outfit);
    expect(teamsWithDetail(dressed, 2, "outfit", undefined)[2]).not.toHaveProperty("outfit");
    expect(teams[2]?.outfit).toBeUndefined();
  });
});

describe("the country of a team", () => {
  it("reads a chosen country, or none, and takes the team's own for anything else", () => {
    const stored = { teams: [{ country: "PL" }, { country: null }, { country: "XX" }, { country: 3 }] };
    const read = parseTeamSettings(stored).teams;
    expect(read.map((team) => team.country)).toEqual(["PL", null, undefined, undefined]);
    expect(read[2]).not.toHaveProperty("country");
  });

  it("is chosen for one team and taken back", () => {
    const chosen = teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "country", null);
    expect(chosen.map((team) => team.country)).toEqual([undefined, null, undefined, undefined]);
    expect(teamsWithDetail(chosen, 1, "country", undefined)).toEqual(DEFAULT_TEAM_SETTINGS.teams);
  });
});
