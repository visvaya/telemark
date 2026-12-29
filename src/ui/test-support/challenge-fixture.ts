import type { Challenge } from "../use-challenge";

export const DAY = "2027-01-15";
const ignore = () => undefined;

/** A challenge as the result and day screens see it, with one part changed. */
export function challenge(changes: Partial<Challenge> = {}): Challenge {
  return {
    saved: { key: "k".repeat(43), name: "Ala", days: [DAY], pending: null },
    revision: 0,
    day: null,
    setDay: ignore,
    serverToday: DAY,
    setServerToday: ignore,
    folded: { calendar: false, table: false, data: true },
    setFolded: ignore,
    name: "Ala",
    setName: ignore,
    last: null,
    resultLeft: false,
    dismissResult: ignore,
    attempts: {},
    lapsed: false,
    sending: { at: "idle" },
    resend: () => Promise.resolve({ at: "idle" }),
    asking: null,
    start: () => Promise.resolve({ ok: false, error: "failed" }),
    rename: () => Promise.resolve(null),
    jumpHooks: () => ({
      seed: 1,
      nowMs: Date.now,
      lastStartMs: 0,
      onLapsed: ignore,
      onUsed: ignore,
      onScored: ignore,
    }),
    replaySource: () => null,
    forgetState: "idle",
    forget: () => Promise.resolve(),
    ...changes,
  };
}
