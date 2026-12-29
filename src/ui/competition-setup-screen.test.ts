import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_COMPETITION_SETTINGS,
  DISQUALIFICATION_RULES,
  type CompetitionKind,
  type CompetitionSettings,
} from "../game/competition";
import { RIVAL_LANDINGS } from "../game/rival-landing";
import { OWN_HILLS } from "../game/hill-choice";
import { DEFAULT_OUTFIT } from "../game/outfit";
import { UI_TEXT } from "../text/ui-text";
import { CompetitionSetupScreen, type ChosenContest } from "./competition-setup-screen";
import type { SetupFolds } from "./setup-parts";

const nothing = () => undefined;
const plain = (text: string): string => text.replaceAll("&nbsp;", "\u00a0");
const rowOf = (markup: string, id: string): string =>
  new RegExp(`<li class="contest-entry">.*?id="${id}".*?</li>`, "su").exec(markup)?.[0] ?? "";

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

function setup(
  kind: CompetitionKind,
  changes: Partial<CompetitionSettings> = {},
  folds: Partial<SetupFolds> = {},
): string {
  const settings: CompetitionSettings = { ...DEFAULT_COMPETITION_SETTINGS, kind, ...changes };
  const view: SetupFolds = {
    folded: {},
    expanded: {},
    onFold: nothing,
    onExpand: nothing,
    ...folds,
  };
  return renderToStaticMarkup(
    createElement(CompetitionSetupScreen, {
      kind,
      hills: OWN_HILLS,
      records: {},
      playerOutfit: DEFAULT_OUTFIT,
      settings,
      onChange: nothing,
      folds: view,
      onStart: nothing,
      onBack: nothing,
      focusOnEntry: false,
      kept: { individual: null, team: null },
      onAskReplace: nothing,
      onReadFile: (): Promise<ChosenContest> => Promise.resolve({ kind: "refused", message: "" }),
      onEditPlayer: nothing,
      onEditRival: nothing,
      onEditTeam: nothing,
    }),
  );
}

describe("the setup of an individual competition", () => {
  it("heads what will be started and shows the counts of its folded sections", () => {
    const html = setup("individual");
    expect(html).toContain(`<h1 class="screen-title" tabindex="-1">${UI_TEXT.competition.kinds.individual}</h1>`);
    expect(html).toContain(UI_TEXT.competition.soloSubtitle);
    expect(html).toContain(UI_TEXT.competition.soloNote);
    expect(html).toContain(`id="hills-title">${UI_TEXT.competition.hills}</span>`);
    expect(html).toContain(`>1 z ${OWN_HILLS.length}<`);
    expect(html).toContain(`id="players-title">${UI_TEXT.competition.players}</span>`);
    expect(html).toContain(`>1 z 8<`);
    expect(html).toContain(`id="rivals-title">${UI_TEXT.competition.cpus}</span>`);
    expect(html).toContain(`>4 z 8<`);
    expect(html).toContain(UI_TEXT.competition.rules);
  });

  it("shows the first hills and a remaining row that counts the rest", () => {
    const html = setup("individual");
    expect(html).toContain(plain(UI_TEXT.competition.remainingHills));
    expect(html).toContain(`>${OWN_HILLS.length - 6}<`);
    expect(html.match(/hill-item-name/gu)?.length).toBe(6);
    const opened = setup("individual", {}, { expanded: { hills: true } });
    expect(opened).not.toContain(UI_TEXT.competition.remainingHills);
    expect(opened.match(/hill-item-name/gu)?.length).toBe(OWN_HILLS.length);
  });

  it("puts the start button in the bottom bar with the count and its reasons when unavailable", () => {
    const nobody = setup("individual", { players: Array(8).fill(false), cpus: [] });
    expect(nobody).toContain(UI_TEXT.competition.start);
    expect(nobody).toContain(UI_TEXT.competition.nobody);
    expect(nobody).toContain('aria-disabled="true"');
    const noHill = setup("individual", { hillIds: [] });
    expect(noHill).toContain(UI_TEXT.competition.noHill);
    expect(noHill).toContain('aria-disabled="true"');
    const ready = setup("individual");
    expect(ready).toContain(UI_TEXT.competition.summary(1));
    expect(ready).toContain('id="contest-start"');
  });

  it("keeps all rules with their choices and the double cup explanation", () => {
    const html = setup("individual");
    for (const rule of DISQUALIFICATION_RULES) {
      expect(html).toContain(UI_TEXT.competition.disqualificationRules[rule]);
    }
    for (const landing of RIVAL_LANDINGS) {
      expect(html).toContain(UI_TEXT.competition.rivalLandings[landing]);
    }
    expect(html).toContain(UI_TEXT.competition.doubleCupNote(false));
    expect(html).not.toContain(UI_TEXT.competition.secondRound);
  });

  it("shows the country's flag in a player's row once one is chosen", () => {
    const base = DEFAULT_COMPETITION_SETTINGS;
    const html = setup("individual", {
      playerDetails: base.playerDetails.map((details, slot) =>
        slot === 0 ? { ...details, country: "CH" as const } : details,
      ),
    });
    expect(rowOf(html, "setup-player-0")).toContain('aria-label="Szwajcaria"');
    expect(rowOf(setup("individual"), "setup-player-0")).not.toContain("flag-icon");
  });

  it("gives every rival and player its own box and a row that opens the editor", () => {
    const html = setup("individual");
    expect(html).toContain(`aria-label="${UI_TEXT.competition.takesPart("Gracz 1")}"`);
    expect(html).toContain('id="setup-player-0"');
    expect(html).toContain('id="setup-rival-0"');
    expect(html).toContain(UI_TEXT.competition.levels[2]);
    expect(html).toContain('id="setup-rival-5"');
  });
});

describe("the setup of a team competition", () => {
  it("shows the teams, hills and rules sections with their counts", () => {
    const html = setup("team");
    expect(html).toContain(UI_TEXT.competition.kinds.team);
    expect(html).toContain(UI_TEXT.competition.teamSubtitle);
    expect(html).toContain(UI_TEXT.competition.teamNote);
    expect(html).toContain(`>4 z 4<`);
    expect(html).toContain(`>1 z ${OWN_HILLS.length}<`);
    expect(html).toContain(UI_TEXT.competition.secondRound);
    expect(html).toContain(UI_TEXT.competition.secondRounds.fis);
    expect(html).toContain(UI_TEXT.competition.teamWatchCpu);
    expect(html).toContain(UI_TEXT.competition.takesPart("Drużyna 1"));
  });

  it("folds a section and keeps the last team on", () => {
    const html = setup("team", {
      team: {
        ...DEFAULT_COMPETITION_SETTINGS.team,
        teams: DEFAULT_COMPETITION_SETTINGS.team.teams.map((t, i) => ({ ...t, on: i === 0 })),
      },
    });
    expect(html).toContain(UI_TEXT.competition.lastTeam);
    expect(html).toContain('id="contest-team-last"');
    const folded = setup("team", {}, { folded: { teams: true } });
    expect(folded).not.toContain('id="setup-team-0"');
  });
});
