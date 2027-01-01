import { BorlandRandom } from "../sim/borland-random";
import type { CpuJumperRecord } from "../sim/cpu-pilot";
import { classify, drawCpuJumpers, levelOf, shuffled, type CpuLevelSetting } from "./competition-common";
import { PLAYER_OUTFITS, RIVALS } from "./competition-rivals";
import { field } from "./field";
import { DEFAULT_OUTFIT } from "./outfit";
import { RIVAL_LANDINGS, type RivalLanding } from "./rival-landing";
import {
  DEFAULT_TEAM_SETTINGS,
  drawTeamCompetition,
  memberGroups,
  parseDetails,
  parseTeamSettings,
  withTeamGroupOrder,
  type Details,
  type TeamContest,
  type TeamSettings,
} from "./team-competition";

export { CPU_LEVEL_SETTINGS, type CpuLevelSetting } from "./competition-common";

/**
 * A single competition: two rounds on one hill, players and computer jumpers, on their own or in teams
 * (`team-competition.ts`). The state changes only through `competitionReducer`; everything here is a pure function of
 * its arguments.
 */

/** Places for players and for computer jumpers, as in the original. */
const COMPETITION_SLOT_COUNT = 8;
export const ROUND_COUNT = 2;

/**
 * What a disqualified jump costs. "original": as in DSJ2, the jump scores its penalty points (60 less the K point
 * times the points per metre), counted in the total. "fis": as in real competitions (FIS ICR 441.7 and 433.3), 0
 * points for that round only, the jumper goes on to the next round, and a negative sum for a jump counts as 0.
 */
export const DISQUALIFICATION_RULES = ["original", "fis"] as const;
export type DisqualificationRule = (typeof DISQUALIFICATION_RULES)[number];

interface CpuSlotSetting extends Details {
  on: boolean;
  level: CpuLevelSetting;
}

export const COMPETITION_KINDS = ["individual", "team"] as const;
export type CompetitionKind = (typeof COMPETITION_KINDS)[number];

/**
 * The choices of a team competition. The disqualification rule and the landing of computer jumpers are those of the
 * competition settings, shared with the individual one.
 */
export interface TeamCompetitionSettings extends TeamSettings {
  /** The hills and the double cup of the team cup, as `hillIds` and `doubleCup` of the individual competition. */
  hillIds: readonly string[] | null;
  doubleCup: boolean;
  watchCpu: boolean;
}

export interface CompetitionSettings {
  kind: CompetitionKind;
  team: TeamCompetitionSettings;
  /**
   * The chosen hills, by HillChoice.id: one for a single competition, more for a cup. Null means never chosen (the
   * first hill on the list); a hill no longer on the list is left out.
   */
  hillIds: readonly string[] | null;
  /** The original's "double cup": the series of chosen hills runs twice. */
  doubleCup: boolean;
  /** Whether each of the players "Gracz 1" to "Gracz 8" takes part. */
  players: readonly boolean[];
  cpus: readonly CpuSlotSetting[];
  /** What was set for each player's place; a computer jumper's is in `cpus`. */
  playerDetails: readonly Details[];
  /** Whether the computer jumpers' jumps are shown (the original's "watch the opponents' jumps"). */
  watchCpu: boolean;
  disqualification: DisqualificationRule;
  /** How the computer jumpers land: the original's pilot, or the same pilot landing later. */
  rivalLanding: RivalLanding;
}

const DEFAULT_CPU_LEVELS: readonly CpuLevelSetting[] = [2, 3, 1, 4, 2, 2, 2, 2];

export const DEFAULT_COMPETITION_SETTINGS: CompetitionSettings = {
  kind: "individual",
  team: { ...DEFAULT_TEAM_SETTINGS, hillIds: null, doubleCup: false, watchCpu: false },
  hillIds: null,
  doubleCup: false,
  players: Array.from({ length: COMPETITION_SLOT_COUNT }, (_v, i) => i === 0),
  cpus: DEFAULT_CPU_LEVELS.map((level, i) => ({ on: i < 4, level })),
  playerDetails: Array.from({ length: COMPETITION_SLOT_COUNT }, () => ({})),
  watchCpu: false,
  disqualification: "original",
  rivalLanding: "original",
};

/** Bounds of the stored hill choice, so a hostile save cannot make it large; a saved cup is bounded by the same. */
export const MAX_CHOSEN_HILL_COUNT = 64;
/** @internal Exported for tests and tools; the game does not import it. */
export const MAX_HILL_ID_CHARS = 64;

export const isHillId = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= MAX_HILL_ID_CHARS;

/** The chosen hills: a list of ids (unique, bounded), an older single `hillId`, or null when neither is readable. */
function parseHillIds(hillIds: unknown, hillId: unknown): string[] | null {
  if (Array.isArray(hillIds)) {
    const unique = new Set<string>();
    for (const id of hillIds as unknown[]) {
      if (unique.size >= MAX_CHOSEN_HILL_COUNT) break;
      if (isHillId(id)) unique.add(id);
    }
    return [...unique];
  }
  if (hillIds === undefined && isHillId(hillId)) return [hillId];
  return null;
}

/** Reads the stored choices of a team competition; whatever is missing or unreadable takes its default. */
export function parseTeamCompetitionSettings(v: unknown): TeamCompetitionSettings {
  const D = DEFAULT_COMPETITION_SETTINGS.team;
  const doubleCup = field(v, "doubleCup");
  const watchCpu = field(v, "watchCpu");
  return {
    ...parseTeamSettings(v),
    // The one team hill stored before there was a team cup is the one chosen hill.
    hillIds: parseHillIds(field(v, "hillIds"), field(v, "hillId")),
    doubleCup: typeof doubleCup === "boolean" ? doubleCup : D.doubleCup,
    watchCpu: typeof watchCpu === "boolean" ? watchCpu : D.watchCpu,
  };
}

/** Whether the computer jumpers' jumps of a competition with these settings are shown. */
export const watchesCpu = (s: CompetitionSettings): boolean => (s.kind === "team" ? s.team.watchCpu : s.watchCpu);

/** Reads stored competition settings; whatever is missing or unreadable takes its default. */
export function parseCompetitionSettings(v: unknown): CompetitionSettings {
  const D = DEFAULT_COMPETITION_SETTINGS;
  const doubleCup = field(v, "doubleCup");
  const players = field(v, "players");
  const cpus = field(v, "cpus");
  const playerDetails = field(v, "playerDetails");
  const watchCpu = field(v, "watchCpu");
  const disqualification = DISQUALIFICATION_RULES.find((rule) => rule === field(v, "disqualification"));
  const rivalLanding = RIVAL_LANDINGS.find((landing) => landing === field(v, "rivalLanding"));
  const parsed: CompetitionSettings = {
    kind: COMPETITION_KINDS.find((kind) => kind === field(v, "kind")) ?? D.kind,
    team: parseTeamCompetitionSettings(field(v, "team")),
    hillIds: parseHillIds(field(v, "hillIds"), field(v, "hillId")),
    doubleCup: typeof doubleCup === "boolean" ? doubleCup : D.doubleCup,
    players: D.players.map((dflt, i) => {
      const on = Array.isArray(players) ? (players[i] as unknown) : undefined;
      return typeof on === "boolean" ? on : dflt;
    }),
    cpus: D.cpus.map((dflt, i) => {
      const slot: unknown = Array.isArray(cpus) ? cpus[i] : undefined;
      const on = field(slot, "on");
      return {
        on: typeof on === "boolean" ? on : dflt.on,
        level: levelOf(field(slot, "level")) ?? dflt.level,
        ...parseDetails(slot, RIVALS[i]?.outfit ?? DEFAULT_OUTFIT),
      };
    }),
    playerDetails: D.playerDetails.map((_dflt, i) => {
      const slot: unknown = Array.isArray(playerDetails) ? playerDetails[i] : undefined;
      return parseDetails(slot, PLAYER_OUTFITS[i - 1] ?? DEFAULT_OUTFIT);
    }),
    watchCpu: typeof watchCpu === "boolean" ? watchCpu : D.watchCpu,
    disqualification: disqualification ?? D.disqualification,
    rivalLanding: rivalLanding ?? D.rivalLanding,
  };
  return participantCount(parsed) > 0 ? parsed : { ...parsed, players: D.players };
}

/**
 * The saved settings with who takes part and where, as in `played`. Names, colours, levels and rules stay the saved
 * ones: a competition kept earlier or read from a file must not replace what the player has set since.
 */
export function withLineUp(saved: CompetitionSettings, played: CompetitionSettings): CompetitionSettings {
  return {
    ...saved,
    kind: played.kind,
    hillIds: played.hillIds,
    doubleCup: played.doubleCup,
    players: played.players,
    cpus: saved.cpus.map((cpu, slot) => ({ ...cpu, on: played.cpus[slot]?.on ?? cpu.on })),
  };
}

export function participantCount(s: CompetitionSettings): number {
  return s.players.filter(Boolean).length + s.cpus.filter((c) => c.on).length;
}

export type Competitor = { kind: "player"; slot: number } | { kind: "cpu"; slot: number; record: CpuJumperRecord };

export interface JumpScore {
  /**
   * As measured, to the centimetre (the simulation's `distanceM`); under the `dsj2` rule of the points they were
   * computed from it cut down to half metres. Competitions saved by earlier versions hold half metres, which are
   * valid measured distances too.
   */
  distanceM: number;
  points: number;
  fell: boolean;
}

export interface CompetitionState {
  competitors: readonly Competitor[];
  /** 1 or 2. */
  round: number;
  /** Who jumps in this round, in order, as indexes into `competitors`. */
  order: readonly number[];
  /** The place in `order` of the next jumper; `order.length` once the round is over. */
  position: number;
  /** The scores per round, per competitor; null for a jump not made yet. */
  scores: readonly (readonly (JumpScore | null)[])[];
  /** The order of the first round, which also settles the order of tied competitors. */
  startOrder: readonly number[];
  disqualification: DisqualificationRule;
  finished: boolean;
  /** Present in a team competition only. */
  team?: TeamContest;
}

/** A jump with no distance: the jumper did not leave the gate in time or landed before the takeoff. */
export const isDisqualified = (s: Pick<JumpScore, "distanceM">): boolean => s.distanceM === 0;

/**
 * Points a jump counts in its round: under the rule of real competitions a disqualified jump counts 0 and a jump
 * never counts fewer than 0 points (FIS ICR 433.3).
 */
export const countedPoints = (score: Pick<JumpScore, "distanceM" | "points">, rule: DisqualificationRule): number =>
  rule === "fis" ? (isDisqualified(score) ? 0 : Math.max(0, score.points)) : score.points;

/**
 * The entrants of a competition or a cup, drawn from `rng`: players first, then the computer jumpers (see
 * `drawCpuJumpers`).
 */
export function drawEntrants(settings: CompetitionSettings, rng: BorlandRandom): Competitor[] {
  const players: Competitor[] = [];
  settings.players.forEach((on, slot) => {
    if (on) players.push({ kind: "player", slot });
  });
  const cpus = settings.cpus.flatMap((cpu, slot) => (cpu.on ? [{ slot, level: cpu.level }] : []));
  return [...players, ...drawCpuJumpers(cpus, rng)];
}

/** A competition of these competitors, whose first round runs in `order` (indexes into `competitors`). */
export function openCompetition(
  competitors: readonly Competitor[],
  order: readonly number[],
  disqualification: DisqualificationRule,
): CompetitionState {
  const noScores = competitors.map(() => null);
  return {
    competitors,
    round: 1,
    order,
    position: 0,
    scores: Array.from({ length: ROUND_COUNT }, () => noScores),
    startOrder: order,
    disqualification,
    finished: competitors.length === 0,
  };
}

/** A competition of these competitors with a start list drawn from `rng`. */
export function openDrawnCompetition(
  competitors: readonly Competitor[],
  disqualification: DisqualificationRule,
  rng: BorlandRandom,
): CompetitionState {
  return openCompetition(competitors, shuffled(competitors.length, rng), disqualification);
}

/**
 * A new competition from the settings, drawn from `seed`: the entrants, then the start list of the first round.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function startCompetition(settings: CompetitionSettings, seed: number): CompetitionState {
  const rng = new BorlandRandom(seed);
  return openDrawnCompetition(drawEntrants(settings, rng), settings.disqualification, rng);
}

/** A team competition of these competitors in these teams, whose first round runs member group by member group. */
export function openTeamCompetition(
  competitors: readonly Competitor[],
  team: TeamContest,
  disqualification: DisqualificationRule,
): CompetitionState {
  return { ...openCompetition(competitors, memberGroups(team.teams, 0), disqualification), team };
}

/**
 * A new team competition from the settings, drawn from `seed`.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function startTeamCompetition(
  settings: TeamSettings,
  disqualification: DisqualificationRule,
  seed: number,
): CompetitionState {
  const { competitors, team } = drawTeamCompetition(settings, new BorlandRandom(seed));
  return openTeamCompetition(competitors, team, disqualification);
}

/** The index of the competitor who jumps next; null once the competition is over. */
export function currentJumper(state: CompetitionState): number | null {
  return state.finished ? null : (state.order[state.position] ?? null);
}

export interface StandingRow {
  competitor: number;
  /** 1 for the leader; tied competitors share a place. */
  place: number;
  totalPoints: number;
  scores: readonly (JumpScore | null)[];
}

/**
 * The classification after the jumps made so far: by total points, the higher first; competitors on the same
 * points share a place and keep the order of the first round's start list. Only competitors with a jump appear.
 */
export function standings(state: CompetitionState): StandingRow[] {
  return classify(
    state.startOrder.map((competitor) => ({
      competitor,
      scores: state.scores.map((round) => round[competitor] ?? null),
    })),
  );
}

/** The start list of the second round: the classification after the first, from the last to the leader. */
export function secondRoundOrder(state: CompetitionState): number[] {
  return standings(state)
    .map((r) => r.competitor)
    .toReversed();
}

export type CompetitionAction = { type: "scored"; score: JumpScore };

/** The competition after an action: a jump scored moves on to the next jumper, the next round, or the end. */
export function competitionReducer(state: CompetitionState, action: CompetitionAction): CompetitionState {
  const jumper = currentJumper(state);
  if (jumper === null) return state;
  const roundIndex = state.round - 1;
  const points = countedPoints(action.score, state.disqualification);
  const score = points === action.score.points ? action.score : { ...action.score, points };
  const scores = state.scores.map((round, i) =>
    i === roundIndex ? round.map((s, c) => (c === jumper ? score : s)) : round,
  );
  const next = { ...state, scores, position: state.position + 1 };
  if (next.position < next.order.length) return withTeamGroupOrder(next);
  if (state.round < ROUND_COUNT) {
    const second = { ...next, round: state.round + 1, position: 0 };
    return second.team === undefined ? { ...second, order: secondRoundOrder(next) } : withTeamGroupOrder(second);
  }
  return { ...next, finished: true };
}

/** The place of a competitor in the classification so far; null before their first jump. */
export function placeOf(state: CompetitionState, competitor: number): number | null {
  return standings(state).find((r) => r.competitor === competitor)?.place ?? null;
}
