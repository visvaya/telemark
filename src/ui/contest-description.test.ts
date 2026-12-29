import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, type JumpScore } from "../game/competition";
import { startRun, withNextRound, withScore, type CompetitionRun } from "../game/competition-run";
import { keptOf, type SavedContest } from "../game/contest-save";
import { OWN_HILLS } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import {
  competitionTitle,
  contestDescription,
  contestMenuLine,
  missingHillIds,
  missingHillsMessage,
  resumeHeading,
  savedHeading,
} from "./contest-description";

const score: JumpScore = { distanceM: 90, points: 60, fell: false };

function contest(schedule: readonly string[], step: (run: CompetitionRun) => CompetitionRun = (r) => r): SavedContest {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  const run = startRun([hill], DEFAULT_COMPETITION_SETTINGS, 5, () => 1, "dsj2");
  if (!run) throw new Error("no run");
  const moved = step(run);
  return keptOf({ ...moved, cup: { ...moved.cup, schedule } }, "board");
}

/** The run with jumps scored until the first round is over and the second started. */
function inSecondRound(run: CompetitionRun): CompetitionRun {
  let out = run;
  while (out.roundStarted) out = withScore(out, score);
  return withNextRound(out);
}

describe("the title of a competition", () => {
  it("is the kind of a single competition and the cup of a cup", () => {
    expect(competitionTitle(false, false)).toBe(UI_TEXT.competition.kinds.individual);
    expect(competitionTitle(true, false)).toBe("Drużynowe");
    expect(competitionTitle(false, true)).toBe("Puchar Świata");
    expect(competitionTitle(true, true)).toBe("Puchar Drużynowy");
  });

  it("heads a kept single individual competition by its kind", () => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    expect(savedHeading(contest([hill.id]))).toBe(UI_TEXT.competition.kinds.individual);
  });

  it("resumes a single competition under its hill and a cup under the cup", () => {
    const hill = OWN_HILLS[0];
    if (!hill) throw new Error("no hill");
    expect(resumeHeading(contest([hill.id]), OWN_HILLS)).toBe(`${hill.name} K${hill.kPointM}`);
    expect(resumeHeading(contest([hill.id, hill.id]), OWN_HILLS)).toBe("Puchar Świata");
  });
});

describe("the line of a kept competition", () => {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  const label = `${hill.name} K${hill.kPointM}`;

  it("tells a single competition by its hill and round", () => {
    expect(contestDescription(contest([hill.id]), OWN_HILLS)).toBe(`${label} · 1. seria`);
    expect(contestDescription(contest([hill.id], inSecondRound), OWN_HILLS)).toBe(`${label} · 2. seria`);
  });

  it("tells a cup by its competition, its standings or its end", () => {
    const cup = contest([hill.id, hill.id, hill.id, hill.id]);
    expect(contestDescription(cup, OWN_HILLS)).toBe("Puchar Świata · konkurs 1 z 4 · 1. seria");
    expect(contestDescription({ ...cup, place: "standings", cup: { ...cup.cup, points: [[]] } }, OWN_HILLS)).toBe(
      "Puchar Świata · klasyfikacja po 1 z 4",
    );
    expect(contestDescription({ ...cup, place: "end" }, OWN_HILLS)).toBe("Puchar Świata · wyniki końcowe");
  });

  it("tells a team cup by its own name", () => {
    const run = startRun([hill, hill], { ...DEFAULT_COMPETITION_SETTINGS, kind: "team" }, 5, () => 1, "dsj2");
    if (!run) throw new Error("no run");
    const cup = keptOf(run, "board");
    expect(contestDescription(cup, OWN_HILLS)).toBe("Puchar Drużynowy · konkurs 1 z 2 · 1. seria");
    expect(contestDescription({ ...cup, place: "standings", cup: { ...cup.cup, points: [[]] } }, OWN_HILLS)).toBe(
      "Puchar Drużynowy · klasyfikacja po 1 z 2",
    );
    expect(contestDescription({ ...cup, place: "end" }, OWN_HILLS)).toBe("Puchar Drużynowy · wyniki końcowe");
  });

  it("tells a kept competition in the menu in a line of the screen font, joined with commas", () => {
    const cup = contest([hill.id, hill.id, hill.id, hill.id]);
    expect(contestMenuLine(cup, OWN_HILLS)).toBe("Puchar Świata, 1/4");
    expect(contestMenuLine({ ...cup, place: "standings", cup: { ...cup.cup, points: [[]] } }, OWN_HILLS)).toBe(
      "Puchar Świata, klasyfikacja po 1 z 4",
    );
    expect(contestMenuLine({ ...cup, place: "end" }, OWN_HILLS)).toBe("Puchar Świata, wyniki końcowe");
    expect(contestMenuLine(contest([hill.id]), OWN_HILLS)).toBe(`${label}, 1. seria`);
    const teamRun = startRun([hill, hill], { ...DEFAULT_COMPETITION_SETTINGS, kind: "team" }, 5, () => 1, "dsj2");
    if (!teamRun) throw new Error("no run");
    expect(contestMenuLine(keptOf(teamRun, "board"), OWN_HILLS)).toBe("Puchar Drużynowy, 1/2");
  });

  it("tells a hill this device lacks by its number, or its id", () => {
    expect(contestDescription(contest(["original-5"]), OWN_HILLS)).toBe("skocznia z DSJ2 nr 5 · 1. seria");
    const cup = contest(["original-3", hill.id, "original-12", "original-3", "custom-x"]);
    expect(missingHillIds(cup, OWN_HILLS)).toEqual(["original-3", "original-12", "custom-x"]);
    // An own hill this version does not have will not come with the game files, so no such promise is made.
    expect(missingHillsMessage(cup, OWN_HILLS)).toBe(
      "Brakuje skoczni tych zawodów: skocznie z DSJ2 nr 3, 12, custom-x. Skoczni własnych z tej listy nie ma w tej wersji gry, więc tych zawodów nie da się tu dokończyć.",
    );
    expect(missingHillsMessage(contest([hill.id]), OWN_HILLS)).toBeNull();
  });

  it("says that the game files bring the hills only when every missing hill is one of the original", () => {
    expect(missingHillsMessage(contest(["original-3", hill.id, "original-12"]), OWN_HILLS)).toBe(
      "Brakuje skoczni tych zawodów: skocznie z DSJ2 nr 3, 12. Skocznie z DSJ2 pojawią się po wczytaniu plików DSJ2 na ekranie „Więcej”; zapisane zawody poczekają.",
    );
  });
});
