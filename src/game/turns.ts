import {
  isHillId,
  standings,
  type CompetitionSettings,
  type CompetitionState,
  type JumpScore,
  type StandingRow,
} from "./competition";
import type { SavedContest } from "./contest-save";
import { field } from "./field";
import type { HillChoice } from "./hill-choice";

/**
 * Playing turns on one device: an individual competition of up to eight players on one hill, without rivals,
 * whose settings are remembered apart from the individual competition's own. The rules stay those of
 * `competition.ts`; a contest of turns only carries the mark `turns` and has no rivals switched on.
 */

/** The fewest players a game of turns needs. */
export const TURNS_MIN_PLAYERS = 2;
/** The places of the players, as in an individual competition. */
export const TURNS_PLAYER_COUNT = 8;

/** What the setup of a game of turns remembers: who is ticked and the hill; the names are the competition's own. */
export interface TurnsSetup {
  readonly players: readonly boolean[];
  readonly hillId: string | null;
}

/** The setup before any change: two players ticked, the first hill of the list. */
export const DEFAULT_TURNS_SETUP: TurnsSetup = {
  players: Array.from({ length: TURNS_PLAYER_COUNT }, (_value, slot) => slot < TURNS_MIN_PLAYERS),
  hillId: null,
};

/** Reads a stored setup of turns; whatever is missing or unreadable takes its default. */
export function parseTurnsSetup(v: unknown): TurnsSetup {
  const raw = field(v, "players");
  const players = DEFAULT_TURNS_SETUP.players.map((dflt, slot) => {
    const value = Array.isArray(raw) ? (raw[slot] as unknown) : undefined;
    return typeof value === "boolean" ? value : dflt;
  });
  const hillId = field(v, "hillId");
  return { players, hillId: isHillId(hillId) ? hillId : null };
}

/** The ticked of the eight places, every place once. */
const turnsPlayers = (setup: TurnsSetup): boolean[] =>
  Array.from({ length: TURNS_PLAYER_COUNT }, (_value, slot) => setup.players[slot] === true);

/** How many players are ticked. */
export const turnsPlayerCount = (setup: TurnsSetup): number => turnsPlayers(setup).filter(Boolean).length;

/** Whether a game of turns can start: at least two players are ticked. */
export const turnsCanStart = (setup: TurnsSetup): boolean => turnsPlayerCount(setup) >= TURNS_MIN_PLAYERS;

/** The hill of a setup: the remembered one when the device has it, else the first of the list. */
export function turnsHill(setup: TurnsSetup, hills: readonly HillChoice[]): HillChoice | undefined {
  return hills.find((hill) => hill.id === setup.hillId) ?? hills[0];
}

/**
 * The settings of a game of turns: an individual contest of the chosen players on one hill, without rivals, with
 * the details and the rules of the individual competition and the mark of turns.
 */
export function turnsCompetitionSettings(
  base: CompetitionSettings,
  players: readonly boolean[],
  hillId: string,
): CompetitionSettings {
  return {
    ...base,
    kind: "individual",
    hillIds: [hillId],
    doubleCup: false,
    players: turnsPlayers({ players, hillId }),
    cpus: base.cpus.map((cpu) => ({ ...cpu, on: false })),
    watchCpu: false,
    turns: true,
  };
}

/** Which screen a run of turns is at: before a jump, between rounds on the board, or at the end. */
export type TurnsStage = "turn" | "board" | "result";

export function turnsStageOf(run: {
  settings: CompetitionSettings;
  roundStarted: boolean;
  cup: { competition: CompetitionState };
}): TurnsStage {
  const state = run.cup.competition;
  if (state.finished) return "result";
  return run.roundStarted ? "turn" : "board";
}

/** Whether a kept contest is a game of turns. */
export const isTurns = (contest: SavedContest | null): boolean => contest?.settings.turns === true;

const sameScore = (a: JumpScore, b: JumpScore | null | undefined): boolean =>
  a.distanceM === b?.distanceM && a.points === b.points && a.fell === b.fell;

/**
 * Whether `held` is the game of turns `known`, the one a window last stored or resumed, with no jump the window has
 * not seen: drawn from the same seed, and every jump in it is in `known` too. A game that looks the same but was
 * drawn anew is another one, and so is one kept without a seed.
 */
export function isKnownTurns(held: SavedContest | null, known: SavedContest): boolean {
  if (held === null || known.drawSeed === null || held.drawSeed !== known.drawSeed) return false;
  const seen = known.cup.competition.scores;
  return held.cup.competition.scores.every((round, r) =>
    round.every((score, competitor) => score === null || sameScore(score, seen[r]?.[competitor])),
  );
}

/** The longest jump of a finished contest of turns, and who made it; null when every jump was disqualified. */
interface TurnsLongest {
  readonly distanceM: number;
  readonly competitor: number;
}

/** The end of a contest of turns: the final rows, everyone sharing first place, and the longest jump. */
export interface TurnsResult {
  readonly rows: readonly StandingRow[];
  readonly winners: readonly StandingRow[];
  readonly longest: TurnsLongest | null;
}

export function turnsResult(state: CompetitionState): TurnsResult {
  const rows = standings(state);
  const winners = rows.filter((row) => row.place === 1);
  let longest: TurnsLongest | null = null;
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
