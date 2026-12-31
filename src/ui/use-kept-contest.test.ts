import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../game/competition";
import { startRun, withNextRound, withScore } from "../game/competition-run";
import { keptOf, type SavedContest } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { DEFAULT_TURNS_SETUP, turnsCompetitionSettings } from "../game/turns";
import { emptySave, withContest, type SaveData } from "../storage/save-data";
import { useKeptContest } from "./use-kept-contest";

const hill = OWN_HILLS[0];

/** A game of turns of two players after `jumps` of its four jumps, as a release without the draw's seed kept it. */
function olderGame(jumps: number): SavedContest {
  if (!hill) throw new Error("no hill");
  const setup = turnsCompetitionSettings(DEFAULT_COMPETITION_SETTINGS, DEFAULT_TURNS_SETUP.players, hill.id);
  let run = startRun([hill], setup, 7, () => 1, "centimetre");
  if (run === null) throw new Error("no run");
  const score: JumpScore = { distanceM: 90, points: 100, fell: false };
  for (let jump = 0; jump < jumps; jump++) run = withScore(jump === 2 ? withNextRound(run) : run, score);
  return { ...keptOf(run, "board"), drawSeed: null };
}

type Kept = ReturnType<typeof useKeptContest>;

/** Draws the hook over a save that follows every change, taking the steps in turn, one at each drawing. */
function playThrough(kept: SavedContest, steps: readonly ((now: Kept) => void)[]) {
  let save: SaveData = withContest(emptySave(), "individual", kept);
  let drawn: Kept | undefined;
  const writes: SaveData[] = [];
  const change = (next: (current: SaveData) => SaveData) => {
    save = next(save);
    writes.push(save);
  };
  let step = 0;
  const Screens = () => {
    drawn = useKeptContest(() => undefined, save, change, change, OWN_HILLS);
    const next = steps[step];
    if (next !== undefined && (step === 0 || drawn.contest.run !== null)) {
      step += 1;
      next(drawn);
    }
    return null;
  };
  renderToStaticMarkup(createElement(Screens));
  return { drawn, save: () => save, writes };
}

describe("a new competition over a kept game of turns", () => {
  it("names a finished one too, as its result was not left", () => {
    expect(playThrough(olderGame(4), []).drawn?.replaced.individual).not.toBeNull();
  });
});

describe("the kept game of turns of a window", () => {
  it("gets a seed of its draw when it is resumed without one", () => {
    const older = olderGame(2);
    const { save } = playThrough(older, [(now) => void now.resumeKept("individual")]);
    const seeded = save().contests.individual;
    expect(typeof seeded?.drawSeed).toBe("number");
    expect({ ...seeded, drawSeed: null }).toEqual(older);
  });

  it("is removed by ending it, as it was last stored", () => {
    const { save } = playThrough(olderGame(2), [
      (now) => void now.resumeKept("individual"),
      (now) => now.contest.finish(),
    ]);
    expect(save().contests.individual).toBeNull();
  });
});
