/**
 * The player's answers about error reports and visit counting. They have a key of their own: releases that do not
 * know them write the whole save and would drop them there, and no write of the save can make an answer.
 */
import { field } from "../game/field";
import { readableSave } from "./save-data";
import { readText, SAVE_KEY, type StorageBackend } from "./save-store";

/** @internal Exported for tests and tools; the game does not import it. */
export const CONSENT_KEY = "telemark.consent";
/**
 * The version of the text the player answers; raised when what is asked for changes.
 * @internal Exported for tests and tools; the game does not import it.
 */
export const CONSENT_TEXT_VERSION = 1;

export type ConsentTopic = "reports" | "visits";

interface ConsentAnswer {
  allowed: boolean;
  /** ISO 8601 time of the answer; empty for a refusal carried over from an older save. */
  dateIso: string;
  /** The version of the text answered; 0 for a refusal carried over from an older save. */
  textVersion: number;
}

/** Null for a question not answered yet: nothing is allowed by it. */
export type Consent = Readonly<Record<ConsentTopic, ConsentAnswer | null>>;

const NOT_ANSWERED: Consent = { reports: null, visits: null };

function asAnswer(value: unknown): ConsentAnswer | null {
  const allowed = field(value, "allowed");
  const dateIso = field(value, "dateIso");
  const textVersion = field(value, "textVersion");
  if (typeof allowed !== "boolean" || typeof dateIso !== "string" || typeof textVersion !== "number") return null;
  return { allowed, dateIso, textVersion };
}

function parsed(json: string | null): unknown {
  if (json === null) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Reads the stored answers. Counting visits used to be on by default, so a stored "on" is not an answer; a stored
 * "off" was the player's refusal and stays one.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function parseConsent(json: string | null, saveJson: string | null): Consent {
  const stored = parsed(json);
  const reports = asAnswer(field(stored, "reports"));
  const visits = asAnswer(field(stored, "visits"));
  const refusedBefore = saveJson !== null && readableSave(saveJson)?.settings.countVisits === false;
  const carried = refusedBefore ? { allowed: false, dateIso: "", textVersion: 0 } : null;
  return { reports, visits: visits ?? carried };
}

export interface ConsentStore {
  /** Null until the storage is read; the same object until something changes. */
  get: () => Consent | null;
  subscribe: (listener: () => void) => () => void;
  /** Reads the storage, at the start and after another window wrote. */
  load: () => Promise<void>;
  /** Takes effect at once, then is stored; when it cannot be stored it stands for this visit. */
  answer: (topic: ConsentTopic, allowed: boolean) => Promise<void>;
}

export function consentStore(backend: StorageBackend, now: () => string): ConsentStore {
  let current: Consent | null = null;
  // Answers of this window not stored yet: whatever is read meanwhile, they stand.
  const pending: Partial<Record<ConsentTopic, ConsentAnswer>> = {};
  const listeners = new Set<() => void>();
  let queue = Promise.resolve();
  const enqueue = (job: () => Promise<void>) => (queue = queue.then(job).catch(() => undefined));
  const show = (consent: Consent) => {
    current = { ...consent, ...pending };
    for (const listener of listeners) listener();
  };
  const read = async () =>
    parseConsent((await readText(backend, CONSENT_KEY)) ?? null, (await readText(backend, SAVE_KEY)) ?? null);
  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    load: () => enqueue(async () => show(await read())),
    answer(topic, allowed) {
      const mine = { allowed, dateIso: now(), textVersion: CONSENT_TEXT_VERSION };
      pending[topic] = mine;
      show(current ?? NOT_ANSWERED);
      return enqueue(async () => {
        const merged = { ...(await read()), [topic]: mine };
        await backend.set(CONSENT_KEY, JSON.stringify(merged));
        if (pending[topic] === mine) delete pending[topic];
        show(merged);
      });
    },
  };
}
