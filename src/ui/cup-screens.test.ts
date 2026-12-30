import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { withNextCompetition, withScore, startRun, type CompetitionRun } from "../game/competition-run";
import { cupPodium } from "../game/cup-podium";
import { cupPhase, cupStandings } from "../game/cup";
import { OWN_HILLS } from "../game/hill-choice";
import { CupEndScreen } from "./cup-screens";

beforeAll(() => vi.stubGlobal("matchMedia", () => ({ matches: false })));
afterAll(() => vi.unstubAllGlobals());

const nothing = () => undefined;

/** Plays every jump of the current competition to its end with one and the same score. */
function finish(run: CompetitionRun): CompetitionRun {
  let out = run;
  while (cupPhase(out.cup) === "competition") {
    out = withScore(out, { distanceM: 100, points: Math.fround(100), fell: false });
  }
  return out;
}

/** A cup of two hills played to its final standings and podium. */
function endedCup(): CompetitionRun {
  const start = startRun(OWN_HILLS.slice(0, 2), DEFAULT_COMPETITION_SETTINGS, 5, () => 1, "centimetre");
  if (start === null) throw new Error("no run");
  return finish(withNextCompetition(finish(start), 7, () => 1));
}

function renderEnd(run: CompetitionRun): string {
  return renderToStaticMarkup(
    createElement(CupEndScreen, {
      run,
      onAgain: nothing,
      onStandings: nothing,
      onMenu: nothing,
      focusOnEntry: false,
    }),
  );
}

/** The markup of the three steps, in podium order, without the list around them. */
function stepsOf(markup: string): string[] {
  return markup.split(/<li class="cup-step cup-step-\d">/u).slice(1);
}

describe("the trophy of the cup podium", () => {
  it("stands once on the first step of the finished cup and on no other step", () => {
    const markup = renderEnd(endedCup());
    expect(markup.match(/<svg[^>]*class="cup-trophy"[^>]*>/gu)).toHaveLength(1);
    const steps = stepsOf(markup);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain('class="cup-trophy"');
    expect(steps[1]).not.toContain("cup-trophy");
    expect(steps[2]).not.toContain("cup-trophy");
  });

  it("is hidden from screen readers and leaves the list items and their spoken entries unchanged", () => {
    const run = endedCup();
    const stepRows = cupPodium(cupStandings(run.cup)).map((step) => step.rows.length);
    const markup = renderEnd(run);
    const trophy = /<svg[^>]*class="cup-trophy"[^>]*>/u.exec(markup)?.[0] ?? "";
    expect(trophy).toContain('aria-hidden="true"');
    expect(trophy).not.toMatch(/\b(?:role|aria-label|aria-labelledby|title|tabindex)=/u);
    const trophyBody = /<svg[^>]*class="cup-trophy"[^>]*>([\s\S]*?)<\/svg>/u.exec(markup)?.[1] ?? "";
    expect(trophyBody.replaceAll(/<[^>]+>/gu, "")).toBe("");
    expect(markup.match(/<li[ >]/gu)).toHaveLength(3 + stepRows.reduce((sum, count) => sum + count, 0));
    expect(markup).toContain('<ol class="cup-podium" aria-label="Podium">');
    const spoken = markup.match(/class="sr-only">[^<]+<\/span>/gu) ?? [];
    expect(spoken.length).toBe(stepRows.reduce((sum, count) => sum + count, 0));
  });
});
