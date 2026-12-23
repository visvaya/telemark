import { ENGINE_REVISION, type ShelfEntry } from "../replay-shelf";

/** A seed of its own for each id, so that entries of different ids are different jumps. */
const seedOf = (id: string): number =>
  Array.from(id, (c) => c.charCodeAt(0)).reduce((sum, code) => (sum * 31 + code) % 1_000_003, 0);

/** A replay on the shelf for the tests, kept by hand unless `over` says otherwise. */
export function entry(id: string, over: Partial<ShelfEntry> = {}): ShelfEntry {
  return {
    id,
    kind: "kept",
    hill: { id: "own-1", name: "A", kPointM: 90 },
    dateIso: "2026-10-14T12:00:00.000Z",
    result: { distanceM: 88.5, points: 101.5, fell: false },
    newRecord: false,
    engineRevision: ENGINE_REVISION,
    replay: { kind: "own", seed: seedOf(id), inputs: "" },
    ...over,
  };
}

/** The replay of a hill record of the given distance. */
export const record = (id: string, distanceM: number, dateIso = "2026-10-14T12:00:00.000Z"): ShelfEntry =>
  entry(id, { kind: "record", dateIso, result: { distanceM, points: 100, fell: false } });
