import { idbRecord } from "./idb-record";
import { field } from "../game/field";

/** The player's original game files, as far as they have been chosen. */
export interface GameFiles {
  exe?: Uint8Array;
  dat?: Uint8Array;
}

/** @internal Exported for tests and tools; the game does not import it. */
export const GAME_FILES_SCHEMA_VERSION = 1;

/** Keeps the game files between visits so the original hills load on their own. */
export interface GameFilesStore {
  /** "indexedDB" or "memory" (gone on reload). */
  readonly name: string;
  load(): Promise<GameFiles>;
  /** Stores the files given; a file not given stays as it is stored. Gives back what is stored then. */
  save(files: GameFiles): Promise<GameFiles>;
  /** Removes the files; false when the browser would not remove the stored ones, which then return on a later visit. */
  clear(): Promise<boolean>;
  /**
   * Removes the stored Dsj.exe only while it still is `exe`, byte for byte, so one another tab stored meanwhile
   * stays. A stored Dsj.dat stays either way.
   */
  forgetExeIfStill(exe: Uint8Array): Promise<void>;
}

function bytes(v: unknown): Uint8Array | undefined {
  if (v instanceof Uint8Array) return v;
  if (v instanceof ArrayBuffer) return new Uint8Array(v);
  return undefined;
}

/**
 * Reads a stored record; anything unknown or damaged yields no files.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function parseStoredGameFiles(v: unknown): GameFiles {
  if (field(v, "schemaVersion") !== GAME_FILES_SCHEMA_VERSION) return {};
  const exe = bytes(field(v, "exe"));
  const dat = bytes(field(v, "dat"));
  return { ...(exe ? { exe } : {}), ...(dat ? { dat } : {}) };
}

function record(files: GameFiles): object {
  return {
    schemaVersion: GAME_FILES_SCHEMA_VERSION,
    ...(files.exe ? { exe: files.exe } : {}),
    ...(files.dat ? { dat: files.dat } : {}),
  };
}

function sameBytes(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}

/** The record with the given files put over the stored ones. */
function withFiles(current: unknown, files: GameFiles): object {
  return record({ ...parseStoredGameFiles(current), ...files });
}

/** The record without its Dsj.exe when that is `exe`; any other record as it was. */
function withoutExe(current: unknown, exe: Uint8Array): unknown {
  const { exe: held, dat } = parseStoredGameFiles(current);
  return sameBytes(held, exe) ? record(dat ? { dat } : {}) : current;
}

/** @internal Exported for tests and tools; the game does not import it. */
export function memoryGameFilesStore(): GameFilesStore {
  let stored: unknown = null;
  return {
    name: "memory",
    load: () => Promise.resolve(parseStoredGameFiles(stored)),
    save: (files) => {
      stored = withFiles(stored, files);
      return Promise.resolve(parseStoredGameFiles(stored));
    },
    clear: () => {
      stored = null;
      return Promise.resolve(true);
    },
    forgetExeIfStill: (exe) => {
      stored = withoutExe(stored, exe);
      return Promise.resolve();
    },
  };
}

/** The database of the game files; it predates this module's other stores and keeps its name. */
const GAME_FILES_PLACE = { db: "telemark", store: "files", key: "game" } as const;

function indexedDbStore(idb: IDBFactory): GameFilesStore {
  const stored = idbRecord(idb, GAME_FILES_PLACE);
  return {
    name: "indexedDB",
    load: async () => parseStoredGameFiles(await stored.get()),
    // Read and written in one transaction, here and below, so no other tab writes between.
    save: async (files) => parseStoredGameFiles(await stored.update((current) => withFiles(current, files))),
    clear: async () => {
      await stored.delete();
      return true;
    },
    forgetExeIfStill: async (exe) => {
      await stored.update((current) => withoutExe(current, exe));
    },
  };
}

/**
 * IndexedDB when the browser offers it (files of several hundred kB do not fit localStorage's limits well),
 * otherwise memory. A store that fails later (blocked in a sandboxed frame) is replaced by `withFallback`.
 */
export function detectGameFilesStore(scope: { indexedDB?: IDBFactory } = globalThis): GameFilesStore {
  try {
    if (scope.indexedDB) return withFallback(indexedDbStore(scope.indexedDB));
  } catch {
    // Access to indexedDB itself can throw in locked-down frames.
  }
  return memoryGameFilesStore();
}

/**
 * Uses `primary` until it fails once, then keeps the files in memory for the rest of the visit.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function withFallback(primary: GameFilesStore): GameFilesStore {
  let active = primary;
  const memory = memoryGameFilesStore();
  const run = async <T>(op: (store: GameFilesStore) => Promise<T>): Promise<T> => {
    try {
      return await op(active);
    } catch {
      active = memory;
      return op(active);
    }
  };
  return {
    get name() {
      return active.name;
    },
    load: () => run((s) => s.load()),
    save: (files) => run((s) => s.save(files)),
    clear: async () => {
      const before = active;
      await run((s) => s.clear());
      // Removed only from memory when the store that held the files failed to remove them.
      return active === before;
    },
    forgetExeIfStill: (exe) => run((s) => s.forgetExeIfStill(exe)),
  };
}
