import type { HillChoice } from "../game/hill-choice";

/** How many hills of a group stand on one page of the training screen. */
const HILLS_PER_PAGE = 10;

/** The two groups of hills the training screen shows. */
export type HillGroup = "own" | "original";

/** The page shown for each group of hills; remembered by the game while it is open. */
export interface TrainingPages {
  own: number;
  original: number;
}

/** The hills of each group, in the order the screen lists them. */
export function hillsByGroup(hills: readonly HillChoice[]): { own: HillChoice[]; original: HillChoice[] } {
  return {
    own: hills.filter((hill) => hill.source === "own"),
    original: hills.filter((hill) => hill.source === "original"),
  };
}

/** How many pages a group of `count` hills takes. A group with no hills takes one empty page. */
export function pageCount(count: number): number {
  return Math.max(1, Math.ceil(count / HILLS_PER_PAGE));
}

/** A page number kept inside the pages a group of `count` hills has. */
export function clampPage(page: number, count: number): number {
  return Math.min(Math.max(0, Math.trunc(page)), pageCount(count) - 1);
}

/** The hills of one page of a group; a page number past either end falls back to the first or the last page. */
export function pageHills<T>(items: readonly T[], page: number): T[] {
  const at = clampPage(page, items.length);
  return items.slice(at * HILLS_PER_PAGE, at * HILLS_PER_PAGE + HILLS_PER_PAGE);
}

/**
 * The hill whose details are shown: the last hill pointed at or chosen when it stands on the visible list, else the
 * first hill there. Undefined only for an empty list.
 */
export function shownHill(visible: readonly HillChoice[], lastHillId: string | null): HillChoice | undefined {
  return visible.find((hill) => hill.id === lastHillId) ?? visible[0];
}
