import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, startTeamCompetition } from "../game/competition";
import { RIVALS, TEAM_RIVALS } from "../game/competition-rivals";
import {
  competitorName,
  competitorOutfit,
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
    expect([0, 1, 2, 3].map(teamName)).toEqual(["Drużyna 1", "Finlandia", "Norwegia", "Austria"]);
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
