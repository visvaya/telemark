import { field } from "../game/field";
import { isLaterSave, mergedSave, parseSave, readableSave, saveTexts, withSettings, type SaveData } from "./save-data";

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

type KeyTexts = Record<"save" | "team" | "challenge", string | null | undefined>;

/** The texts of the keys; one that cannot be read now stands as in `known`. */
async function readKeys(backend: StorageBackend, known: Partial<KeyTexts> = {}): Promise<KeyTexts> {
  // Null means nothing stored, which a newer read may tell; only a failed one leaves the older text.
  const text = async (key: string, older: string | null | undefined) => {
    const read = await readText(backend, key);
    return read === undefined ? older : read;
  };
  const save = await text(SAVE_KEY, known.save);
  const team = await text(TEAM_CONTEST_KEY, known.team);
  return { save, team, challenge: await text(CHALLENGE_KEY, known.challenge) };
}

const parsedKeys = ({ save, team, challenge }: KeyTexts): SaveData =>
  parseSave(save ?? null, team ?? null, challenge ?? null);

export async function loadSave(backend: StorageBackend): Promise<SaveData> {
  return parsedKeys(await readKeys(backend));
}

/** How often a start reads a storage that fails a read, and how long it waits between two reads. */
const STARTUP_READ = { TRIES: 3, PAUSE_MS: 100 } as const;

const pause = (waitMs: number) => new Promise((resolve) => setTimeout(resolve, waitMs));

/** The keys, each as last read; all are read again while one has not been read, `tries` times in all. */
async function startupKeys(
  backend: StorageBackend,
  wait: typeof pause,
  tries: number,
  known?: KeyTexts,
): Promise<KeyTexts> {
  const keys = await readKeys(backend, known);
  if (tries === 1 || !Object.values(keys).includes(undefined)) return keys;
  await wait(STARTUP_READ.PAUSE_MS);
  return startupKeys(backend, wait, tries - 1, keys);
}

/**
 * The save a window starts with. A failing read may pass, so it is tried again; a key that still cannot be read
 * stands as not stored. The setting to count visits is the one to apply: the stored choice, the default with no save
 * yet, and no where a choice made earlier may be out of reach (the storage fails or is blocked, or the save is
 * broken).
 */
export async function openSave(backend: StorageBackend, wait = pause): Promise<SaveData> {
  const keys = await startupKeys(backend, wait, STARTUP_READ.TRIES);
  const save = parsedKeys(keys);
  const outOfReach = backend.name === "memory" || keys.save === undefined;
  return outOfReach ? withSettings(save, { countVisits: false }) : save;
}

/**
 * Stores the save merged with the stored one (see mergedSave), so a window holding an older save never writes over
 * a record another window stored; gives back what was stored, for the window to go on from. A read that fails shows
 * nothing of its key, so the window's own data stands for it: a competition it holds unread stays. The team
 * competition is written first, so one moved out of the save is never in neither place; its key is not emptied
 * after a read that failed, as what it holds is then not known. The daily challenge's key is treated the same way.
 *
 * With `change`, it is made to the save as read just now, so nothing else of the window's save goes over a newer
 * one; `data` then stands for the save only when its read fails, and its settings when none is stored.
 *
 * A save written by a later version of the game is left as it is: nothing is written, and the call rejects.
 */
export async function saveSave(
  backend: StorageBackend,
  data: SaveData,
  change?: (stored: SaveData) => SaveData,
): Promise<SaveData> {
  const teamStored = await readText(backend, TEAM_CONTEST_KEY);
  const saveStored = await readText(backend, SAVE_KEY);
  const challengeStored = await readText(backend, CHALLENGE_KEY);
  if (typeof saveStored === "string" && isLaterSave(saveStored))
    throw new Error("The stored save is from a later version");
  const stored = parseSave(saveStored ?? null, teamStored ?? null, challengeStored ?? null);
  const unreadContests = {
    individual: (saveStored === undefined ? data : stored).unreadContests?.individual,
    team: (teamStored === undefined ? data : stored).unreadContests?.team,
  };
  const base = {
    ...stored,
    // With none stored the window's stand, or the default would replace its no to counting visits.
    settings: saveStored === null ? data.settings : stored.settings,
    challenge: challengeStored === undefined ? data.challenge : stored.challenge,
  };
  const mine = change === undefined ? data : change(saveStored === undefined ? data : base);
  const merged = mergedSave(stored, mine, { ...stored, unreadContests });
  const texts = saveTexts(merged);
  if (teamStored !== undefined || texts.team !== "null") await backend.set(TEAM_CONTEST_KEY, texts.team);
  if (challengeStored !== undefined || texts.challenge !== "null") await backend.set(CHALLENGE_KEY, texts.challenge);
  await backend.set(SAVE_KEY, texts.save);
  return merged;
}
