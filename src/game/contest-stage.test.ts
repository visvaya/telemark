import { describe, expect, it } from "vitest";
import { DEFAULT_COMPETITION_SETTINGS, currentJumper, type CompetitionSettings, type JumpScore } from "./competition";
import { competitionOf, startRun, withNextRound, withScore, type CompetitionRun } from "./competition-run";
import { contestResult, contestStageOf, holdsResult, type ContestStage } from "./contest-stage";
import { keptOf, parseSavedContest } from "./contest-save";
import { OWN_HILLS, type HillChoice } from "./hill-choice";

const [firstHill, secondHill] = OWN_HILLS;
if (firstHill === undefined || secondHill === undefined) throw new Error("two own hills expected");
const first: HillChoice = firstHill;
const second: HillChoice = secondHill;

/** Settings of an individual competition with these players and, in the first places, so many rivals. */
const settingsOf = (players: number, rivals = 0, extra: Partial<CompetitionSettings> = {}): CompetitionSettings => ({
  ...DEFAULT_COMPETITION_SETTINGS,
  players: DEFAULT_COMPETITION_SETTINGS.players.map((_on, slot) => slot < players),
  cpus: DEFAULT_COMPETITION_SETTINGS.cpus.map((cpu, slot) => ({ ...cpu, on: slot < rivals })),
  ...extra,
});

function started(settings: CompetitionSettings, hills: readonly HillChoice[] = [first]): CompetitionRun {
  let seed = 0;
  const run = startRun(hills, settings, 7, () => ++seed, "centimetre");
  if (run === null) throw new Error("no run");
  return run;
}

const score = (points: number, distanceM = 90): JumpScore => ({ distanceM, points, fell: false });

const nextKind = (run: CompetitionRun): string | undefined =>
  competitionOf(run).competitors[currentJumper(competitionOf(run)) ?? -1]?.kind;

/** What is shown before every jump and at the end, with who is next; rounds are started as the board does. */
function stagesOf(start: CompetitionRun): { stage: ContestStage; next: string | undefined }[] {
  const seen = [];
  let run = start;
  for (;;) {
    seen.push({ stage: contestStageOf(run), next: nextKind(run) });
    if (competitionOf(run).finished) return seen;
    run = withScore(run, score(100));
    if (!run.roundStarted) {
      seen.push({ stage: contestStageOf(run), next: nextKind(run) });
      run = withNextRound(run);
    }
  }
}

describe("what the screen of a competition between its jumps shows", () => {
  it("hands over before each jump of two players, with the board between rounds and the result at the end", () => {
    expect(stagesOf(started(settingsOf(2))).map((step) => step.stage)).toEqual([
      "hand-over",
      "hand-over",
      "board",
      "hand-over",
      "hand-over",
      "result",
    ]);
  });

  it("keeps the board before a watched rival's jump and hands over before each player's", () => {
    const seen = stagesOf(started(settingsOf(2, 1, { watchCpu: true })));
    const before = seen.filter((step) => step.next !== undefined);
    expect(before.some((step) => step.next === "cpu")).toBe(true);
    expect(new Set(before.filter((step) => step.next === "cpu").map((step) => step.stage))).toEqual(new Set(["board"]));
    // Every player's jump of both rounds, once each.
    expect(seen.filter((step) => step.stage === "hand-over")).toHaveLength(4);
    expect(seen.at(-1)?.stage).toBe("result");
  });

  it("keeps the board for one player alone against rivals, to the end", () => {
    const seen = stagesOf(started(settingsOf(1, 3)));
    expect(new Set(seen.map((step) => step.stage))).toEqual(new Set(["board"]));
  });

  it("hands over in a cup of several hills, which ends on its own screens", () => {
    const seen = stagesOf(started(settingsOf(2), [first, second]));
    expect(seen[0]?.stage).toBe("hand-over");
    expect(seen.at(-1)?.stage).toBe("board");
  });

  it("keeps the board of a team competition of several players", () => {
    const seen = stagesOf(started(settingsOf(1, 0, { kind: "team" })));
    expect(new Set(seen.map((step) => step.stage))).toEqual(new Set(["board"]));
  });
});

/** A finished run of two players, each jump scoring what `jump` gives for that competitor. */
function finished(settings: CompetitionSettings, jump: (competitor: number) => JumpScore): CompetitionRun {
  let run = started(settings);
  for (;;) {
    const state = competitionOf(run);
    if (state.finished) return run;
    run = withScore(withNextRound(run), jump(currentJumper(state) ?? 0));
  }
}

describe("the result of a competition", () => {
  it("gives every equal first place to all who share it", () => {
    const { rows, winners, longest } = contestResult(competitionOf(finished(settingsOf(2), () => score(100))));
    expect(rows.map((row) => row.place)).toEqual([1, 1]);
    expect(winners).toHaveLength(2);
    expect(longest).toEqual({ distanceM: 90, competitor: rows[0]?.competitor });
  });

  it("holds the rivals too, and finds the longest jump among everybody", () => {
    const run = finished(settingsOf(2, 2, { watchCpu: true }), (competitor) =>
      score(100 + competitor, 80 + competitor),
    );
    const { rows, winners, longest } = contestResult(competitionOf(run));
    expect(rows).toHaveLength(4);
    expect(winners.map((row) => row.competitor)).toEqual([3]);
    expect(longest).toEqual({ distanceM: 83, competitor: 3 });
  });

  it("has no longest jump and gives everyone first place when everybody is disqualified", () => {
    const run = finished(settingsOf(2, 0, { disqualification: "fis" }), () => score(0, 0));
    const { rows, winners, longest } = contestResult(competitionOf(run));
    expect(rows.every((row) => row.totalPoints === 0)).toBe(true);
    expect(winners).toHaveLength(2);
    expect(longest).toBeNull();
  });
});

describe("whether the kept competition is the finished one of the run", () => {
  const run = finished(settingsOf(2), () => score(100));

  it("is, also after it has been through the storage", () => {
    const stored: unknown = JSON.parse(JSON.stringify(keptOf(run, "board")));
    expect(holdsResult(parseSavedContest(stored), run)).toBe(true);
  });

  it("is not for another competition put in its place, finished or not, nor for none", () => {
    expect(holdsResult(keptOf(started(settingsOf(2)), "board"), run)).toBe(false);
    expect(
      holdsResult(
        keptOf(
          finished(settingsOf(2), () => score(101)),
          "board",
        ),
        run,
      ),
    ).toBe(false);
    expect(holdsResult(null, run)).toBe(false);
  });
});
