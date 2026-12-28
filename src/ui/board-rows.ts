/** How many rows a long table shows from its top before the skipped ones. */
export const BOARD_TOP_ROWS = 8;

/** One item of a board: a row, or the mark of the places left out before it. */
export type BoardItem<T> =
  | { readonly kind: "row"; readonly row: T; readonly index: number }
  | { readonly kind: "skipped"; readonly after: number };

/**
 * The rows a board shows: all of them, or for a long table its best eight, every row of a player and the last
 * place, with a mark where places are left out. `canExpand` is true while the whole table has more to show.
 */
export function boardSlice<T>(
  rows: readonly T[],
  isPlayer: (row: T) => boolean,
  whole: boolean,
): { items: BoardItem<T>[]; canExpand: boolean } {
  const last = rows.length - 1;
  const omitted = rows.some((row, index) => index >= BOARD_TOP_ROWS && index !== last && !isPlayer(row));
  const kept = (row: T, index: number): boolean =>
    whole || !omitted || index < BOARD_TOP_ROWS || index === last || isPlayer(row);
  const items: BoardItem<T>[] = [];
  let previous = -1;
  for (const [index, row] of rows.entries()) {
    if (!kept(row, index)) continue;
    if (previous !== -1 && index > previous + 1) items.push({ kind: "skipped", after: previous });
    items.push({ kind: "row", row, index });
    previous = index;
  }
  return { items, canExpand: omitted };
}
