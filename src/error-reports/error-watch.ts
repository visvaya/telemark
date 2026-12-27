/**
 * Keeps the first errors of the page in memory, so they can be reported if the player agrees; it sends nothing. Set
 * up before React, so errors of the start are kept too, also those React's screens die of.
 */
import { field } from "../game/field";

/** An error as the page saw it, with the screen open then. */
export interface SeenError {
  error: Error;
  atMs: number;
  screen: string;
}

const WAITING_LIMIT = 5;

export interface ErrorWatch {
  /** Names the screen open now, for the errors to come. */
  setScreen: (screen: string) => void;
  /** Whether any error was seen on this page. */
  failed: () => boolean;
  subscribe: (listener: () => void) => () => void;
  /** Gives the errors kept since the last call, and keeps them no longer. */
  take: () => SeenError[];
}

export function errorWatch(page: Pick<EventTarget, "addEventListener">, now: () => number): ErrorWatch {
  let screen = "start";
  let waiting: SeenError[] = [];
  let failed = false;
  const listeners = new Set<() => void>();
  // Only errors: a script of another origin gives null, and a thrown text may say anything.
  const see = (error: unknown) => {
    if (!(error instanceof Error)) return;
    failed = true;
    const kept = waiting.some((seen) => seen.error.stack === error.stack && seen.error.message === error.message);
    if (!kept && waiting.length < WAITING_LIMIT) waiting.push({ error, atMs: now(), screen });
    for (const listener of listeners) listener();
  };
  page.addEventListener("error", (event) => see(field(event, "error")));
  page.addEventListener("unhandledrejection", (event) => see(field(event, "reason")));
  return {
    setScreen(name) {
      screen = name;
    },
    failed: () => failed,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    take() {
      const taken = waiting;
      waiting = [];
      return taken;
    },
  };
}
