import { afterAll, describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, startCompetition, startTeamCompetition } from "../game/competition";
import { RIVALS, TEAM_RIVALS } from "../game/competition-rivals";
import { DEFAULT_OUTFIT } from "../game/outfit";
import { teamsWithMemberName, teamsWithTeamOn, TEAM_COUNT, TEAM_SIZE, teamsWithDetail } from "../game/team-competition";
import { LANGUAGE_IDS } from "../text/language";
import type { Messages } from "../text/messages";
import { setTexts } from "../text/ui-text";
import {
  competitorCountry,
  competitorName,
  competitorOutfit,
  competitorRecordHolder,
  rivalsOf,
  teamCountry,
  teamName,
} from "./competition-names";

const CATALOGS = import.meta.glob<{ messages: Messages }>("../text/locales/*.ts", { eager: true });

const record = { form1: 0, form2: 0, talent1: 0, talent2: 0, level: 2 };

describe("competitor names", () => {
  it("name a computer jumper in full and a player by number", () => {
    expect(competitorName({ kind: "cpu", slot: 3, record }, RIVALS)).toBe("Kenji Morioka");
    expect(competitorName({ kind: "cpu", slot: 0, record }, RIVALS)).toBe("Aatu Lehtovaara");
    expect(competitorName({ kind: "player", slot: 1 }, RIVALS)).toBe("Gracz 2");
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
    expect([0, 1, 2, 3].map((slot) => teamCountry(slot))).toEqual([null, "FI", "NO", "AT"]);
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
    let teams = teamsWithDetail(base, 1, "name", "Orły");
    teams = teamsWithMemberName(teams, { slot: 1, member: 0 }, "Bolek");
    teams = teamsWithMemberName(teams, { slot: 0, member: 0 }, "Ala");
    expect(teamName(1, teams)).toBe("Orły");
    expect(teamCountry(1)).toBe("FI");
    expect(competitorName({ kind: "cpu", slot: 4, record: cpuRecord }, TEAM_RIVALS, teams)).toBe("Bolek");
    expect(competitorName({ kind: "player", slot: 0 }, TEAM_RIVALS, teams)).toBe("Ala");
    // A computer jumper's own name of two words shortens in a record.
    const twoWords = teamsWithMemberName(teams, { slot: 2, member: 1 }, "Jan Kowalski");
    expect(competitorRecordHolder({ kind: "cpu", slot: 9, record: cpuRecord }, TEAM_RIVALS, twoWords)).toBe(
      "J. Kowalski",
    );
    // Without an edited name the default stays.
    expect(competitorName({ kind: "cpu", slot: 8, record: cpuRecord }, TEAM_RIVALS, teams)).toBe("Lars Hovden");
  });

  it("dresses a team in its own colours, the player's team in the player's own until it has some", () => {
    const state = startTeamCompetition(DEFAULT_COMPETITION_SETTINGS.team, "original", 1);
    const own = { pants: 1, sleeves: 1, gloves: 1, helmet: 1, skis: 1 };
    const edited = { ...DEFAULT_OUTFIT, pants: 5, sleeves: 6 };
    const teams = teamsWithDetail(DEFAULT_COMPETITION_SETTINGS.team.teams, 0, "outfit", edited);
    for (const { slot, members } of state.team?.teams ?? []) {
      const colours = members.map((c) => competitorOutfit(state, c, own, teams));
      expect(colours).toEqual(Array.from({ length: 4 }, () => (slot === 0 ? edited : TEAM_RIVALS[slot * 4]?.outfit)));
    }
    expect(competitorOutfit(state, state.team?.teams.find((t) => t.slot === 0)?.members[0] ?? 0, own)).toEqual(own);
  });
});

describe("a team's chosen country", () => {
  const base = DEFAULT_COMPETITION_SETTINGS.team.teams;

  it("takes the place of the team's own, in the flag and in the default name", () => {
    const polish = teamsWithDetail(base, 1, "country", "PL");
    expect([teamCountry(1, polish), teamName(1, polish)]).toEqual(["PL", "Polska"]);
    const none = teamsWithDetail(base, 1, "country", null);
    expect([teamCountry(1, none), teamName(1, none)]).toEqual([null, "Drużyna 2"]);
    const player = teamsWithDetail(base, 0, "country", "SE");
    expect([teamCountry(0, player), teamName(0, player)]).toEqual(["SE", "Szwecja"]);
    // A renamed team keeps its flag.
    const renamed = teamsWithDetail(polish, 1, "name", "Orły");
    expect([teamCountry(1, renamed), teamName(1, renamed)]).toEqual(["PL", "Orły"]);
  });

  it("tells two teams of one country apart by their places, while both take part under that name", () => {
    const two = teamsWithDetail(base, 0, "country", "FI");
    expect([teamName(0, two), teamName(1, two)]).toEqual(["Finlandia 1", "Finlandia 2"]);
    expect(teamName(0, teamsWithDetail(two, 1, "name", "Orły"))).toBe("Finlandia");
    const off = teamsWithTeamOn(two, 1, false);
    expect([teamName(0, off), teamName(1, off)]).toEqual(["Finlandia", "Finlandia"]);
  });

  it("flies over every jumper of the team, and without a choice over the computer's alone", () => {
    const team = startTeamCompetition(DEFAULT_COMPETITION_SETTINGS.team, "original", 1);
    const player = { kind: "player", slot: 0 } as const;
    const finn = { kind: "cpu", slot: 4, record } as const;
    const flags = (teams?: typeof base) => [player, finn].map((c) => competitorCountry(c, rivalsOf(team), teams));
    expect(flags()).toEqual([null, "FI"]);
    expect(flags(base)).toEqual([null, "FI"]);
    expect(flags(teamsWithDetail(teamsWithDetail(base, 0, "country", "PL"), 1, "country", "SE"))).toEqual(["PL", "SE"]);
    expect(flags(teamsWithDetail(base, 1, "country", null))).toEqual([null, null]);
  });
});

describe("a jumper's own details in an individual competition", () => {
  const colours = { ...DEFAULT_OUTFIT, pants: 5 };
  const own = { pants: 1, sleeves: 1, gloves: 1, helmet: 1, skis: 1 };
  const { playerDetails, cpus } = DEFAULT_COMPETITION_SETTINGS;
  const chosen = {
    playerDetails: playerDetails.map((none, i) => (i === 1 ? { name: "Jan Mucha", country: "PL" as const } : none)),
    cpus: cpus.map((cpu, i) => (i === 3 ? { ...cpu, name: "Adam Orzeł", country: null, outfit: colours } : cpu)),
  };
  const state = startCompetition(DEFAULT_COMPETITION_SETTINGS, 1);
  const player = { kind: "player", slot: 1 } as const;
  const rival = { kind: "cpu", slot: 3, record } as const;

  it("show its name, country and colours, and keep a record under the name", () => {
    expect([player, rival].map((c) => competitorName(c, RIVALS, chosen))).toEqual(["Jan Mucha", "Adam Orzeł"]);
    expect([player, rival].map((c) => competitorRecordHolder(c, RIVALS, chosen))).toEqual(["Jan Mucha", "A. Orzeł"]);
    expect([player, rival].map((c) => competitorCountry(c, RIVALS, chosen))).toEqual(["PL", null]);
    const index = state.competitors.findIndex((c) => c.kind === "cpu" && c.slot === 3);
    expect(competitorOutfit(state, index, own, chosen)).toEqual(colours);
  });

  it("leave the others as they were", () => {
    const other = { kind: "cpu", slot: 0, record } as const;
    expect(competitorName(other, RIVALS, chosen)).toBe("Aatu Lehtovaara");
    expect(competitorCountry(other, RIVALS, chosen)).toBe("FI");
    expect(competitorRecordHolder({ kind: "player", slot: 0 }, RIVALS, chosen)).toBe(1);
    const first = state.competitors.findIndex((c) => c.kind === "player");
    expect(competitorOutfit(state, first, own, chosen)).toEqual(own);
  });
});

describe("the default names of the players", () => {
  afterAll(() => {
    const polish = CATALOGS["../text/locales/pl.ts"];
    if (polish) setTexts("pl", polish.messages);
  });

  it.each(LANGUAGE_IDS)("name all the players whole in %s", (language) => {
    const messages = CATALOGS[`../text/locales/${language}.ts`]?.messages;
    if (!messages) throw new Error(`no catalog for ${language}`);
    setTexts(language, messages);
    const players = Array.from({ length: TEAM_COUNT * TEAM_SIZE }, (_v, slot) => ({ kind: "player", slot }) as const);
    expect(players.map((player) => competitorName(player, RIVALS))).toEqual(
      players.map(({ slot }) => messages.competition.playerName(slot + 1)),
    );
  });
});
