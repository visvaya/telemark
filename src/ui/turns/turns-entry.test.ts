import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../../game/competition";
import { startRun, withNextRound, withScore } from "../../game/competition-run";
import { OWN_HILLS } from "../../game/hill-choice";
import { DEFAULT_TURNS_SETUP, turnsCompetitionSettings } from "../../game/turns";
import type { SetupFolds } from "../setup-parts";
import { UI_TEXT } from "../../text/ui-text";
import { TurnsApp } from "./turns-entry";

const hill = OWN_HILLS[0];
const nothing = () => undefined;
const folds: SetupFolds = { folded: {}, expanded: {}, onFold: nothing, onExpand: nothing };

/** The result screen of a game of turns where every jump was disqualified. */
function allDisqualified(): string {
  if (!hill) throw new Error("no hill");
  const settings = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, DEFAULT_TURNS_SETUP.players, hill.id);
  let run = startRun([hill], settings, 7, () => 1, "centimetre");
  if (run === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 0, points: 0, fell: false };
  for (let jump = 0; jump < 4; jump++) {
    if (jump === 2) run = withNextRound(run);
    run = withScore(run, score);
  }
  return renderToStaticMarkup(
    createElement(TurnsApp, {
      screen: { kind: "turns" },
      hills: [hill],
      competition: { ...DEFAULT_COMPETITION_SETTINGS, kind: "individual" },
      turns: DEFAULT_TURNS_SETUP,
      records: {},
      folds,
      onTurnsChange: nothing,
      onStart: nothing,
      onEditPlayer: nothing,
      onBack: nothing,
      focusOnEntry: false,
      focusId: null,
      onFocusReturned: nothing,
      run,
      halfMetres: false,
      tableOpen: false,
      onJump: nothing,
      onOpenTable: nothing,
      onCloseTable: nothing,
      onNextRound: nothing,
      onLeave: nothing,
      onAgain: nothing,
      onChangePlayers: nothing,
      onChangeHill: nothing,
      onMenu: nothing,
      onResultDrawn: nothing,
    }),
  );
}

describe("the result of a game of turns when everybody is disqualified", () => {
  it("names nobody under the winner, and says there were no jumps", () => {
    const markup = allDisqualified();
    const winner = /<h2 class="turns-winner"[^>]*>(.*?)<\/h2>/u.exec(markup)?.[1];
    expect(winner).toBe(UI_TEXT.turns.noJumps);
  });
});
