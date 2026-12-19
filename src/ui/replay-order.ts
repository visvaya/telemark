import type { ShelfEntry, ShelfKind } from "../storage/replay-shelf";

/** The groups of the replay list, in the order they are shown. */
export const GROUPS: readonly ShelfKind[] = ["record", "kept", "recent", "loaded"];

type Listed = Pick<ShelfEntry, "id" | "kind">;

/** The replays of one group as the list shows them: the newest first. */
export const groupEntries = <T extends Listed>(shelf: readonly T[], kind: ShelfKind): T[] =>
  shelf.filter((e) => e.kind === kind).toReversed();

/**
 * The replay the focus goes to when `removed` leave the list and the press was on `from`: the next one as the list
 * shows them, else the previous one, never one in a folded group; null when none is left.
 */
export function replayAfterRemoval(
  shelf: readonly Listed[],
  removed: ReadonlySet<string>,
  from: string,
  folded: ReadonlySet<ShelfKind>,
): string | null {
  const shown = GROUPS.filter((kind) => !folded.has(kind)).flatMap((kind) =>
    groupEntries(shelf, kind).map((e) => e.id),
  );
  const at = shown.indexOf(from);
  const left = (ids: string[]) => ids.find((id) => !removed.has(id));
  return left(shown.slice(at + 1)) ?? left(shown.slice(0, Math.max(at, 0)).toReversed()) ?? null;
}

/**
 * The groups that stay folded once the shelf changed: a group that got a replay opens, so the new one is seen.
 * The same set when nothing opened.
 */
export function foldedAfterChange(
  folded: ReadonlySet<ShelfKind>,
  before: readonly Listed[],
  after: readonly Listed[],
): ReadonlySet<ShelfKind> {
  const known = new Set(before.map((e) => e.id));
  const added = new Set(after.filter((e) => !known.has(e.id)).map((e) => e.kind));
  return [...folded].some((kind) => added.has(kind)) ? new Set([...folded].filter((kind) => !added.has(kind))) : folded;
}
