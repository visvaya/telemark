import { currentJumper, standings, type CompetitionState, type StandingRow } from "./competition";
import { competitionOf, isCup, type CompetitionRun } from "./competition-run";
import type { SavedContest } from "./contest-save";

/**
 * What the screen of a competition between its jumps shows. Where two or more players share a device in an
 * individual competition, each player's jump is handed over on a screen of its own and a single competition ends on
 * a screen with its result; every other competition shows its board throughout.
 */
export type ContestStage = "hand-over" | "board" | "result";

/** The fewest players, computer jumpers apart, for whom the device is handed over. */
const SHARING_MIN_PLAYERS = 2;

export function contestStageOf(run: CompetitionRun): ContestStage {
  const state = competitionOf(run);
  const players = state.competitors.filter(({ kind }) => kind === "player").length;
  if (state.team !== undefined || players < SHARING_MIN_PLAYERS) return "board";
  // A cup goes on to its own standings and podium.
  if (state.finished) return isCup(run) ? "board" : "result";
  // Between rounds the board shows the results, and a watched computer jumper's jump is announced on it.
  const next = state.competitors[currentJumper(state) ?? -1];
  return run.roundStarted && next?.kind === "player" ? "hand-over" : "board";
}

/** The longest jump of a competition, and who made it. */
interface LongestJump {
  readonly distanceM: number;
  readonly competitor: number;
}

/**
 * The end of a competition: the final rows, everyone sharing first place, and the longest jump; none when every
 * jump was disqualified.
 */
export interface ContestResult {
  readonly rows: readonly StandingRow[];
  readonly winners: readonly StandingRow[];
  readonly longest: LongestJump | null;
}

export function contestResult(state: CompetitionState): ContestResult {
  const rows = standings(state);
  const winners = rows.filter((row) => row.place === 1);
  let longest: LongestJump | null = null;
  for (const row of rows) {
    for (const score of row.scores) {
      if (score === null || score.distanceM <= 0) continue;
      if (longest === null || score.distanceM > longest.distanceM) {
        longest = { distanceM: score.distanceM, competitor: row.competitor };
      }
    }
  }
  return { rows, winners, longest };
}

const scoresOf = (state: CompetitionState): string =>
  JSON.stringify(state.scores.map((round) => round.map((s) => s && [s.distanceM, s.points, s.fell])));

/**
 * Whether the kept competition is the finished one of the run, told by its scores: another window may have put a
 * newer one in its place, which is not this window's to remove.
 */
export function holdsResult(kept: SavedContest | null, run: CompetitionRun): boolean {
  return kept !== null && scoresOf(kept.cup.competition) === scoresOf(competitionOf(run));
}
