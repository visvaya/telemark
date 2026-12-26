import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { HEADERS, answerChallenge, refusal, type RemoteDay } from "./challenge-api";
import {
  createDayStore,
  type DayStore,
  type IssueOutcome,
  type JumpToRecord,
  type RecordOutcome,
  type UseOutcome,
} from "./day-store";
import { dayEnds, endDay } from "./day-end";
import type { Replay } from "../challenge/protocol";

interface RateLimit {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

interface Env {
  CHALLENGE_DAYS: { getByName: (day: string) => RemoteDay };
  API_LIMIT: RateLimit;
  START_LIMIT: RateLimit;
}

/** One day of the challenge with its database. A class because the host keeps state only in instances of one. */
export class ChallengeDay extends DurableObject {
  readonly #store: DayStore;
  readonly #startMs: number;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { id, storage } = this.ctx;
    const startMs = dayStartMs(id.name ?? "");
    if (startMs === null) throw new Error("a day of the challenge is named after its date");
    this.#startMs = startMs;
    this.#store = createDayStore({
      sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
      atomically: (change) => storage.transactionSync(change),
      startMs,
      randomSeed: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
    });
  }

  async issue(player: string, attempt: string, revision: number, nowMs: number): Promise<IssueOutcome> {
    // Set before anything is stored, so no day can be left without its end.
    const { storage } = this.ctx;
    if ((await storage.getAlarm()) === null) await storage.setAlarm(dayEnds(this.#startMs).lastJumpMs);
    return this.#store.issue(player, attempt, revision, nowMs);
  }

  use(player: string, attempt: string, nowMs: number): UseOutcome {
    return this.#store.use(player, attempt, nowMs);
  }

  record(jump: JumpToRecord, nowMs: number): RecordOutcome {
    return this.#store.record(jump, nowMs);
  }

  rename(player: string, name: string): boolean {
    return this.#store.rename(player, name);
  }

  table(player: string | null): ReturnType<DayStore["table"]> {
    return this.#store.table(player);
  }

  replay(id: number, nowMs: number): Replay | null {
    return this.#store.replay(id, nowMs);
  }

  forget(player: string, nowMs: number): void {
    this.#store.forget(player, nowMs);
  }

  /** Rings after the last jump of the day, and again when the day's time to be kept is over. */
  async alarm(): Promise<void> {
    const { storage } = this.ctx;
    await endDay(this.#startMs, {
      nowMs: Date.now(),
      dropEmptyAttempts: () => {
        this.#store.dropEmptyAttempts();
      },
      deleteAll: () => storage.deleteAll(),
      setAlarm: (atMs) => storage.setAlarm(atMs),
      // oxlint-disable-next-line no-console -- the log of the server is its console
      report: (error) => console.error(error),
    });
  }
}

// The host calls the default export.
// oxlint-disable-next-line import/no-default-export
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const response = await answerChallenge(request, {
        dayStore: (day) => env.CHALLENGE_DAYS.getByName(day),
        nowMs: () => Date.now(),
        firstDay: CHALLENGE.FIRST_DAY,
        withinLimit: async (limit, network) => {
          const limiter = limit === "start" ? env.START_LIMIT : env.API_LIMIT;
          return (await limiter.limit({ key: network })).success;
        },
      });
      return response ?? new Response(null, { status: 404, headers: HEADERS });
    } catch (error) {
      // For whoever follows the server's log: the player gets an answer the game can explain, without the details.
      // oxlint-disable-next-line no-console -- the log of the server is its console
      console.error(error);
      return refusal("failed");
    }
  },
};
