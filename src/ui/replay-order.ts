import type { ShelfEntry, ShelfKind } from "../storage/replay-shelf";

/** The groups of the replay list, in the order they are shown. */
export const GROUPS: readonly ShelfKind[] = ["record", "kept", "recent", "loaded"];

type Listed = Pick<ShelfEntry, "id" | "kind">;

/** The replays of one group as the list shows them: the newest first. */
export const groupEntries = <T extends Listed>(shelf: readonly T[], kind: ShelfKind): T[] =>
  shelf.filter((e) => e.kind === kind).toReversed();
