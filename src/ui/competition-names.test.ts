import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, startTeamCompetition } from "../game/competition";
import { RIVALS, TEAM_RIVALS } from "../game/competition-rivals";
import { DEFAULT_OUTFIT } from "../game/outfit";
import { teamsWithMemberName, teamsWithTeamName, teamsWithTeamOutfit } from "../game/team-competition";
import {
  competitorName,
  competitorOutfit,
  competitorRecordHolder,
  competitorShortName,
  rivalsOf,
  teamCountry,
  teamName,
} from "./competition-names";

const record = { form1: 0, form2: 0, talent1: 0, talent2: 0, level: 2 };

describe("competitor names", () => {
  it("shorten a computer jumper to the initial and the surname, and keep a player's name", () => {
    expect(competitorName({ kind: "cpu", slot: 3, record }, RIVALS)).toBe("Kenji Morioka");
    expect(competitorShortName({ kind: "cpu", slot: 3, record }, RIVALS)).toBe("K. Morioka");
    expect(competitorShortName({ kind: "cpu", slot: 0, record }, RIVALS)).toBe("A. Lehtovaara");
    expect(competitorShortName({ kind: "player", slot: 1 }, RIVALS)).toBe("Gracz 2");
    expect(competitorShortName(undefined, RIVALS)).toBe("");
  });

  it("keep a record under a name, or under the number of a player who has none", () => {
    expect(competitorRecordHolder({ kind: "cpu", slot: 3, record }, RIVALS)).toBe("K. Morioka");
    expect(competitorRecordHolder({ kind: "player", slot: 1 }, RIVALS)).toBe(2);
  });

  it("name the computer jumpers of a team competition by team place and member", () => {
    const team = startTeamCompetition(DEFAULT_COMPETITION_SETTINGS.team, "original", 1);
    const names = (slot: number) => competitorName({ kind: "cpu", slot, record }, rivalsOf(team));
    expect([0, 1, 2, 3].map(names)).toEqual(["Jonas Kellerhals", "Tomasz Wierzbicki", "Matej Brezar", "Kenji Morioka"]);
    expect([4, 8, 12, 15].map(names)).toEqual([
      "Aatu Lehtovaara",
      "Lars Hovden",
      "Florian Hasenauer",
      "Tobias Wiesenegger",
    ]);
    expect([0, 1, 2, 3].map((slot) => teamName(slot))).toEqual(["Drużyna 1", "Finlandia", "Norwegia", "Austria"]);
    expect([0, 1, 2, 3].map(teamCountry)).toEqual([null, "FI", "NO", "AT"]);
    expect(new Set(TEAM_RIVALS.map((r) => r.name)).size).toBe(16);
  });

  it("dress a team alike: the player's in the player's own colours, the others in their country's", () => {
    const team = startTeamCompetition(DEFAULT_COMPETITION_SETTINGS.team, "original", 1);
    const own = { pants: 1, sleeves: 1, gloves: 1, helmet: 1, skis: 1 };
    for (const { slot, members } of team.team?.teams ?? []) {
      const colours = members.map((c) => competitorOutfit(team, c, own));
      expect(colours).toEqual(Array.from({ length: 4 }, () => (slot === 0 ? own : TEAM_RIVALS[slot * 4]?.outfit)));
    }
  });
});

describe("custom team and competitor names and colours", () => {
  const cpuRecord = { form1: 0, form2: 0, talent1: 0, talent2: 0, level: 2 };

  it("shows the edited names where the default ones showed, and keeps a renamed team's flag", () => {
    const base = DEFAULT_COMPETITION_SETTINGS.team.teams;
    let teams = teamsWithTeamName(base, 1, "Orły");
    teams = teamsWithMemberName(teams, { slot: 1, member: 0 }, "Bolek");
    teams = teamsWithMemberName(teams, { slot: 0, member: 0 }, "Ala");
    expect(teamName(1, teams)).toBe("Orły");
    expect(teamCountry(1)).toBe("FI");
    expect(competitorName({ kind: "cpu", slot: 4, record: cpuRecord }, TEAM_RIVALS, teams)).toBe("Bolek");
    expect(competitorShortName({ kind: "cpu", slot: 4, record: cpuRecord }, TEAM_RIVALS, teams)).toBe("Bolek");
    expect(competitorName({ kind: "player", slot: 0 }, TEAM_RIVALS, teams)).toBe("Ala");
    expect(competitorShortName({ kind: "player", slot: 0 }, TEAM_RIVALS, teams)).toBe("Ala");
    // A computer jumper's own name of two words shortens where room is short.
    const twoWords = teamsWithMemberName(teams, { slot: 2, member: 1 }, "Jan Kowalski");
    expect(competitorShortName({ kind: "cpu", slot: 9, record: cpuRecord }, TEAM_RIVALS, twoWords)).toBe("J. Kowalski");
    // Without an edited name the default stays.
    expect(competitorName({ kind: "cpu", slot: 8, record: cpuRecord }, TEAM_RIVALS, teams)).toBe("Lars Hovden");
  });

  it("dresses a team in its own colours, the player's team in the player's own until it has some", () => {
    const state = startTeamCompetition(DEFAULT_COMPETITION_SETTINGS.team, "original", 1);
    const own = { pants: 1, sleeves: 1, gloves: 1, helmet: 1, skis: 1 };
    const edited = { ...DEFAULT_OUTFIT, pants: 5, sleeves: 6 };
    const teams = teamsWithTeamOutfit(DEFAULT_COMPETITION_SETTINGS.team.teams, 0, edited);
    for (const { slot, members } of state.team?.teams ?? []) {
      const colours = members.map((c) => competitorOutfit(state, c, own, teams));
      expect(colours).toEqual(Array.from({ length: 4 }, () => (slot === 0 ? edited : TEAM_RIVALS[slot * 4]?.outfit)));
    }
    expect(competitorOutfit(state, state.team?.teams.find((t) => t.slot === 0)?.members[0] ?? 0, own)).toEqual(own);
  });
});
