import type { DurableObjectState } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import type { Replay } from "../challenge/protocol";
import { deleteRetryMs } from "../multiplayer/room-rules";
import { createAllowanceStore, hmacNetwork, type AllowanceStore } from "./allowance-store";
import {
  createDayStore,
  type DayStore,
  type IssueOutcome,
  type JumpToRecord,
  type RecordOutcome,
  type UseOutcome,
} from "./day-store";
import { dayEnds, endDay } from "./day-end";

export interface ChallengeDayStore {
  readonly startMs: number;
  readonly store: DayStore;
}

/** The day's store and its start, checked from the object's name. */
export function challengeDayOf(ctx: DurableObjectState, randomUint32: () => number): ChallengeDayStore {
  const { id, storage } = ctx;
  const startMs = dayStartMs(id.name ?? "");
  if (startMs === null) throw new Error("a day of the challenge is named after its date");
  const store = createDayStore({
    sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
    atomically: (change) => storage.transactionSync(change),
    startMs,
    randomSeed: randomUint32,
  });
  return { startMs, store };
}

export async function dayIssue(
  ctx: DurableObjectState,
  store: DayStore,
  startMs: number,
  player: string,
  attempt: string,
  revision: number,
  nowMs: number,
): Promise<IssueOutcome> {
  // Set before anything is stored, so no day can be left without its end.
  const { storage } = ctx;
  if ((await storage.getAlarm()) === null) await storage.setAlarm(dayEnds(startMs).lastJumpMs);
  return store.issue(player, attempt, revision, nowMs);
}

export const dayUse = (store: DayStore, player: string, attempt: string, nowMs: number): UseOutcome =>
  store.use(player, attempt, nowMs);

export const dayRecord = (store: DayStore, jump: JumpToRecord, nowMs: number): RecordOutcome =>
  store.record(jump, nowMs);

export const dayRename = (store: DayStore, player: string, name: string): boolean => store.rename(player, name);

export const dayTable = (store: DayStore, player: string | null): ReturnType<DayStore["table"]> => store.table(player);

export const dayReplay = (store: DayStore, id: number, nowMs: number): Replay | null => store.replay(id, nowMs);

export const dayForget = (store: DayStore, player: string, nowMs: number): void => store.forget(player, nowMs);

export async function dayAlarm(
  ctx: DurableObjectState,
  store: DayStore,
  startMs: number,
  nowMs: number,
  report: (error: unknown) => void,
): Promise<void> {
  const { storage } = ctx;
  await endDay(startMs, {
    nowMs,
    dropEmptyAttempts: () => {
      store.dropEmptyAttempts();
    },
    deleteAll: () => storage.deleteAll(),
    setAlarm: (atMs) => storage.setAlarm(atMs),
    report,
  });
}

/** The allowance's store over the object's storage. */
export function allowanceStoreOf(ctx: DurableObjectState, randomKey: () => string): AllowanceStore {
  const { storage } = ctx;
  return createAllowanceStore({
    sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
    atomically: (change) => storage.transactionSync(change),
    randomKey,
    hmac: hmacNetwork,
  });
}

export async function allowanceGrant(
  ctx: DurableObjectState,
  store: AllowanceStore,
  network: string,
  rows: number,
  nowMs: number,
): Promise<boolean> {
  const { outcome, createdDay } = await store.grant(network, rows, nowMs);
  if (outcome !== "granted") return false;
  if (createdDay) await ctx.storage.setAlarm(store.dayEndAlarmMs(store.dayOf(nowMs)));
  return true;
}

export const allowanceReturnRows = (store: AllowanceStore, rows: number, day: number, nowMs: number): Promise<void> => {
  store.returnRows(rows, day, nowMs);
  return Promise.resolve();
};

export async function allowanceAlarm(ctx: DurableObjectState, store: AllowanceStore, nowMs: number): Promise<void> {
  const row = store.dayRow();
  if (row === null) return;
  if (row.day >= store.dayOf(nowMs)) {
    await ctx.storage.setAlarm(store.dayEndAlarmMs(row.day));
    return;
  }
  try {
    store.clear();
  } catch (error) {
    let failures = row.retries + 1;
    try {
      failures = store.noteRetry();
    } catch {}
    await ctx.storage.setAlarm(nowMs + deleteRetryMs(failures));
    throw error;
  }
}
