import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { startRun, withScore } from "../game/competition-run";
import { OWN_HILLS } from "../game/hill-choice";
import type { PointsRule } from "../sim/jump-logic";
import { CompetitionScreen } from "./competition-screen";

const hill = OWN_HILLS[0];
/** Between the points and their unit, so they stay on one line. */
const NBSP = String.fromCharCode(0xa0);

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
      onEnd: nothing,
      onMenu: nothing,
      onLeave: nothing,
      onFinish: nothing,
      focusOnEntry: false,
      halfMetres: false,
    }),
  );
}

describe("the points on the board", () => {
  it("are written as the competition counts them", () => {
    expect(board("centimetre")).toContain(`101,53${NBSP}`);
    expect(board("dsj2")).toContain(`101,5${NBSP}`);
    expect(board("dsj2")).not.toContain("101,53");
  });
});
