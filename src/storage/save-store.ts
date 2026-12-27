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
 * In localStorage a key never written gives null, so a failed read of any key there hides what may be stored. A
 * page's host may fail for such a key, so there a failed read says nothing of the key.
 */
const hidden = (backend: StorageBackend, texts: (string | null | undefined)[]): boolean =>
  backend.name === "localStorage" && texts.includes(undefined);

/**
 * The stored save as another window may have left it: `save` is null when there is none, it cannot be read, or a key
 * of it may be hidden. `complete` is false when a read of a key failed, so what it holds is not known; `teamRead`
 * says so of the team competition's key.
 */
export async function readSave(
  backend: StorageBackend,
): Promise<{ save: SaveData | null; teamRead: boolean; complete: boolean }> {
  const json = await readText(backend, SAVE_KEY);
  if (typeof json !== "string") return { save: null, teamRead: false, complete: json !== undefined };
  const team = await readText(backend, TEAM_CONTEST_KEY);
  const challenge = await readText(backend, CHALLENGE_KEY);
  if (hidden(backend, [team, challenge])) return { save: null, teamRead: false, complete: false };
  const save = readableSave(json, team ?? null, challenge ?? null);
  return { save, teamRead: team !== undefined, complete: team !== undefined && challenge !== undefined };
}

async function readKeys(backend: StorageBackend) {
  const save = await readText(backend, SAVE_KEY);
  const team = await readText(backend, TEAM_CONTEST_KEY);
  return { save, team, challenge: await readText(backend, CHALLENGE_KEY) };
}

const parsedKeys = ({ save, team, challenge }: Awaited<ReturnType<typeof readKeys>>): SaveData =>
  parseSave(save ?? null, team ?? null, challenge ?? null);

export async function loadSave(backend: StorageBackend): Promise<SaveData> {
  return parsedKeys(await readKeys(backend));
}

/**
 * The save a window starts with, from one read of the storage. `complete` is false when a read of a key failed, so
 * what is stored is not known; some hosts fail that way for a key never written. The setting to count visits is the
 * one to apply: the stored choice, the default with no save yet, and no where a choice made earlier may be out of
 * reach (the storage fails or is blocked, or the save is broken).
 */
export async function openSave(backend: StorageBackend): Promise<{ save: SaveData; complete: boolean }> {
  const keys = await readKeys(backend);
  const save = parsedKeys(keys);
  const outOfReach = backend.name === "memory" || keys.save === undefined;
  return {
    save: outOfReach ? withSettings(save, { countVisits: false }) : save,
    complete: Object.values(keys).every((text) => text !== undefined),
  };
}

/**
 * Stores the save merged with the stored one (see mergedSave), so a window holding an older save never writes over
 * a record another window stored; gives back what was stored, for the window to go on from. A read that a page's
 * host fails shows nothing of its key, so the window's own data stands for it: a competition it holds unread stays.
 * Such a failure that passes cannot be told from a key never written, so an older team competition of the window may
 * then go over a newer one. The team competition is written first, so one moved out of the save is never in neither
 * place; its key is not emptied after a read that failed, as what it holds is then not known. The daily challenge's
 * key is treated the same way.
 *
 * With `change`, it is made to the save as read just now, so nothing else of the window's save goes over a newer
 * one; `data` then adds its records, its challenge key when none is stored, what cannot be read, and its settings
 * when no save is stored.
 *
 * Nothing is written and the call rejects over a save written by a later version of the game, and when a key may be
 * hidden.
 */
export async function saveSave(
  backend: StorageBackend,
  data: SaveData,
  change?: (stored: SaveData) => SaveData,
): Promise<SaveData> {
  const teamStored = await readText(backend, TEAM_CONTEST_KEY);
  const saveStored = await readText(backend, SAVE_KEY);
  const challengeStored = await readText(backend, CHALLENGE_KEY);
  if (hidden(backend, [teamStored, saveStored, challengeStored])) throw new Error("The stored save cannot be read");
  if (typeof saveStored === "string" && isLaterSave(saveStored))
    throw new Error("The stored save is from a later version");
  const stored = parseSave(saveStored ?? null, teamStored ?? null, challengeStored ?? null);
  // Where each competition comes from: the storage, or the window when its key could not be read.
  const ofSave = saveStored === undefined ? data : stored;
  const ofTeam = teamStored === undefined ? data : stored;
  const unreadContests = { individual: ofSave.unreadContests?.individual, team: ofTeam.unreadContests?.team };
  const base = {
    ...stored,
    // With none read the window's stand, or the default would replace its no to counting visits.
    settings: typeof saveStored === "string" ? stored.settings : data.settings,
    // A record and a first challenge key stay on screen after a later read, so they go with every write.
    records: mergedSave(stored, data).records,
    challenge: stored.challenge ?? data.challenge,
    contests: { individual: ofSave.contests.individual, team: ofTeam.contests.team },
  };
  const mine = change === undefined ? data : change(base);
  const merged = mergedSave(stored, mine, { ...stored, unreadContests });
  const texts = saveTexts(merged);
  if (teamStored !== undefined || texts.team !== "null") await backend.set(TEAM_CONTEST_KEY, texts.team);
  if (challengeStored !== undefined || texts.challenge !== "null") await backend.set(CHALLENGE_KEY, texts.challenge);
  await backend.set(SAVE_KEY, texts.save);
  return merged;
}
