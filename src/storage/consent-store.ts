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
// A no that was not answered here: worked out from the save at each read, and never stored.
const UNANSWERED_NO: ConsentAnswer = { allowed: false, dateIso: "", textVersion: 0 };

function asAnswer(value: unknown): ConsentAnswer | null {
  const allowed = field(value, "allowed");
  const dateIso = field(value, "dateIso");
  const textVersion = field(value, "textVersion");
  if (typeof allowed !== "boolean" || typeof dateIso !== "string" || typeof textVersion !== "number") return null;
  // A yes holds for the text it was given to; a no stays a no.
  if (allowed && textVersion < CONSENT_TEXT_VERSION) return null;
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
 * "off" was the player's refusal and stays one, also over a yes: an earlier release may have turned it off since.
 * A save that failed to read (undefined), or that makes no sense here (broken, or a later version's), may hold such a
 * refusal, so a yes to visits does not count for now.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function parseConsent(json: string | null, saveJson: string | null | undefined): Consent {
  const stored = parsed(json);
  const reports = asAnswer(field(stored, "reports"));
  const visits = asAnswer(field(stored, "visits"));
  const save = typeof saveJson === "string" ? readableSave(saveJson) : null;
  const unreadable = saveJson === undefined || (saveJson !== null && save === null);
  const refused = unreadable ? visits !== null : save?.settings.countVisits === false;
  return { reports, visits: refused && visits?.allowed !== false ? UNANSWERED_NO : visits };
}

export interface ConsentStore {
  /** Null until the storage is read; the same object until something changes. */
  get: () => Consent | null;
  subscribe: (listener: () => void) => () => void;
  /** Reads the storage, at the start and after another window wrote. */
  load: () => Promise<void>;
  /** Takes effect at once, then is stored; when it cannot be stored it stands for this visit. */
  answer: (topic: ConsentTopic, allowed: boolean) => Promise<void>;
  /**
   * Hears the answers given in this window, to keep them elsewhere too: a no at once, a yes only once it is stored,
   * so that a yes stands nowhere when storing it failed.
   */
  onAnswer: (listener: AnswerListener) => () => void;
}

type AnswerListener = (topic: ConsentTopic, allowed: boolean) => void;

/** An answer of this window not stored yet, and the date of the one it was given over. */
interface Pending {
  mine: ConsentAnswer;
  over: string | undefined;
}

// An answer stored since this one was given, with a later date, stands. The one answered over does not, whatever
// its date: a clock set wrong must not keep a yes from being taken back.
function givesWay({ mine, over }: Pending, stored: ConsentAnswer | null): boolean {
  return stored !== null && stored.dateIso > mine.dateIso && stored.dateIso !== over;
}

export function consentStore(backend: StorageBackend, now: () => string): ConsentStore {
  let current: Consent | null = null;
  // Whatever is read while these are not stored, they stand.
  const pending: Partial<Record<ConsentTopic, Pending>> = {};
  const listeners = new Set<() => void>();
  const hearers = new Set<AnswerListener>();
  let queue = Promise.resolve();
  const enqueue = (job: () => Promise<void>) => (queue = queue.then(job).catch(() => undefined));
  const tell = (topic: ConsentTopic, allowed: boolean) => {
    for (const hear of hearers) hear(topic, allowed);
  };
  const withPending = (consent: Consent, topic: ConsentTopic) => {
    const waiting = pending[topic];
    return waiting === undefined || givesWay(waiting, consent[topic]) ? consent[topic] : waiting.mine;
  };
  const show = (consent: Consent) => {
    current = { reports: withPending(consent, "reports"), visits: withPending(consent, "visits") };
    for (const listener of listeners) listener();
  };
  // The stored answers, and the save: undefined when it cannot be read.
  const texts = async () =>
    [(await readText(backend, CONSENT_KEY)) ?? null, await readText(backend, SAVE_KEY)] as const;
  const store = async (topic: ConsentTopic, waiting: Pending) => {
    const [json, saveJson] = await texts();
    // What is written back holds the answers alone, nothing that only the save says.
    const answers = parseConsent(json, null);
    const written = !givesWay(waiting, answers[topic]);
    if (written) await backend.set(CONSENT_KEY, JSON.stringify({ ...answers, [topic]: waiting.mine }));
    // Unless the player has answered again since.
    if (pending[topic] === waiting) {
      delete pending[topic];
      if (written && waiting.mine.allowed) tell(topic, true);
    }
    const stored = parseConsent(json, saveJson);
    show(written ? { ...stored, [topic]: waiting.mine } : stored);
  };
  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onAnswer(listener) {
      hearers.add(listener);
      return () => hearers.delete(listener);
    },
    load: () => enqueue(async () => show(parseConsent(...(await texts())))),
    answer(topic, allowed) {
      const mine = { allowed, dateIso: now(), textVersion: CONSENT_TEXT_VERSION };
      const waiting = { mine, over: current?.[topic]?.dateIso };
      pending[topic] = waiting;
      show(current ?? NOT_ANSWERED);
      if (!allowed) tell(topic, false);
      return enqueue(() => store(topic, waiting));
    },
  };
}
