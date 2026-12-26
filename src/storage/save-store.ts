import { field } from "../game/field";
import { DEFAULT_SETTINGS, mergedSave, parseSave, readableSave, saveTexts, type SaveData } from "./save-data";

/** Where saves live; chosen at run time by `detectBackend`. */
export interface StorageBackend {
  readonly name: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

/** @internal Exported for tests and tools; the game does not import it. */
export const SAVE_KEY = "telemark.save";
/**
 * The team competition under way, apart from the save: released versions that know one competition write the whole
 * save and would drop it there.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const TEAM_CONTEST_KEY = "telemark.team-contest";
/**
 * The daily challenge's part, apart from the save for the same reason: a release without it writes the whole save and
 * would drop the player's key, and with it the way to delete the results.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const CHALLENGE_KEY = "telemark.challenge";

/** The synchronous part of the Web Storage API that the game uses. */
export interface SyncKeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Host-provided async storage (window.storage) when present; values may come back wrapped. */
function hostBackend(store: object): StorageBackend | null {
  const get: unknown = Reflect.get(store, "get");
  const set: unknown = Reflect.get(store, "set");
  if (typeof get !== "function" || typeof set !== "function") return null;
  return {
    name: "window.storage",
    async get(key) {
      const v: unknown = await Reflect.apply(get, store, [key]);
      if (typeof v === "string") return v;
      const wrapped = field(v, "value");
      return typeof wrapped === "string" ? wrapped : null;
    },
    async set(key, value) {
      await Reflect.apply(set, store, [key, value]);
    },
  };
}

function localBackend(storage: SyncKeyValue): StorageBackend {
  return {
    name: "localStorage",
    get: (key) => Promise.resolve(storage.getItem(key)),
    set: (key, value) => {
      storage.setItem(key, value);
      return Promise.resolve();
    },
  };
}

/** @internal Exported for tests and tools; the game does not import it. */
export function memoryBackend(): StorageBackend {
  const map = new Map<string, string>();
  return {
    name: "memory",
    get: (key) => Promise.resolve(map.get(key) ?? null),
    set: (key, value) => {
      map.set(key, value);
      return Promise.resolve();
    },
  };
}

/** Picks the first storage that works: window.storage, then localStorage, then memory (lost on reload). */
export function detectBackend(scope: { storage?: unknown; localStorage?: SyncKeyValue } = globalThis): StorageBackend {
  const host = typeof scope.storage === "object" && scope.storage !== null ? hostBackend(scope.storage) : null;
  if (host) return host;
  try {
    const ls = scope.localStorage;
    if (ls) {
      const probe = `${SAVE_KEY}.probe`;
      ls.setItem(probe, "1");
      ls.removeItem(probe);
      return localBackend(ls);
    }
  } catch {
    // Storage disabled (private mode, blocked cookies): fall through.
  }
  return memoryBackend();
}

/** The text under a key, or undefined when the read fails, as some hosts do for a key never written. */
async function readText(backend: StorageBackend, key: string): Promise<string | null | undefined> {
  try {
    return await backend.get(key);
  } catch {
    return undefined;
  }
}

/**
 * The stored save, or null when there is none, it cannot be read, or the storage fails: nothing to take in.
 * `teamRead` is false when the team competition's key could not be read, so what it holds is not known.
 */
export async function readSave(backend: StorageBackend): Promise<{ save: SaveData; teamRead: boolean } | null> {
  const json = await readText(backend, SAVE_KEY);
  if (typeof json !== "string") return null;
  const team = await readText(backend, TEAM_CONTEST_KEY);
  const save = readableSave(json, team ?? null, (await readText(backend, CHALLENGE_KEY)) ?? null);
  return save === null ? null : { save, teamRead: team !== undefined };
}

export async function loadSave(backend: StorageBackend): Promise<SaveData> {
  const save = await readText(backend, SAVE_KEY);
  const team = await readText(backend, TEAM_CONTEST_KEY);
  return parseSave(save ?? null, team ?? null, (await readText(backend, CHALLENGE_KEY)) ?? null);
}

/**
 * Whether the stored choice allows counting visits. With no save there yet the default stands; when a choice made
 * earlier may be out of reach (the storage fails or is blocked, or the save is broken), nothing is counted.
 */
export async function visitsAllowed(backend: StorageBackend): Promise<boolean> {
  if (backend.name === "memory") return false;
  const json = await readText(backend, SAVE_KEY);
  if (json === null) return DEFAULT_SETTINGS.countVisits;
  return json !== undefined && (readableSave(json)?.settings.countVisits ?? false);
}

/**
 * Stores the save merged with the stored one (see mergedSave), so a window holding an older save never writes over
 * a record another window stored; gives back what was stored, for the window to go on from. A read that fails shows
 * nothing of its key, so the window's own data stands for it: a competition it holds unread stays. The team
 * competition is written first, so one moved out of the save is never in neither place; its key is not emptied
 * after a read that failed, as what it holds is then not known. The daily challenge's key is treated the same way.
 *
 * With `change`, it is made to the save as read just now, so nothing else of the window's save goes over a newer
 * one; `data` then stands for the save only when its read fails.
 */
export async function saveSave(
  backend: StorageBackend,
  data: SaveData,
  change?: (stored: SaveData) => SaveData,
): Promise<SaveData> {
  const teamStored = await readText(backend, TEAM_CONTEST_KEY);
  const saveStored = await readText(backend, SAVE_KEY);
  const challengeStored = await readText(backend, CHALLENGE_KEY);
  const stored = parseSave(saveStored ?? null, teamStored ?? null, challengeStored ?? null);
  const unreadContests = {
    individual: (saveStored === undefined ? data : stored).unreadContests?.individual,
    team: (teamStored === undefined ? data : stored).unreadContests?.team,
  };
  const base = challengeStored === undefined ? { ...stored, challenge: data.challenge } : stored;
  const mine = change === undefined ? data : change(saveStored === undefined ? data : base);
  const merged = mergedSave(stored, mine, { ...stored, unreadContests });
  const texts = saveTexts(merged);
  if (teamStored !== undefined || texts.team !== "null") await backend.set(TEAM_CONTEST_KEY, texts.team);
  if (challengeStored !== undefined || texts.challenge !== "null") await backend.set(CHALLENGE_KEY, texts.challenge);
  await backend.set(SAVE_KEY, texts.save);
  return merged;
}
