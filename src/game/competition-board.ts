import { standings, type CompetitionState, type JumpScore } from "./competition";
import { hundredths } from "./competition-common";
import { teamStandings } from "./team-competition";

/** One row of the board: a place once the competitor has jumped, null before. */
export interface BoardRow {
  competitor: number;
  /** The place in the first round's start list, from 1; the same for the whole competition, as in FIS lists. */
  startNumber: number;
  place: number | null;
  totalPoints: number | null;
  scores: readonly (JumpScore | null)[];
}

/**
 * Every competitor, as the board lists them: those who have jumped by the classification, the others below in
 * the order of the first round's start list, without a place (as the original's table does).
 */
export function boardRows(state: CompetitionState): BoardRow[] {
  const startNumber = (competitor: number) => state.startOrder.indexOf(competitor) + 1;
  const ranked: BoardRow[] = standings(state).map((r) => ({
    ...r,
    startNumber: startNumber(r.competitor),
  }));
  const shown = new Set(ranked.map((r) => r.competitor));
  const unranked: BoardRow[] = state.startOrder
    .filter((c) => !shown.has(c))
    .map((competitor) => ({
      competitor,
      startNumber: startNumber(competitor),
      place: null,
      totalPoints: null,
      scores: state.scores.map((round) => round[competitor] ?? null),
    }));
  return [...ranked, ...unranked];
}

/** A team's block of the board: its jumpers under its own place and total, null before any of them has jumped. */
export interface TeamBoardRow {
  /** The team's place in the settings, which tells who it is. */
  slot: number;
  place: number | null;
  totalPoints: number | null;
  /** In member order, which is the order they jump in; a jumper of a team has no place of their own. */
  members: BoardRow[];
}

/** Every team, as the board lists them: ranked once one of its jumpers has jumped, the others below as drawn. */
export function teamBoardRows(state: CompetitionState): TeamBoardRow[] {
  const teams = state.team?.teams ?? [];
  const ranked = teamStandings(state);
  const order = [
    ...ranked.map((r) => r.team),
    ...teams.map((_t, i) => i).filter((i) => !ranked.some((r) => r.team === i)),
  ];
  const jumpers = new Map(boardRows(state).map((r) => [r.competitor, { ...r, place: null }]));
  return order.flatMap((team) => {
    const entry = teams[team];
    if (entry === undefined) return [];
    const row = ranked.find((r) => r.team === team);
    return [
      {
        slot: entry.slot,
        place: row?.place ?? null,
        totalPoints: row?.totalPoints ?? null,
        members: entry.members.flatMap((competitor) => jumpers.get(competitor) ?? []),
      },
    ];
  });
}

/**
 * The classification a jump counts in, of the competitors or in a team competition of the teams, with the row of
 * `competitor` or their team; no row before its first jump.
 */
function rankingOf(state: CompetitionState, competitor: number) {
  const team = state.team?.teams.findIndex((t) => t.members.includes(competitor));
  const rows =
    team === undefined
      ? standings(state).map((r) => ({ ...r, own: r.competitor === competitor }))
      : teamStandings(state).map((r) => ({ ...r, own: r.team === team }));
  return { rows, own: rows.find((r) => r.own) };
}

/** The place `competitor`, or their team, holds before a jump; null before the first. */
export function placeBeforeJump(state: CompetitionState, competitor: number): number | null {
  return rankingOf(state, competitor).own?.place ?? null;
}

/**
 * The points a competitor, or their team, needs to equal the leader before a jump: the leader's total less the own.
 * Nothing when nobody has jumped, when the leader has no points above zero, or when the competitor leads.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function neededToLead(state: CompetitionState, competitor: number): number | null {
  const { rows, own } = rankingOf(state, competitor);
  const leader = rows[0];
  if (leader === undefined) return null;
  const leaderPoints = hundredths(leader.totalPoints);
  const needed = leaderPoints - hundredths(own?.totalPoints ?? 0);
  return leaderPoints > 0 && needed > 0 ? needed / 100 : null;
}

/**
 * The scoring of a jump turned round, as the original estimates the distance needed: the points of a jump are
 * 60 (120 from K 145) plus the metres past K times a factor per metre, and 57 style points (three notes of 19)
 * are assumed. The hill sizes and factors are the ones of `distancePoints` in the simulation's jump logic.
 */
const NEEDED = {
  stylePoints: 57,
  smallMaxKM: 90,
  bigMinKM: 145,
  basePoints: 60,
  bigBasePoints: 120,
  smallPointsPerM: 2.0,
  mediumPointsPerM: 1.8,
  bigPointsPerM: 1.2,
} as const;

/**
 * The distance a jump needs to score `neededPoints` on a hill with its K point at `kPointM`, in whole metres.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function neededDistanceM(neededPoints: number, kPointM: number): number {
  const p = neededPoints - NEEDED.stylePoints;
  const d =
    kPointM <= NEEDED.smallMaxKM
      ? kPointM + (p - NEEDED.basePoints) / NEEDED.smallPointsPerM
      : kPointM < NEEDED.bigMinKM
        ? kPointM + (p - NEEDED.basePoints) / NEEDED.mediumPointsPerM
        : kPointM + (p - NEEDED.bigBasePoints) / NEEDED.bigPointsPerM;
  return Math.floor(Math.max(0, d) + 0.5);
}

/**
 * What the jump view shows of a competition: what leads, the total so far, and what the bar needs after it. In a team
 * competition the totals are the teams'; the first jump stays the jumper's.
 */
export interface ContestJumpHud {
  neededPoints: number | null;
  neededDistanceM: number | null;
  /** The competitor's total before this jump. */
  totalBeforePoints: number;
  /** The distance of the competitor's first jump, in the second round; null in the first. */
  firstDistanceM: number | null;
  /** The totals of the others who have jumped, for the place after this jump. */
  otherTotalsPoints: readonly number[];
  /** The competitor's points from the first jump, in the second round; absent where unknown. */
  firstPoints?: number | null;
  /** How many jumps count after this one, for the place it gives; absent in older callers. */
  jumpsAfter?: number;
}

const jumpsCounted = (state: CompetitionState): number =>
  state.scores.reduce((count, round) => count + round.reduce((n, score) => n + (score === null ? 0 : 1), 0), 0);

/** The competition values for the jump of `competitor`, on a hill with its K point at `kPointM`. */
export function contestJumpHud(state: CompetitionState, competitor: number, kPointM: number): ContestJumpHud {
  const neededPoints = neededToLead(state, competitor);
  const { rows, own } = rankingOf(state, competitor);
  const first = state.round > 1 ? (state.scores[0]?.[competitor] ?? null) : null;
  return {
    neededPoints,
    neededDistanceM: neededPoints === null ? null : neededDistanceM(neededPoints, kPointM),
    totalBeforePoints: own?.totalPoints ?? 0,
    firstDistanceM: first === null ? null : first.distanceM,
    firstPoints: first === null ? null : first.points,
    jumpsAfter: jumpsCounted(state) + 1,
    otherTotalsPoints: rows.filter((r) => !r.own).map((r) => r.totalPoints),
  };
}

/** The competitor's total and place once this jump's points count; equal totals share a place. */
export function resultAfterJump(
  hud: Pick<ContestJumpHud, "totalBeforePoints" | "otherTotalsPoints">,
  points: number,
): { totalPoints: number; place: number } {
  const total = hundredths(hud.totalBeforePoints) + hundredths(points);
  const ahead = hud.otherTotalsPoints.filter((p) => hundredths(p) > total).length;
  return { totalPoints: total / 100, place: ahead + 1 };
}
