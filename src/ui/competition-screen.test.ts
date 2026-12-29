import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun, withScore } from "../game/competition-run";
import { OWN_HILLS } from "../game/hill-choice";
import type { PointsRule } from "../sim/jump-logic";
import { CompetitionScreen } from "./competition-screen";
import { CupStandingsScreen } from "./cup-screens";

const hill = OWN_HILLS[0];
// The board asks how the pointer works, for its file button.
beforeAll(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));
afterAll(() => vi.unstubAllGlobals());

const nothing = () => undefined;

/** The board of a competition counting by `rule`, after the player's jump. */
function board(rule: PointsRule): string {
  if (!hill) throw new Error("no hill");
  const run = startRun([hill], DEFAULT_COMPETITION_SETTINGS, 5, () => 1, rule);
  if (run === null) throw new Error("no run");
  return renderToStaticMarkup(
    createElement(CompetitionScreen, {
      run: withScore(run, { distanceM: 90.5, points: Math.fround(101.53), fell: false }),
      record: undefined,
      onNext: nothing,
      onAgain: nothing,
      onStandings: nothing,
      onMenu: nothing,
      onLeave: nothing,
      focusOnEntry: false,
      halfMetres: false,
    }),
  );
}

describe("the points on the board", () => {
  it("are written as the competition counts them", () => {
    expect(board("centimetre")).toContain("101,53 pkt");
    expect(board("dsj2")).toContain("101,5 pkt");
    expect(board("dsj2")).not.toContain("101,53");
  });
});

describe("a fall on the board", () => {
  it("shows its distance beside the word for a fall", () => {
    if (!hill) throw new Error("no hill");
    const run = startRun([hill], DEFAULT_COMPETITION_SETTINGS, 5, () => 1, "centimetre");
    if (run === null) throw new Error("no run");
    const shown = renderToStaticMarkup(
      createElement(CompetitionScreen, {
        run: withScore(run, { distanceM: 81, points: Math.fround(69), fell: true }),
        record: undefined,
        onNext: nothing,
        onAgain: nothing,
        onStandings: nothing,
        onMenu: nothing,
        onLeave: nothing,
        focusOnEntry: false,
        halfMetres: false,
      }),
    );
    expect(shown).toMatch(
      /<td role="cell" class="contest-jump contest-jump-1 contest-fell"><span class="contest-distance">81,0<span class="contest-unit"> m<\/span><\/span> <span class="contest-fell">upadek<\/span>/u,
    );
  });
});

describe("the detail of a team on the board", () => {
  it("shows the jump and its points for the round shown", () => {
    if (!hill) throw new Error("no hill");
    const base = DEFAULT_COMPETITION_SETTINGS;
    const settings = {
      ...base,
      kind: "team" as const,
      team: {
        ...base.team,
        watchCpu: true,
        teams: base.team.teams.map((team, slot) => ({ ...team, on: slot === 0 })),
      },
    };
    const start = startRun([hill], settings, 5, () => 1, "centimetre");
    if (start === null) throw new Error("no run");
    const run = withScore(start, { distanceM: 90.5, points: Math.fround(100), fell: false });
    const markup = renderToStaticMarkup(
      createElement(CompetitionScreen, {
        run,
        record: undefined,
        onNext: nothing,
        onAgain: nothing,
        onStandings: nothing,
        onMenu: nothing,
        onLeave: nothing,
        focusOnEntry: false,
        halfMetres: false,
      }),
    );
    expect(markup).toContain('<caption class="sr-only">Skoki drużyny</caption>');
    expect(markup).toContain(
      '<th role="columnheader" scope="col" class="contest-jump contest-jump-1" aria-label="Odległość"><span aria-hidden="true">Odległość</span></th>',
    );
    expect(markup).toContain('<span class="contest-distance">90,5<span class="contest-unit"> m</span></span>');
    expect(markup).toContain('<span class="contest-total-value">100,00</span>');
  });
});

describe("the title of the board", () => {
  it("names a single individual competition by its kind, not as a cup", () => {
    const shown = board("centimetre");
    expect(shown).toContain(">Indywidualne</h1>");
    expect(shown).not.toContain(">Puchar Świata</h1>");
  });
});

describe("the boards rendered for a screen reader", () => {
  it("draw a team competition as a teams table and the selected team's jumpers", () => {
    if (!hill) throw new Error("no hill");
    const settings = { ...DEFAULT_COMPETITION_SETTINGS, kind: "team" as const };
    const run = startRun([hill], settings, 5, () => 1, "centimetre");
    if (run === null) throw new Error("no run");
    const markup = renderToStaticMarkup(
      createElement(CompetitionScreen, {
        run,
        record: undefined,
        onNext: nothing,
        onAgain: nothing,
        onStandings: nothing,
        onMenu: nothing,
        onLeave: nothing,
        focusOnEntry: false,
        halfMetres: false,
      }),
    );
    expect(markup).toContain(
      '<table role="table" class="contest-table contest-team-table rounds-1"><caption id="contest-caption" class="sr-only">Wyniki w trakcie 1. serii</caption>',
    );
    expect(markup).toContain('aria-describedby="contest-caption"');
    expect(markup).toContain('<caption class="sr-only">Skoki drużyny</caption>');
    expect(markup).toContain('aria-expanded="true"');
  });

  it("head the cup standings with the classification and name the table for a screen reader", () => {
    if (!hill) throw new Error("no hill");
    const second = OWN_HILLS[1];
    if (!second) throw new Error("second hill expected");
    const run = startRun([hill, second], DEFAULT_COMPETITION_SETTINGS, 5, () => 1, "centimetre");
    if (run === null) throw new Error("no run");
    const markup = renderToStaticMarkup(
      createElement(CupStandingsScreen, {
        run,
        onNext: nothing,
        onEnd: nothing,
        onLeave: nothing,
        onFinish: nothing,
        focusOnEntry: false,
      }),
    );
    expect(markup).toContain('<h2 class="contest-heading-title">Klasyfikacja</h2>');
    expect(markup).toContain('<caption class="sr-only">Klasyfikacja Pucharu</caption>');
    expect(markup).toContain("Następny konkurs");
  });
});
