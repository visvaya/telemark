import type { DurableObject } from "cloudflare:workers";
import type { RoomState } from "../multiplayer/room";
import { planDeleteFailure, planWrite } from "../multiplayer/room-meter";
import { ROOM } from "../multiplayer/room-rules";
import { createRoomStore } from "./room-store";

type Storage = ConstructorParameters<typeof DurableObject>[0]["storage"];

/** What making a room writes: its table (2 rows), its row and its alarm. */
const CREATE_ROWS = 4;

/** The only way the room object writes: its row, its alarm and its deletion all count in the meter in its row. */
export function createRoomStorage(storage: Storage) {
  const store = createRoomStore({
    sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
    atomically: (change) => storage.transactionSync(change),
  });

  async function create(
    state: RoomState,
    granted: number,
    day: number,
    alarmAtMs: number,
    listRows = 0,
  ): Promise<boolean> {
    const spent = CREATE_ROWS + listRows;
    if (ROOM.DELETE_ROWS + spent > granted)
      throw new Error("the making grant does not cover the room and its deletion");
    if (!store.create({ ...state, meter: { granted, spent, day }, alarmAtMs })) return false;
    await storage.setAlarm(alarmAtMs);
    return true;
  }

  /** Writes the row and starts setting the alarm, both counted; `hardStop` when the grant does not cover them. */
  function commit(previous: RoomState, next: RoomState, alarmAtMs: number | null, forceAlarm: boolean, nowMs: number) {
    const plan = planWrite(previous, next, alarmAtMs, forceAlarm, nowMs);
    if (plan.kind === "none")
      return { state: plan.state, stored: previous, changed: false, alarm: null, hardStop: false };
    if (plan.kind === "hardStop")
      return { state: previous, stored: previous, changed: false, alarm: null, hardStop: true };
    store.write(previous, plan.state);
    const alarm = plan.alarmAtMs === null ? null : storage.setAlarm(plan.alarmAtMs);
    return { state: plan.state, stored: plan.state, changed: plan.changed, alarm, hardStop: false };
  }

  /** Stores the room as ended before any list or deletion await, paid from the deletion reserve in its grant. */
  function markEnded(previous: RoomState, next: RoomState): RoomState {
    if (previous.ended) return previous;
    const ended: RoomState = {
      ...next,
      ended: true,
      meter: previous.meter,
      alarmAtMs: previous.alarmAtMs,
    };
    store.write(previous, ended);
    return ended;
  }

  /** Keeps the meter and the failed attempts of a deletion that did not go, then alarms the next try. */
  async function recordDeleteFailure(previous: RoomState, nowMs: number): Promise<RoomState> {
    const next = planDeleteFailure(previous, nowMs);
    if (next === null) throw new Error("the room has no rows left to record a failed deletion");
    store.write(previous, next);
    await storage.setAlarm(next.alarmAtMs ?? nowMs);
    return next;
  }

  return {
    read: () => store.read(),
    create,
    commit,
    markEnded,
    recordDeleteFailure,
    retryAlarm: (atMs: number): Promise<void> => storage.setAlarm(atMs),
    removeAll: () => storage.deleteAll(),
  };
}

export type RoomStorage = ReturnType<typeof createRoomStorage>;
