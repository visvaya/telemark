import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { OWN_HILLS } from "../game/hill-choice";
import type { PointsRule } from "../sim/jump-logic";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { useCompetition } from "./use-competition";

const hill = OWN_HILLS[0];

/** The rules of the points kept for a competition started with `first` and then run again with `next`. */
function keptRules(first: PointsRule, next: PointsRule): PointsRule[] {
  if (!hill) throw new Error("no hill");
  const kept: PointsRule[] = [];
  let step = 0;
  const Screens = () => {
    const contest = useCompetition(
      () => undefined,
      DEFAULT_SETTINGS.outfit,
      (_kind, saved) => saved && kept.push(saved.pointsRule),
      () => undefined,
    );
    if (step === 0) {
      step = 1;
      contest.start([hill], DEFAULT_COMPETITION_SETTINGS, first);
    } else if (step === 1 && contest.run) {
      step = 2;
      contest.again(next);
    }
    return null;
  };
  renderToStaticMarkup(createElement(Screens));
  return kept;
}

describe("the same competition again", () => {
  it("is a new one, counting by the rule chosen now", () => {
    expect(keptRules("centimetre", "dsj2")).toEqual(["centimetre", "dsj2"]);
    expect(keptRules("dsj2", "centimetre")).toEqual(["dsj2", "centimetre"]);
  });
});
