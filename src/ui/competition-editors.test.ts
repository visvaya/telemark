import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CPU_LEVEL_SETTINGS, DEFAULT_COMPETITION_SETTINGS, type CompetitionSettings } from "../game/competition";
import { startRun } from "../game/competition-run";
import { keptOf } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { DEFAULT_OUTFIT } from "../game/outfit";
import { DEFAULT_TURNS_SETUP, turnsCompetitionSettings } from "../game/turns";
import { UI_TEXT } from "../text/ui-text";
import { CompetitorEditScreen, CompetitorOutfitScreen } from "./competitor-edit-screen";
import { ContestLeaveScreen, ContestReplaceScreen, ContestResumeScreen } from "./contest-state-screens";
import { TeamEditScreen } from "./team-edit-screen";

const nothing = () => undefined;
beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("document", { fullscreenElement: null, fullscreenEnabled: false });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

const settingsFor = (change: Partial<CompetitionSettings> = {}): CompetitionSettings => ({
  ...DEFAULT_COMPETITION_SETTINGS,
  ...change,
});

describe("the editor of a rival", () => {
  it("offers its name, country, every level and the way to its outfit", () => {
    const html = renderToStaticMarkup(
      createElement(CompetitorEditScreen, {
        place: { kind: "cpu", slot: 0 },
        settings: settingsFor(),
        playerOutfit: DEFAULT_OUTFIT,
        onChange: nothing,
        onEditOutfit: nothing,
        onBack: nothing,
        focusOnEntry: false,
      }),
    );
    expect(html).toContain(UI_TEXT.competition.rivalTitle);
    expect(html).toContain(UI_TEXT.competition.personName);
    expect(html).toContain(UI_TEXT.competition.country);
    expect(html).toContain(UI_TEXT.competition.levelTitle);
    for (const level of CPU_LEVEL_SETTINGS) {
      expect(html).toContain(UI_TEXT.competition.levels[level]);
    }
    expect(html.match(/type="radio"/gu)?.length).toBe(CPU_LEVEL_SETTINGS.length);
    expect(html).toContain(UI_TEXT.competition.changeOutfit);
    expect(html).toContain(UI_TEXT.competition.done);
    expect(html).toContain("1 z 8");
  });

  it("gives a player no level, and its colours a screen of their own", () => {
    const player = renderToStaticMarkup(
      createElement(CompetitorEditScreen, {
        place: { kind: "player", slot: 0 },
        settings: settingsFor(),
        playerOutfit: DEFAULT_OUTFIT,
        onChange: nothing,
        onEditOutfit: nothing,
        onBack: nothing,
        focusOnEntry: false,
      }),
    );
    expect(player).not.toContain(UI_TEXT.competition.levelTitle);
    const outfit = renderToStaticMarkup(
      createElement(CompetitorOutfitScreen, {
        place: { kind: "cpu", slot: 0 },
        settings: settingsFor({
          cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((c, i) => (i === 0 ? { ...c, outfit: DEFAULT_OUTFIT } : c)),
        }),
        playerOutfit: DEFAULT_OUTFIT,
        onChange: nothing,
        onBack: nothing,
        focusOnEntry: false,
      }),
    );
    expect(outfit).toContain(UI_TEXT.outfit.title);
    expect(outfit).toContain(UI_TEXT.competition.defaultColours);
  });
});

describe("the editor of a team", () => {
  it("shows its name, country, jumpers, whole-team control, colours and default colours", () => {
    const html = renderToStaticMarkup(
      createElement(TeamEditScreen, {
        slot: 1,
        settings: settingsFor(),
        playerOutfit: DEFAULT_OUTFIT,
        onChange: nothing,
        onBack: nothing,
        focusOnEntry: false,
      }),
    );
    expect(html).toContain("Finlandia");
    expect(html).toContain(UI_TEXT.competition.teamNameField);
    expect(html).toContain(UI_TEXT.competition.country);
    expect(html).toContain(UI_TEXT.competition.members);
    expect(html).toContain(UI_TEXT.competition.teamControl);
    expect(html).toContain(UI_TEXT.competition.teamControls.cpu);
    expect(html).toContain(UI_TEXT.competition.colours);
    expect(html).toContain(UI_TEXT.competition.defaultColours);
    expect(html).toContain(UI_TEXT.competition.done);
    expect(html).toContain(`2 z 4`);
    expect(html.match(/contest-member-row/gu)?.length).toBe(4);
  });
});

describe("the editor of a team that does not take part", () => {
  it("numbers its unnamed players as they will be once the team takes part, without changing the settings", () => {
    const base = settingsFor();
    const settings: CompetitionSettings = {
      ...base,
      kind: "team",
      team: {
        ...base.team,
        teams: base.team.teams.map((team, slot) =>
          slot === 2
            ? { ...team, on: false, members: team.members.map((member) => ({ ...member, control: "player" })) }
            : team,
        ),
      },
    };
    const before = JSON.stringify(settings);
    const html = renderToStaticMarkup(
      createElement(TeamEditScreen, {
        slot: 2,
        settings,
        playerOutfit: DEFAULT_OUTFIT,
        onChange: nothing,
        onBack: nothing,
        focusOnEntry: false,
      }),
    );
    for (const number of [2, 3, 4, 5]) expect(html).toContain(`<span class="row-main">Gracz ${number}</span>`);
    expect(html).not.toContain('<span class="row-main">Gracz 1</span>');
    expect(JSON.stringify(settings)).toBe(before);
  });
});

describe("the screens of a saved competition and of leaving", () => {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");

  it("offers resume, new competition and back with the saved line, and says why a resume failed", () => {
    const run = startRun([hill], settingsFor(), 5, () => 1, "centimetre");
    if (!run) throw new Error("no run");
    const saved = keptOf(run, "board");
    const html = renderToStaticMarkup(
      createElement(ContestResumeScreen, {
        kind: "individual",
        saved,
        hills: OWN_HILLS,
        onResume: () => "Brakuje skoczni",
        onNew: nothing,
        onBack: nothing,
        focusOnEntry: false,
        saveKept: true,
      }),
    );
    expect(html).toContain(UI_TEXT.competition.kinds.individual);
    expect(html).toContain(UI_TEXT.competition.resume);
    expect(html).toContain(UI_TEXT.competition.newCompetition);
    expect(html).toContain(UI_TEXT.competition.newCompetitionNote);
    expect(html).toContain(UI_TEXT.back);
    expect(html).toContain(UI_TEXT.screenBar.onThisDevice);
    expect(html).toContain('<p class="note error" role="status"></p>');
    const notKept = renderToStaticMarkup(
      createElement(ContestResumeScreen, {
        kind: "individual",
        saved,
        hills: OWN_HILLS,
        onResume: () => "Brakuje skoczni",
        onNew: nothing,
        onBack: nothing,
        focusOnEntry: false,
        saveKept: false,
      }),
    );
    expect(notKept).toContain(UI_TEXT.screenBar.notStored);
    expect(notKept).not.toContain(UI_TEXT.screenBar.onThisDevice);
  });

  it("asks before replacing with the safe answer at the cursor and before leaving competition", () => {
    const replace = renderToStaticMarkup(
      createElement(ContestReplaceScreen, {
        title: "Indywidualne",
        kept: "Puchar Świata, 4 z 13",
        where: "4 z 13",
        onConfirm: nothing,
        onSaved: nothing,
        onBack: nothing,
        focusOnEntry: false,
        saveKept: true,
      }),
    );
    expect(replace).toContain(UI_TEXT.competition.replaceTitle);
    expect(replace).toContain(UI_TEXT.competition.replaceQuestion("Puchar Świata, 4 z 13"));
    expect(replace).toContain(UI_TEXT.competition.replaceDelete("4 z 13"));
    expect(replace).toContain(UI_TEXT.competition.replaceNo);
    expect(replace).toContain(UI_TEXT.competition.replaceYes);
    expect(replace).toContain("main-action");

    const run = startRun([hill], settingsFor(), 5, () => 1, "centimetre");
    if (!run) throw new Error("no run");
    const leave = renderToStaticMarkup(
      createElement(ContestLeaveScreen, {
        run,
        onBack: nothing,
        onLeave: nothing,
        onEnd: nothing,
        focusOnEntry: false,
        saveKept: true,
      }),
    );
    expect(leave).toContain(UI_TEXT.competition.abandonQuestion);
    expect(leave).toContain(`>${UI_TEXT.competition.kinds.individual}</h1>`);
    expect(leave).not.toContain(`>${UI_TEXT.competition.cupTitle}</h1>`);
    expect(leave).toContain(UI_TEXT.competition.abandonBack);
    expect(leave).toContain(UI_TEXT.competition.abandonLeave);
    expect(leave).toContain(UI_TEXT.competition.abandonLeaveNote);
    expect(leave).toContain(UI_TEXT.competition.abandonEnd);
    expect(leave).toContain(UI_TEXT.competition.abandonEndNote);
  });

  it("names turns on one device on the resume screen and the question before leaving", () => {
    const settings = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, DEFAULT_TURNS_SETUP.players, hill.id);
    const run = startRun([hill], settings, 5, () => 1, "centimetre");
    if (!run) throw new Error("no run");
    const resume = renderToStaticMarkup(
      createElement(ContestResumeScreen, {
        kind: "individual",
        saved: keptOf(run, "board"),
        hills: OWN_HILLS,
        onResume: () => null,
        onNew: nothing,
        onBack: nothing,
        focusOnEntry: false,
        saveKept: true,
      }),
    );
    expect(resume).toContain(`>${UI_TEXT.menu.multiplayer}</h1>`);
    expect(resume).not.toContain(`>${UI_TEXT.competition.kinds.individual}</h1>`);
    const leave = renderToStaticMarkup(
      createElement(ContestLeaveScreen, {
        run,
        onBack: nothing,
        onLeave: nothing,
        onEnd: nothing,
        focusOnEntry: false,
        saveKept: true,
      }),
    );
    expect(leave).toContain(`>${UI_TEXT.menu.multiplayer}</h1>`);
    expect(leave).not.toContain(`>${UI_TEXT.competition.kinds.individual}</h1>`);
  });
});
