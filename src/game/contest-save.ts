import {
  COMPETITION_KINDS,
  CPU_LEVEL_SETTINGS,
  DISQUALIFICATION_RULES,
  MAX_CHOSEN_HILL_COUNT,
  competitionReducer,
  countedPoints,
  currentJumper,
  isDisqualified,
  isHillId,
  openTeamCompetition,
  parseCompetitionSettings,
  parseTeamCompetitionSettings,
  secondRoundOrder,
  type CompetitionSettings,
  type CompetitionState,
  type Competitor,
  type DisqualificationRule,
  type JumpScore,
} from "./competition";
import type { CompetitionRun } from "./competition-run";
import { POINTS_RULES, ruleOfStoredPoints, type PointsRule } from "../sim/jump-logic";
import { competitionCupPoints, cupPhase, cupStandings, cupTeams, TEAM_CUP_POINTS, type CupState } from "./cup";
import { field } from "./field";
import type { HillChoice } from "./hill-choice";
import { RIVAL_LANDINGS } from "./rival-landing";
import { TEAM_COUNT, TEAM_SIZE, teamEntry, type TeamContest } from "./team-competition";

/**
 * A competition kept between visits: everything needed to go on where the player was between two jumps. A jump in
 * progress is not kept: a player jumps again, and a watched computer jumper makes the same jump from its seed. The
 * same data goes into the game's save and into a competition file, and both are read back through
 * `parseSavedContest` alone, as neither can be trusted.
 */

/** Where the player was: the board of the current competition, the cup standings, or the end of the cup. */
const CONTEST_PLACES = ["board", "standings", "end"] as const;
export type ContestPlace = (typeof CONTEST_PLACES)[number];

export interface SavedContest {
  /** The settings the competition started with; later changes in the setup do not touch it. */
  settings: CompetitionSettings;
  /** How the competition counts points, fixed when it started. */
  pointsRule: PointsRule;
  /** The cup, with the hill id of every competition in order (`schedule`) and the current competition in it. */
  cup: CupState;
  roundStarted: boolean;
  /** The seed of the watched computer jump the player left during; null for none. */
  rivalSeed: number | null;
  /** The seed the competition was first drawn from; null for one kept before it was. */
  drawSeed: number | null;
  place: ContestPlace;
}

/** Bounds of what a saved competition may hold; beyond them it is refused. */
const CONTEST_LIMITS = {
  /** The places of players, and of computer jumpers, in an individual competition. */
  SLOT_COUNT: 8,
  /** A team competition's slots: a player's number, or a computer jumper's team place and member. */
  TEAM_SLOT_COUNT: TEAM_COUNT * TEAM_SIZE,
  MAX_COMPETITORS: 16,
  /** A double cup over every hill the setup lets a player choose. */
  MAX_COMPETITIONS: 2 * MAX_CHOSEN_HILL_COUNT,
  /**
   * CPU talents are drawn within 1.9 either way (spread 4: 4 x 0.3 + 1 x 0.7) and forms within 1 (`randomCentered`);
   * twice the widest is room enough, and anything beyond is not one the game drew.
   */
  MAX_CPU_TRAIT: 4,
  MAX_CPU_LEVEL: 4,
  MAX_DISTANCE_M: 1000,
  /** A measured distance is whole centimetres, within what single precision keeps of them (old saves hold half metres). */
  CENTIMETRE_TOLERANCE: 0.01,
  MAX_ABS_POINTS: 1000,
  ROUND_COUNT: 2,
  MAX_SEED: 0xffffffff,
} as const;
const L = CONTEST_LIMITS;

const isWhole = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

const isFiniteWithin = (v: unknown, limit: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit;

/** Each item read by `read`, or null when the value is not an array of `min` to `max` readable items. */
function listOf<T>(v: unknown, min: number, max: number, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length < min || v.length > max) return null;
  const out: T[] = [];
  for (const item of v as unknown[]) {
    const read1 = read(item);
    if (read1 === null) return null;
    out.push(read1);
  }
  return out;
}

const booleanOf = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

/** Whether `raw` holds everything of `read` as it is, arrays at their length: a lenient read that changed nothing. */
function asRead(read: unknown, raw: unknown): boolean {
  if (typeof read !== "object" || read === null) return read === raw;
  if (Array.isArray(read)) {
    return Array.isArray(raw) && raw.length === read.length && read.every((item, i) => asRead(item, raw[i]));
  }
  return Object.entries(read).every(([key, value]) => asRead(value, field(raw, key)));
}

/** The parts of the team settings that decide who takes part: their names and colours are read leniently. */
function teamRulesOf(read: CompetitionSettings["team"]): unknown {
  return {
    teams: read.teams.map(({ on, members }) => ({
      on,
      members: members.map(({ control, level }) => ({ control, level })),
    })),
    secondRound: read.secondRound,
  };
}

/**
 * The choices of a team competition. A team competition runs by its teams and the rule of its second round, so those
 * must be whole; the rest, and everything an individual competition only carries, takes its default where unreadable.
 * Names and colours of a team may be repaired while reading without refusing the save.
 */
function teamSettingsOf(v: unknown, kind: CompetitionSettings["kind"]): CompetitionSettings["team"] | null {
  const read = parseTeamCompetitionSettings(v);
  return kind !== "team" || asRead(teamRulesOf(read), v) ? read : null;
}

function settingsOf(v: unknown): CompetitionSettings | null {
  const rawHillIds = field(v, "hillIds");
  const hillIds =
    rawHillIds === null ? null : listOf(rawHillIds, 0, MAX_CHOSEN_HILL_COUNT, (id) => (isHillId(id) ? id : null));
  if (rawHillIds !== null && hillIds === null) return null;
  const players = listOf(field(v, "players"), L.SLOT_COUNT, L.SLOT_COUNT, booleanOf);
  const cpus = listOf(field(v, "cpus"), L.SLOT_COUNT, L.SLOT_COUNT, (slot) => {
    const on = field(slot, "on");
    const level = CPU_LEVEL_SETTINGS.find((l) => l === field(slot, "level"));
    return typeof on === "boolean" && level !== undefined ? { on, level } : null;
  });
  const doubleCup = field(v, "doubleCup");
  const watchCpu = field(v, "watchCpu");
  const disqualification = DISQUALIFICATION_RULES.find((r) => r === field(v, "disqualification"));
  const rawTurns = field(v, "turns");
  if (players === null || cpus === null || disqualification === undefined) return null;
  if (typeof doubleCup !== "boolean" || typeof watchCpu !== "boolean") return null;
  if (rawTurns !== undefined && typeof rawTurns !== "boolean") return null;
  const turns = rawTurns === true;
  // Competitions kept before there were team competitions have no kind: they are individual.
  const rawKind = field(v, "kind");
  const kind = rawKind === undefined ? "individual" : COMPETITION_KINDS.find((k) => k === rawKind);
  if (kind === undefined) return null;
  // A contest of turns is an individual contest of players alone, without watched rivals.
  if (turns && (kind !== "individual" || watchCpu || cpus.some((cpu) => cpu.on))) return null;
  const team = teamSettingsOf(field(v, "team"), kind);
  if (team === null) return null;
  // The jumpers' details decide nothing about the run: they are read leniently, as the teams' names and colours are.
  const { playerDetails, cpus: detailed } = parseCompetitionSettings(v);
  // Competitions kept before the landing of computer jumpers could be chosen ran with the original's.
  const rawLanding = field(v, "rivalLanding");
  const rivalLanding = rawLanding === undefined ? "original" : RIVAL_LANDINGS.find((l) => l === rawLanding);
  if (rivalLanding === undefined) return null;
  return {
    kind,
    team,
    hillIds,
    doubleCup,
    players,
    cpus: cpus.map((cpu, i) => ({ ...detailed[i], ...cpu })),
    playerDetails,
    watchCpu,
    disqualification,
    rivalLanding,
    ...(turns ? { turns: true } : {}),
  };
}

function competitorOf(v: unknown, slots: number): Competitor | null {
  const kind = field(v, "kind");
  const slot = field(v, "slot");
  if (!isWhole(slot, 0, slots - 1)) return null;
  if (kind === "player") return { kind, slot };
  if (kind !== "cpu") return null;
  const r = field(v, "record");
  const form1 = field(r, "form1");
  const form2 = field(r, "form2");
  const talent1 = field(r, "talent1");
  const talent2 = field(r, "talent2");
  const level = field(r, "level");
  const trait = (t: unknown): t is number => isFiniteWithin(t, L.MAX_CPU_TRAIT);
  if (!trait(form1) || !trait(form2) || !trait(talent1) || !trait(talent2)) return null;
  if (!isWhole(level, 0, L.MAX_CPU_LEVEL)) return null;
  return { kind, slot, record: { form1, form2, talent1, talent2, level } };
}

/** The entrants agree with the settings: the players and the computer jumpers switched on, in slot order. */
function entrantsMatch(entrants: readonly Competitor[], settings: CompetitionSettings): boolean {
  const entry = settings.kind === "team" ? teamEntry(settings.team) : null;
  const players = entry
    ? Array.from({ length: entry.players }, (_v, slot) => slot)
    : settings.players.flatMap((on, slot) => (on ? [slot] : []));
  const cpus = entry?.cpus ?? settings.cpus.flatMap((cpu, slot) => (cpu.on ? [{ slot, level: cpu.level }] : []));
  if (entrants.length !== players.length + cpus.length) return false;
  return entrants.every((e, i) => {
    if (i < players.length) return e.kind === "player" && e.slot === players[i];
    const cpu = cpus[i - players.length];
    if (e.kind !== "cpu" || cpu === undefined || e.slot !== cpu.slot) return false;
    // A level of the setting stays; the random setting draws one.
    return cpu.level > L.MAX_CPU_LEVEL || e.record.level === cpu.level;
  });
}

function scoreOf(v: unknown): JumpScore | null {
  const distanceM = field(v, "distanceM");
  const points = field(v, "points");
  const fell = field(v, "fell");
  if (!isFiniteWithin(distanceM, L.MAX_DISTANCE_M) || distanceM < 0) return null;
  if (Math.abs(distanceM * 100 - Math.round(distanceM * 100)) > L.CENTIMETRE_TOLERANCE) return null;
  if (!isFiniteWithin(points, L.MAX_ABS_POINTS) || typeof fell !== "boolean") return null;
  return { distanceM, points, fell };
}

/** Distinct indexes of competitors, `min` to `count` of them. */
function indexesOf(v: unknown, count: number, min: number): number[] | null {
  const list = listOf(v, min, count, (i) => (isWhole(i, 0, count - 1) ? i : null));
  return list !== null && new Set(list).size === list.length ? list : null;
}

const sameList = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** The scores of a round: a jump exactly for those who jumped, by the state. */
const jumpsAre = (round: readonly (JumpScore | null)[], jumped: ReadonlySet<number>): boolean =>
  round.every((s, c) => (s !== null) === jumped.has(c));

/** The scores of both rounds as written, a jump not made yet as null. */
function writtenScoresOf(v: unknown, n: number): (JumpScore | null)[][] | null {
  const read = listOf(v, L.ROUND_COUNT, L.ROUND_COUNT, (r) =>
    listOf(r, n, n, (s) => (s === null ? false : scoreOf(s))),
  )?.map((r) => r.map((s) => (s === false ? null : s)));
  // `false` only stands for a jump not made while the list is read, as null means unreadable there.
  return read ?? null;
}

/** The saves' scores; under fis a disqualified jump scores 0 (released saves kept a penalty). */
function scoresOf(v: unknown, n: number, rule: DisqualificationRule): (JumpScore | null)[][] | null {
  const read = writtenScoresOf(v, n);
  if (read === null || rule !== "fis") return read;
  // Only disqualified jumps are recounted: a negative sum already scored stays, as the order and cup points follow it.
  return read.map((r) =>
    r.map((s) => (s !== null && isDisqualified(s) ? { ...s, points: countedPoints(s, rule) } : s)),
  );
}

/**
 * The second round's order as the save has it, or null when it cannot follow from the first round. Released fis
 * saves left disqualified jumpers out: a finished one is read as it was, a running one goes on with them back.
 */
function secondRoundOrderOf(
  state: CompetitionState,
  first: readonly (JumpScore | null)[],
  second: readonly (JumpScore | null)[],
  order: readonly number[],
): readonly number[] | null {
  const firstRound = { ...state, round: 1, scores: [first, second.map(() => null)] };
  const full = secondRoundOrder(firstRound);
  if (sameList(order, full)) return order;
  const out = new Set(
    state.disqualification === "fis"
      ? state.startOrder.filter((c) => {
          const s = first[c] ?? null;
          return s !== null && isDisqualified(s);
        })
      : [],
  );
  if (out.size === 0) return null;
  const kept = full.filter((c) => !out.has(c));
  const leftOut = full.filter((c) => out.has(c));
  const appended = [...kept, ...leftOut];
  if (sameList(order, appended)) return order;
  if (!sameList(order, kept)) return null;
  return state.finished ? order : appended;
}

function competitionOf(
  v: unknown,
  competitors: readonly Competitor[],
  rule: DisqualificationRule,
): CompetitionState | null {
  const n = competitors.length;
  const round = field(v, "round");
  const finished = field(v, "finished");
  const disqualification = field(v, "disqualification");
  if (!isWhole(round, 1, L.ROUND_COUNT) || typeof finished !== "boolean" || disqualification !== rule) return null;
  const startOrder = indexesOf(field(v, "startOrder"), n, n);
  const order = indexesOf(field(v, "order"), n, round === 1 ? n : 1);
  const position = field(v, "position");
  if (startOrder === null || order === null || !isWhole(position, 0, order.length)) return null;
  if (finished !== (position === order.length)) return null;
  const scores = scoresOf(field(v, "scores"), n, rule);
  if (scores === null) return null;
  const state: CompetitionState = {
    competitors,
    round,
    order,
    position,
    scores,
    startOrder,
    disqualification: rule,
    finished,
  };
  const [first, second] = scores;
  if (first === undefined || second === undefined) return null;
  const done = new Set(order.slice(0, position));
  if (round === 1) {
    if (!sameList(order, startOrder) || !jumpsAre(first, done) || !jumpsAre(second, new Set())) return null;
    // A first round ends the competition only when everybody was disqualified under the released fis rule.
    if (finished) return rule === "fis" && first.every((s) => s !== null && isDisqualified(s)) ? state : null;
    return state;
  }
  if (!jumpsAre(first, new Set(startOrder))) return null;
  const finalOrder = secondRoundOrderOf(state, first, second, order);
  if (finalOrder === null || !jumpsAre(second, new Set(finalOrder.slice(0, position)))) return null;
  return { ...state, order: finalOrder };
}

/** The teams of a team competition: every team of the settings once, with its members, in start order. */
function teamsOf(v: unknown, settings: CompetitionSettings): TeamContest | null {
  const { teams } = teamEntry(settings.team);
  const drawn = listOf(field(v, "teams"), teams.length, teams.length, (item) => {
    const team = teams.find((t) => t.slot === field(item, "slot"));
    return team !== undefined && asRead(team.members, field(item, "members")) ? team : null;
  });
  if (drawn === null || new Set(drawn).size !== drawn.length) return null;
  const { secondRound } = settings.team;
  return field(v, "secondRound") === secondRound ? { teams: drawn, secondRound } : null;
}

/**
 * The team competition the jumps made so far give, run again from its draw: a saved one must be exactly it, so no
 * start list, round or score passes that the rules could not produce.
 */
function teamCompetitionOf(
  v: unknown,
  entrants: readonly Competitor[],
  settings: CompetitionSettings,
): CompetitionState | null {
  const team = teamsOf(field(v, "team"), settings);
  const scores = writtenScoresOf(field(v, "scores"), entrants.length);
  if (team === null || scores === null) return null;
  let state = openTeamCompetition(entrants, team, settings.disqualification);
  for (;;) {
    const jumper = currentJumper(state);
    const score = jumper === null ? null : (scores[state.round - 1]?.[jumper] ?? null);
    if (score === null) break;
    state = competitionReducer(state, { type: "scored", score });
  }
  const { round, order, position, startOrder, disqualification, finished } = state;
  const same = asRead({ round, order, position, startOrder, disqualification, finished }, v);
  return same && JSON.stringify(state.scores) === JSON.stringify(scores) ? state : null;
}

/** The current competition of a cup, of its kind, with these entrants as its competitors. */
function currentCompetitionOf(
  v: unknown,
  entrants: readonly Competitor[],
  settings: CompetitionSettings,
  slots: number,
): CompetitionState | null {
  const n = entrants.length;
  const competitors = listOf(field(v, "competitors"), n, n, (c) => competitorOf(c, slots));
  if (competitors === null || JSON.stringify(competitors) !== JSON.stringify(entrants)) return null;
  return settings.kind === "team"
    ? teamCompetitionOf(v, competitors, settings)
    : competitionOf(v, competitors, settings.disqualification);
}

/** Cup points as released versions gave them under the fis rule: an out jumper scored none. */
function legacyFisCupPoints(state: CompetitionState): number[] {
  const out = new Set(
    state.competitors.flatMap((_c, competitor) =>
      state.scores.some((round) => {
        const s = round[competitor] ?? null;
        return s !== null && isDisqualified(s);
      })
        ? [competitor]
        : [],
    ),
  );
  // standings() skips anyone without a jump, so blanking the out jumpers' scores leaves them unranked.
  const scores = state.scores.map((round) => round.map((s, competitor) => (out.has(competitor) ? null : s)));
  return competitionCupPoints({ ...state, scores });
}

/** Cup points a competition can give its teams: each the points of its place, tied teams those of the higher one. */
const isTeamResult = (row: readonly number[]): boolean =>
  row.every((points) => points === TEAM_CUP_POINTS[row.filter((other) => other > points).length]);

/** Whether the teams of a later competition of a team cup start in the reverse of the standings before it. */
function startsByStandings(cup: CupState): boolean {
  const teams = cupTeams(cup.competition);
  const before = cupStandings({ ...cup, points: cup.points.slice(0, cup.index) });
  return sameList(
    cup.competition.team?.teams.map((t) => t.slot) ?? [],
    before.map((r) => teams[r.entrant]?.slot).toReversed(),
  );
}

/**
 * The cup points and lots of a cup: of its entrants, or in a team cup of its teams. A team competition on one hill is
 * no cup: it has no points, and lots of its jumpers.
 */
function rankingOf(
  v: unknown,
  competition: CompetitionState,
  index: number,
  hillCount: number,
): Pick<CupState, "points" | "lots"> | null {
  const teams = competition.team?.teams.length;
  const teamCup = teams !== undefined && hillCount > 1;
  const n = teamCup ? teams : competition.competitors.length;
  const finishedCount = teams !== undefined && !teamCup ? 0 : index + (competition.finished ? 1 : 0);
  const points = listOf(field(v, "points"), finishedCount, finishedCount, (row) =>
    listOf(row, n, n, (p) => (isWhole(p, 0, L.MAX_ABS_POINTS) ? p : null)),
  );
  if (points === null || (teamCup && !points.every(isTeamResult))) return null;
  const rawLots = field(v, "lots");
  // A cup kept before the lots were drawn (0.22.1 and earlier) ranks its ties in entrant order; no team cup is as old.
  const lots = rawLots === undefined && !teamCup ? competition.competitors.map((_c, i) => i) : indexesOf(rawLots, n, n);
  return lots === null ? null : { points, lots };
}

/**
 * The cup points, the last of which follow from the current competition when that one is finished; null when they
 * do not.
 */
function pointsOfFinished(
  points: CupState["points"],
  competition: CompetitionState,
  rule: DisqualificationRule,
): CupState["points"] | null {
  const last = points.at(-1);
  if (!competition.finished || last === undefined) return points;
  const current = competitionCupPoints(competition);
  if (sameList(last, current)) return points;
  // An individual cup saved by a released version under fis gave the out jumper no points; read it, now by place.
  const released = competition.team === undefined && rule === "fis";
  return released && sameList(last, legacyFisCupPoints(competition)) ? points.with(points.length - 1, current) : null;
}

function cupOf(v: unknown, settings: CompetitionSettings): CupState | null {
  const slots = settings.kind === "team" ? L.TEAM_SLOT_COUNT : L.SLOT_COUNT;
  const schedule = listOf(field(v, "schedule"), 1, L.MAX_COMPETITIONS, (id) => (isHillId(id) ? id : null));
  if (schedule === null) return null;
  const index = field(v, "index");
  if (!isWhole(index, 0, schedule.length - 1)) return null;
  const entrants = listOf(field(v, "entrants"), 1, L.MAX_COMPETITORS, (c) => competitorOf(c, slots));
  if (entrants === null || !entrantsMatch(entrants, settings)) return null;
  const competition = currentCompetitionOf(field(v, "competition"), entrants, settings, slots);
  if (competition === null) return null;
  const ranking = rankingOf(v, competition, index, schedule.length);
  if (ranking === null) return null;
  const points = pointsOfFinished(ranking.points, competition, settings.disqualification);
  if (points === null) return null;
  const cup = { schedule, index, entrants, competition, points, lots: ranking.lots };
  const laterTeams = competition.team !== undefined && index > 0;
  return !laterTeams || startsByStandings(cup) ? cup : null;
}

/**
 * How a kept competition counts points; without the stored rule, as its scores tell, so that one from before the
 * counting could be chosen is DSJ2's. Undefined for a rule the game does not have.
 */
function pointsRuleOfKept(raw: unknown, scores: CompetitionState["scores"]): PointsRule | undefined {
  if (raw !== undefined) return POINTS_RULES.find((rule) => rule === raw);
  return ruleOfStoredPoints(scores.flat().flatMap((score) => (score === null ? [] : [score.points])));
}

/** A saved competition, or null for anything that is not a consistent one. Never throws; extra fields are ignored. */
export function parseSavedContest(v: unknown): SavedContest | null {
  try {
    const settings = settingsOf(field(v, "settings"));
    if (settings === null) return null;
    const cup = cupOf(field(v, "cup"), settings);
    const roundStarted = field(v, "roundStarted");
    const place = CONTEST_PLACES.find((p) => p === field(v, "place"));
    const rawRivalSeed = field(v, "rivalSeed");
    // Competitions kept before 0.32.6 have none: the watched jump is drawn when it is shown.
    const rivalSeed = rawRivalSeed === undefined ? null : rawRivalSeed;
    if (rivalSeed !== null && !isWhole(rivalSeed, 0, L.MAX_SEED)) return null;
    // It decides nothing about the run: whatever is no seed reads as none.
    const rawDrawSeed = field(v, "drawSeed");
    const drawSeed = isWhole(rawDrawSeed, 0, L.MAX_SEED) ? rawDrawSeed : null;
    if (cup === null || typeof roundStarted !== "boolean" || place === undefined) return null;
    // A contest of turns runs on one hill; a cup of them is not one.
    if (settings.turns === true && cup.schedule.length !== 1) return null;
    const state = cup.competition;
    const pointsRule = pointsRuleOfKept(field(v, "pointsRule"), state.scores);
    if (pointsRule === undefined) return null;
    // Between rounds: the second round is due and nobody has jumped in it.
    if (!roundStarted && (state.round !== 2 || state.position !== 0 || state.finished)) return null;
    const phase = cupPhase(cup);
    if (place === "standings" && phase !== "standings") return null;
    if (place === "end" && (phase !== "over" || cup.schedule.length < 2)) return null;
    return { settings, pointsRule, cup, roundStarted, rivalSeed, drawSeed, place };
  } catch {
    return null;
  }
}

/** What is kept of a run, with where the player is: never the jump in progress, nor the board's log. */
export const keptOf = (run: CompetitionRun, place: ContestPlace): SavedContest => ({
  settings: run.settings,
  pointsRule: run.pointsRule,
  cup: run.cup,
  roundStarted: run.roundStarted,
  rivalSeed: run.rivalSeed,
  drawSeed: run.drawSeed,
  place,
});

/** A kept competition as a run, on these hills (one per competition, as its schedule); null without one of them. */
export function runOfKept(contest: SavedContest, hills: readonly HillChoice[]): CompetitionRun | null {
  const scheduled = contest.cup.schedule.map((id) => hills.find((h) => h.id === id));
  const known = scheduled.filter((h): h is HillChoice => h !== undefined);
  const hill = known[contest.cup.index];
  if (known.length !== scheduled.length || hill === undefined) return null;
  return {
    hills: known,
    hill,
    settings: contest.settings,
    pointsRule: contest.pointsRule,
    cup: contest.cup,
    log: [],
    roundStarted: contest.roundStarted,
    rivalSeed: contest.rivalSeed,
    drawSeed: contest.drawSeed,
  };
}
