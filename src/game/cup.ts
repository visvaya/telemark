import { BorlandRandom } from "../sim/borland-random";
import { drawCpuForm } from "../sim/cpu-pilot";
import {
  competitionReducer,
  drawEntrants,
  openCompetition,
  openDrawnCompetition,
  openTeamCompetition,
  standings,
  type CompetitionSettings,
  type CompetitionState,
  type Competitor,
  type JumpScore,
} from "./competition";
import { shuffled } from "./competition-common";
import { drawTeamCompetition, teamStandings, type TeamContest } from "./team-competition";

/**
 * A World Cup or a team cup: a series of competitions on the chosen hills, with cup points per competition and cup
 * standings, of the entrants or of the teams. The state is plain data (it can be stored as JSON) and changes only
 * through `cupReducer`.
 */

/**
 * Cup points by the place in a competition (place 1 first); places beyond the table score nothing.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const CUP_POINTS: readonly number[] = [100, 80, 60, 50, 45, 40, 36, 32, 29, 26, 24, 22, 20, 18, 16, 15];

/** The cup points of a place in a competition; none without a place. */
export const cupPointsFor = (place: number | null | undefined): number => CUP_POINTS[(place ?? 0) - 1] ?? 0;

/** Cup points of a team cup by a team's place in a competition, as in DSJ2. */
export const TEAM_CUP_POINTS: readonly number[] = [200, 160, 120, 100];

export interface CupState {
  /** Hill ids, one per competition, in the order they run. */
  schedule: readonly string[];
  /** The index in `schedule` of the current competition. */
  index: number;
  /**
   * Everybody in the cup, players first, then computer jumpers; the index is the same in every competition. A
   * computer jumper's talents stay for the whole cup; the form is the one of the current competition.
   */
  entrants: readonly Competitor[];
  competition: CompetitionState;
  /**
   * Cup points of every finished competition, per entrant, or in a team cup per team (see `cupTeams`); none of a
   * team competition on one hill, which is no cup.
   */
  points: readonly (readonly number[])[];
  /**
   * The lots drawn with the cup: every entrant index once, or in a team cup every team index, the first ranked
   * highest. They order those equal on cup points and on every place (FIS World Cup rules, art. 3.1.3: in the end
   * the lot decides).
   */
  lots: readonly number[];
}

export type CupPhase = "competition" | "standings" | "over";

export type CupAction = { type: "scored"; score: JumpScore } | { type: "nextCompetition"; seed: number };

export interface CupStandingRow {
  /** The index in `entrants`, or in a team cup the index of a team in `cupTeams`. */
  entrant: number;
  /** 1 for the leader; entrants tied on points share a place until the final standings. */
  place: number;
  totalPoints: number;
  /** The points of the last finished competition; 0 before the first one ends. */
  lastPoints: number;
  /** Competitions won, a shared first place included. */
  wins: number;
}

/**
 * The competitions of a cup: the chosen hills that are on the list, in the order of the list (the original runs
 * its hills in that order, whatever order they were ticked in); null chooses the first hill of the list, and so does
 * a choice none of whose hills is on the list any more (the original's files went). Only an empty choice (the
 * player cleared it) chooses none. A double cup runs the whole series twice.
 */
export function cupSchedule(
  chosen: readonly string[] | null,
  listIds: readonly string[],
  doubleCup: boolean,
): string[] {
  const found = chosen === null ? [] : listIds.filter((id) => chosen.includes(id));
  const series = found.length === 0 && chosen?.length !== 0 ? listIds.slice(0, 1) : found;
  return doubleCup ? [...series, ...series] : series;
}

/**
 * The teams of a team competition in the order of their places in the settings, which the points and the lots of a
 * team cup are indexed by; the competition itself lists them in its start order. None in an individual one.
 */
export const cupTeams = (competition: CompetitionState): TeamContest["teams"] =>
  competition.team?.teams.toSorted((a, b) => a.slot - b.slot) ?? [];

/**
 * A new cup drawn from `seed`: the computer jumpers' talents once, then the first competition as a single one, then
 * the lots. A team competition on one hill is no cup: it draws no lots of the teams and is kept as released versions
 * read it, with the jumpers in their order.
 */
export function startCup(settings: CompetitionSettings, schedule: readonly string[], seed: number): CupState {
  const rng = new BorlandRandom(seed);
  if (settings.kind === "team") {
    const { competitors, team } = drawTeamCompetition(settings.team, rng);
    const competition = openTeamCompetition(competitors, team, settings.disqualification);
    const lots = schedule.length > 1 ? shuffled(team.teams.length, rng) : competitors.map((_c, i) => i);
    return { schedule, index: 0, entrants: competitors, competition, points: [], lots };
  }
  const entrants = drawEntrants(settings, rng);
  const competition = openDrawnCompetition(entrants, settings.disqualification, rng);
  return { schedule, index: 0, entrants, competition, points: [], lots: shuffled(entrants.length, rng) };
}

/**
 * Cup points of a finished competition per competitor, or in a team competition per team (see `cupTeams`): by place;
 * nothing without a place.
 */
export function competitionCupPoints(competition: CompetitionState): number[] {
  const { team } = competition;
  if (team === undefined) {
    const places = new Map(standings(competition).map((r) => [r.competitor, r.place]));
    return competition.competitors.map((_c, i) => cupPointsFor(places.get(i)));
  }
  const places = new Map(teamStandings(competition).map((r) => [team.teams[r.team]?.slot, r.place]));
  return cupTeams(competition).map(({ slot }) => TEAM_CUP_POINTS[(places.get(slot) ?? 0) - 1] ?? 0);
}

/** What orders a cup: the points of all competitions and how often each place was taken, place 1 first. */
interface CupTally {
  readonly totalPoints: number;
  readonly places: readonly number[];
}

/**
 * The tally of the cup points of the finished competitions. The places are counted up to the last scoring: a cup has
 * at most as many competitors as its table has places, and the table falls with every place, so the points tell the
 * place (shared places share their points).
 */
export const cupTally = (scored: readonly number[], table: readonly number[] = CUP_POINTS): CupTally => ({
  totalPoints: scored.reduce((sum, points) => sum + points, 0),
  places: table.map((of) => scored.filter((points) => points === of).length),
});

/** More points first, then more wins, then more second places, and so on; 0 when everything is the same. */
export function compareCupTallies(a: CupTally, b: CupTally): number {
  const at = a.places.findIndex((count, i) => count !== b.places[i]);
  return b.totalPoints - a.totalPoints || (at < 0 ? 0 : (b.places[at] ?? 0) - (a.places[at] ?? 0));
}

/** A competition running, the cup standings due before the next one, or the cup over (one hill: after it). */
export function cupPhase(state: CupState): CupPhase {
  if (!state.competition.finished) return "competition";
  return state.index + 1 < state.schedule.length ? "standings" : "over";
}

/**
 * Cup standings: by total points, the higher first. Entrants on the same points are ordered as in the FIS World
 * Cup rules (art. 3.1.3): more wins, then more second places and so on, and in the end the lots. During the cup
 * they share a place, as FIS standings do during a season; the final standings give each a place of their own.
 */
export function cupStandings(state: CupState): CupStandingRow[] {
  const last = state.points.at(-1);
  const lot = new Map(state.lots.map((entrant, rank) => [entrant, rank]));
  const table = state.competition.team === undefined ? CUP_POINTS : TEAM_CUP_POINTS;
  const rows = (state.competition.team?.teams ?? state.entrants)
    .map((_e, entrant) => {
      const scored = state.points.map((competition) => competition[entrant] ?? 0);
      const tally = cupTally(scored, table);
      return { entrant, ...tally, lastPoints: last?.[entrant] ?? 0, wins: tally.places[0] ?? 0 };
    })
    .toSorted(
      (a, b) => compareCupTallies(a, b) || (lot.get(a.entrant) ?? a.entrant) - (lot.get(b.entrant) ?? b.entrant),
    );
  const final = cupPhase(state) === "over";
  return rows.map(({ places: _places, ...r }, at) => ({
    ...r,
    place: final ? at + 1 : rows.findIndex((o) => o.totalPoints === r.totalPoints) + 1,
  }));
}

/** Whether any entrants of the standings are on the same points, so the rules for ties ordered them. */
export const tiedOnPoints = (rows: readonly CupStandingRow[]): boolean =>
  rows.some((r, at) => rows[at - 1]?.totalPoints === r.totalPoints);

/**
 * Who leads the cup once a competition has finished, as indexes into `entrants`: everybody on place 1 of the cup
 * standings, in a team cup every jumper of a team on it.
 */
export function cupLeaders(state: CupState): number[] {
  if (state.points.length === 0) return [];
  const leaders = cupStandings(state)
    .filter((r) => r.place === 1)
    .map((r) => r.entrant);
  const teams = cupTeams(state.competition);
  return state.competition.team === undefined ? leaders : leaders.flatMap((i) => teams[i]?.members ?? []);
}

/** New forms for the computer jumpers, in entrant order; talents stay. */
function withNewForms(entrants: readonly Competitor[], rng: BorlandRandom): Competitor[] {
  return entrants.map((e) => (e.kind === "cpu" ? { ...e, record: { ...e.record, ...drawCpuForm(rng) } } : e));
}

/** The competition after `previous`, with the start list in `order`: of the entrants, or of the teams of a team cup. */
function nextCompetition(
  previous: CompetitionState,
  entrants: readonly Competitor[],
  order: readonly number[],
): CompetitionState {
  const { team, disqualification } = previous;
  if (team === undefined) return openCompetition(entrants, order, disqualification);
  const teams = cupTeams(previous);
  return openTeamCompetition(entrants, { ...team, teams: order.flatMap((i) => teams[i] ?? []) }, disqualification);
}

/**
 * The cup after an action: a jump scored in the current competition (its cup points recorded when it finishes), or
 * the next competition, with new forms and the start list from the cup standings; the latter only between
 * competitions.
 */
export function cupReducer(state: CupState, action: CupAction): CupState {
  if (action.type === "scored") {
    if (state.competition.finished) return state;
    const competition = competitionReducer(state.competition, action);
    if (!competition.finished) return { ...state, competition };
    const cup = competition.team === undefined || state.schedule.length > 1;
    const points = cup ? [...state.points, competitionCupPoints(competition)] : state.points;
    return { ...state, competition, points };
  }
  if (cupPhase(state) !== "standings") return state;
  const entrants = withNewForms(state.entrants, new BorlandRandom(action.seed));
  // The cup leader jumps last, and of tied entrants or teams the one ranked higher, as in FIS start lists.
  const order = cupStandings(state)
    .map((r) => r.entrant)
    .toReversed();
  return {
    ...state,
    index: state.index + 1,
    entrants,
    competition: nextCompetition(state.competition, entrants, order),
  };
}
