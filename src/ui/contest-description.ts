import type { SavedContest } from "../game/contest-save";
import { originalHillNumber, type HillChoice } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";

const T = () => UI_TEXT.competition;

/** The title of a competition: a single one by its kind, a cup by the kind of cup, turns on one device by its name. */
export function competitionTitle(team: boolean, cup: boolean, turns = false): string {
  if (turns) return UI_TEXT.menu.multiplayer;
  if (team) return cup ? T().teamCupTitle : T().kinds.team;
  return cup ? T().cupTitle : T().kinds.individual;
}

/**
 * The hill ids of the kept competition that this device does not have, each once, in schedule order.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function missingHillIds(contest: SavedContest, hills: readonly HillChoice[]): string[] {
  const known = new Set(hills.map((h) => h.id));
  return [...new Set(contest.cup.schedule.filter((id) => !known.has(id)))];
}

/** Hills told without their names: those of the original by number, any other by its id. */
function unnamedHills(ids: readonly string[]): string {
  const numbers = ids.flatMap((id) => {
    const n = originalHillNumber(id);
    return n === null ? [] : [n];
  });
  const others = ids.filter((id) => originalHillNumber(id) === null);
  return [...(numbers.length > 0 ? [T().originalHillsByNumber(numbers)] : []), ...others].join(
    UI_TEXT.punctuation.list,
  );
}

/** Why the kept competition cannot go on here: the hills it lacks; null when it can. */
export function missingHillsMessage(contest: SavedContest, hills: readonly HillChoice[]): string | null {
  const missing = missingHillIds(contest, hills);
  const originalOnly = missing.every((id) => originalHillNumber(id) !== null);
  return missing.length === 0 ? null : T().missingHills(unnamedHills(missing), originalOnly);
}

/** One line that tells the kept competition: the cup and which competition, or the hill; and the round. */
export function contestDescription(contest: SavedContest, hills: readonly HillChoice[]): string {
  const { cup, place } = contest;
  const total = cup.schedule.length;
  const state = cup.competition;
  const round = state.finished ? T().keptFinal : T().round(state.round);
  if (total > 1) {
    const title = competitionTitle(state.team !== undefined, true);
    if (place === "end") return T().keptLine([title, T().keptOver]);
    if (place === "standings") return T().keptLine([title, T().keptStandings(cup.points.length, total)]);
    return T().keptLine([title, T().keptCompetition(cup.index + 1, total), round]);
  }
  const id = cup.schedule[cup.index] ?? "";
  const hill = hills.find((h) => h.id === id);
  const line = [hill ? UI_TEXT.hillLabel(hill.name, hill.kPointM) : unnamedHills([id]), round];
  return T().keptLine(state.team === undefined ? line : [T().keptTeams, ...line]);
}

/**
 * The short line under a kept competition's row in the menu: its cup and which competition, or its hill and round,
 * joined with commas, which the screen font has.
 */
export function contestMenuLine(contest: SavedContest, hills: readonly HillChoice[]): string {
  const { cup, place } = contest;
  const total = cup.schedule.length;
  const state = cup.competition;
  const round = state.finished ? T().keptFinal : T().round(state.round);
  if (total > 1) {
    const title = competitionTitle(state.team !== undefined, true);
    if (place === "end") return `${title}${UI_TEXT.punctuation.list}${T().keptOver}`;
    if (place === "standings") {
      return `${title}${UI_TEXT.punctuation.list}${T().keptStandings(cup.points.length, total)}`;
    }
    return `${title}${UI_TEXT.punctuation.list}${cup.index + 1}/${total}`;
  }
  const id = cup.schedule[cup.index] ?? "";
  const hill = hills.find((h) => h.id === id);
  const label = hill ? UI_TEXT.hillLabel(hill.name, hill.kPointM) : unnamedHills([id]);
  const parts = state.team === undefined ? [label, round] : [T().keptTeams, label, round];
  return parts.join(UI_TEXT.punctuation.list);
}

/** The hill of the saved competition's current placement, named or by its id when this device lacks it. */
function savedHillLabel(contest: SavedContest, hills: readonly HillChoice[]): string {
  const id = contest.cup.schedule[contest.cup.index] ?? "";
  const hill = hills.find((h) => h.id === id);
  return hill ? UI_TEXT.hillLabel(hill.name, hill.kPointM) : unnamedHills([id]);
}

/** The heading of a kept competition on the screen that asks whether to replace it: its cup or its kind. */
export function savedHeading(contest: SavedContest): string {
  const team = contest.cup.competition.team !== undefined;
  const total = contest.cup.schedule.length;
  return competitionTitle(team, total > 1, contest.settings.turns === true);
}

/**
 * The heading under the kind of competition on the screen that resumes it: the cup of a cup, and the hill of a
 * single competition, so it never repeats the kind above it.
 */
export function resumeHeading(contest: SavedContest, hills: readonly HillChoice[]): string {
  if (contest.cup.schedule.length === 1) return savedHillLabel(contest, hills);
  return competitionTitle(contest.cup.competition.team !== undefined, true);
}

/** Where a kept cup stands, as a short count for the question that offers to replace it ("4 z 13"). */
export function savedWhere(contest: SavedContest): string {
  const total = contest.cup.schedule.length;
  if (total > 1) return UI_TEXT.screenBar.event(contest.cup.index + 1, total);
  return contest.cup.competition.finished ? T().keptFinal : T().round(contest.cup.competition.round);
}

/** The line of a kept competition on the screen that resumes it: its hill and place, or how far on it is. */
export function resumeDescription(contest: SavedContest, hills: readonly HillChoice[]): string {
  const { cup, place } = contest;
  const total = cup.schedule.length;
  const state = cup.competition;
  if (place === "end") return T().keptOver;
  if (place === "standings") return T().keptStandings(cup.points.length, total);
  if (total > 1)
    return [savedHillLabel(contest, hills), T().keptCompetition(cup.index + 1, total)].join(UI_TEXT.punctuation.list);
  return state.finished ? T().keptFinal : T().round(state.round);
}
