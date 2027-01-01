import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, MAX_CHOSEN_HILL_COUNT, type CompetitionSettings } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf, type SavedContest } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { DEFAULT_OUTFIT } from "../game/outfit";
import { DEFAULT_TEAM_SETTINGS, teamsWithMemberName, teamsWithDetail } from "../game/team-competition";
import { CONTEST_FILE_MAX_BYTES, contestFileName, contestFileText, readContestFile } from "./contest-file";

const everybody: CompetitionSettings = {
  ...DEFAULT_COMPETITION_SETTINGS,
  players: DEFAULT_COMPETITION_SETTINGS.players.map(() => true),
  cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((c) => ({ ...c, on: true })),
};

function kept(count: number): SavedContest {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  let n = 0;
  const run = startRun(
    Array.from({ length: count }, () => hill),
    everybody,
    7,
    () => ++n,
    "dsj2",
  );
  if (!run) throw new Error("no run");
  return keptOf(run, "board");
}

const now = new Date(2026, 9, 19, 8, 5, 30);

describe("a competition file", () => {
  const contest = kept(2);

  it("reads back what it wrote", () => {
    expect(readContestFile(contestFileText(contest, now))).toEqual({
      ok: true,
      contest: structuredClone(contest),
    });
    const head = `{"kind":"telemark-zawody","schemaVersion":1,"savedAt":"${now.toISOString()}","contest":{`;
    expect(contestFileText(contest, now).startsWith(head)).toBe(true);
  });

  it("writes a competition counted to the centimetre under a version an older game calls newer", () => {
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], everybody, 7, () => 1, "centimetre") : null;
    if (!run) throw new Error("no run");
    const exact = keptOf(run, "board");
    const text = contestFileText(exact, now);
    expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":5,')).toBe(true);
    expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(exact) });
  });

  it("writes a team competition under a version an older game calls newer", () => {
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], { ...everybody, kind: "team" }, 7, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    const team = keptOf(run, "board");
    const text = contestFileText(team, now);
    expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":2,')).toBe(true);
    expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(team) });
  });

  it("writes a team cup under a version released games call newer, as they would call it damaged", () => {
    const [first, second] = OWN_HILLS;
    const run = first && second ? startRun([first, second], { ...everybody, kind: "team" }, 7, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    const cup = keptOf(run, "board");
    const text = contestFileText(cup, now);
    expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":3,')).toBe(true);
    expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(cup) });
  });

  it("writes a competition under the FIS rule under the newer version too, and reads it back", () => {
    const hill = OWN_HILLS[0];
    const run = hill ? startRun([hill], { ...everybody, disqualification: "fis" }, 7, () => 1, "dsj2") : null;
    if (!run) throw new Error("no run");
    const fis = keptOf(run, "board");
    const text = contestFileText(fis, now);
    expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":2,')).toBe(true);
    expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(fis) });
  });

  it("opens a file that carries the mark of players taking turns, which earlier releases wrote", () => {
    const file: unknown = JSON.parse(contestFileText(contest, now));
    const marked = JSON.stringify(file).replace('"settings":{', '"settings":{"turns":true,');
    expect(marked).toContain('"turns":true');
    const read = readContestFile(marked);
    expect(read).toStrictEqual({ ok: true, contest: structuredClone(contest) });
  });

  it("keeps version 1 for an individual competition that only carries edited teams", () => {
    const teams = teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "name", "Orły");
    const hill = OWN_HILLS[0];
    const run = hill
      ? startRun([hill], { ...everybody, team: { ...everybody.team, teams } }, 7, () => 1, "dsj2")
      : null;
    if (run === null) throw new Error("no run");
    const text = contestFileText(keptOf(run, "board"), now);
    expect(JSON.parse(text)).toMatchObject({ schemaVersion: 1 });
    // What the player wrote for their teams does not leave the device with a competition that has none.
    expect(text).not.toContain("Orły");
  });

  it("writes a team with names and colours under a newer version, and reads it back", () => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    let teams = teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "name", "Orły");
    teams = teamsWithMemberName(teams, { slot: 1, member: 0 }, "Bolek");
    teams = teamsWithDetail(teams, 1, "outfit", { ...DEFAULT_OUTFIT, pants: 1 });
    const settings: CompetitionSettings = {
      ...everybody,
      kind: "team",
      team: { ...everybody.team, teams },
    };
    const run = startRun([hill], settings, 7, () => 1, "dsj2");
    if (!run) throw new Error("no run");
    const teamContest = keptOf(run, "board");
    const text = contestFileText(teamContest, now);
    expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":4,')).toBe(true);
    expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(teamContest) });
  });

  it.each(["dsj2", "centimetre"] as const)(
    "writes a team with a country of its own under a version an older game calls newer (%s points)",
    (pointsRule) => {
      const hill = OWN_HILLS[0];
      const teams = teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "country", null);
      const settings: CompetitionSettings = { ...everybody, kind: "team", team: { ...everybody.team, teams } };
      const run = hill ? startRun([hill], settings, 7, () => 1, pointsRule) : null;
      if (!run) throw new Error("no run");
      const own = keptOf(run, "board");
      const text = contestFileText(own, now);
      expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":6,')).toBe(true);
      expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(own) });
      // An individual competition only carries the teams, so their countries stay on the device.
      const single = contestFileText({ ...own, settings: { ...own.settings, kind: "individual" } }, now);
      expect(single).not.toContain('"country"');
    },
  );

  it("writes a jumper with details of its own under a version an older game calls newer", () => {
    const hill = OWN_HILLS[0];
    const playerDetails = everybody.playerDetails.map((_none, i) => (i === 1 ? { name: "Bolek" } : {}));
    const run = hill ? startRun([hill], { ...everybody, playerDetails }, 7, () => 1, "centimetre") : null;
    if (!run) throw new Error("no run");
    const own = keptOf(run, "board");
    const text = contestFileText(own, now);
    expect(text.startsWith('{"kind":"telemark-zawody","schemaVersion":7,')).toBe(true);
    expect(readContestFile(text)).toEqual({ ok: true, contest: structuredClone(own) });
    // A team competition only carries them, so they stay on the device.
    const cpus = own.settings.cpus.map((cpu) => ({ ...cpu, country: "PL" as const }));
    const team = contestFileText({ ...own, settings: { ...own.settings, kind: "team", cpus } }, now);
    expect(team).not.toContain('"Bolek"');
    expect(team).not.toContain('"country"');
  });

  it("keeps the lower version for details of those who do not take part", () => {
    const hill = OWN_HILLS[0];
    const players = everybody.players.map((_on, i) => i === 0);
    const playerDetails = everybody.playerDetails.map((_none, i) => (i === 1 ? { name: "Bolek" } : {}));
    const cpus = everybody.cpus.map((cpu, i) => (i === 0 ? { ...cpu, on: false, country: "PL" as const } : cpu));
    let teams = teamsWithDetail(DEFAULT_TEAM_SETTINGS.teams, 1, "country", "PL");
    teams = teamsWithDetail(teams, 1, "name", "Orły").map((team, i) => (i === 1 ? { ...team, on: false } : team));
    for (const [kind, version] of [
      ["individual", 1],
      ["team", 2],
    ] as const) {
      const settings = { ...everybody, kind, players, playerDetails, cpus, team: { ...everybody.team, teams } };
      const run = hill ? startRun([hill], settings, 7, () => 1, "dsj2") : null;
      if (!run) throw new Error("no run");
      const text = contestFileText(keptOf(run, "board"), now);
      expect(JSON.parse(text)).toMatchObject({ schemaVersion: version });
    }
  });

  it("is named by the local day and time to the second", () => {
    expect(contestFileName(now, "zawody")).toBe("telemark-zawody_2026-10-19_08-05-30.json");
    expect(contestFileName(now, "contest")).toBe("telemark-contest_2026-10-19_08-05-30.json");
  });

  it("stays far under its size limit at the most competitions and competitors", () => {
    const largest = contestFileText(kept(2 * MAX_CHOSEN_HILL_COUNT), now);
    expect(largest.length).toBeLessThan(CONTEST_FILE_MAX_BYTES / 10);
  });

  it("reads back a double cup over as many hills as the setup lets a player choose", () => {
    const largest = kept(2 * MAX_CHOSEN_HILL_COUNT);
    expect(readContestFile(contestFileText(largest, now))).toEqual({ ok: true, contest: structuredClone(largest) });
  });

  it.each([
    ["invalid JSON", "{", "notContest"],
    ["another kind", JSON.stringify({ kind: "telemark-replays", schemaVersion: 1, contest }), "notContest"],
    ["no kind", JSON.stringify({ schemaVersion: 1, contest }), "notContest"],
    ["a newer version", JSON.stringify({ kind: "telemark-zawody", schemaVersion: 8, contest }), "newer"],
    ["a version of zero", JSON.stringify({ kind: "telemark-zawody", schemaVersion: 0, contest }), "damaged"],
    ["a version between two", JSON.stringify({ kind: "telemark-zawody", schemaVersion: 1.5, contest }), "damaged"],
    ["a version as a string", JSON.stringify({ kind: "telemark-zawody", schemaVersion: "1", contest }), "damaged"],
    ["no contest", JSON.stringify({ kind: "telemark-zawody", schemaVersion: 1 }), "damaged"],
    [
      "a broken contest",
      JSON.stringify({ kind: "telemark-zawody", schemaVersion: 1, contest: { ...contest, roundStarted: 1 } }),
      "damaged",
    ],
    ["a number past the range of JSON", contestFileText(contest, now).replace('"index":0', '"index":1e999'), "damaged"],
    ["a 10 MB string", `"${"x".repeat(10_000_000)}"`, "notContest"],
  ])("refuses %s", (_name, text, refusal) => {
    expect(readContestFile(text)).toEqual({ ok: false, refusal });
  });
});
