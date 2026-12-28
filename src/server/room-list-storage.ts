import type { DurableObject } from "cloudflare:workers";
import { listWriteCost, withListTopUp, type ListData, type ListMeter } from "../multiplayer/room-list";
import { ROOM, utcDayOf } from "../multiplayer/room-rules";
import { createRoomListStore } from "./room-list-store";

type Storage = ConstructorParameters<typeof DurableObject>[0]["storage"];

export interface ListAllowance {
  grant: (network: string, rows: number, nowMs: number) => Promise<boolean>;
}

/** The fixed network key under which the list object's rows are granted. */
const ROOM_LIST_NETWORK = "room-list";

/** The only way the list object writes: every row, table and top-up counts in the meter kept in its meta row. */
export function createRoomListStorage(storage: Storage, allowance: ListAllowance) {
  const store = createRoomListStore({
    sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
    atomically: (change) => storage.transactionSync(change),
  });
  let cached: ListData | null | undefined;

  function read(): ListData | null {
    if (cached === undefined) cached = store.read();
    return cached;
  }

  /** Grants the rows a write needs; false when the day's allowance refuses. */
  async function ensureRows(previous: ListData | null, cost: number, nowMs: number): Promise<ListMeter | null> {
    const today = utcDayOf(nowMs);
    const current = previous?.meter ?? { granted: 0, spent: 0, day: 0 };
    const left = current.granted - current.spent;
    const needsNewDay = previous !== null && current.day < today;
    const needsRows = previous === null || left < cost || needsNewDay || left < ROOM.LIST_LOW_ROWS;
    let meter = current;
    if (needsRows) {
      const ask = Math.max(ROOM.LIST_TOP_UP_ROWS, cost + ROOM.LIST_RESERVE_ROWS);
      let granted: boolean;
      try {
        granted = await allowance.grant(ROOM_LIST_NETWORK, ask, nowMs);
      } catch (error) {
        if (previous === null || needsNewDay || left < cost) throw error;
        return meter;
      }
      if (granted) meter = withListTopUp(meter, ask, nowMs);
      else if (previous === null || needsNewDay || left < cost) return null;
    }
    if (meter.granted - meter.spent < cost) return null;
    return meter;
  }

  /**
   * Takes `plan`'s next data, grants what it needs and writes it, adding the cost to the meter. A plan with no next
   * data writes nothing and returns its result; null means no rows to write or the allowance refused them.
   */
  async function commit<T>(
    plan: (data: ListData | null) => { next: ListData; result: T } | { result: T } | null,
    nowMs: number,
  ): Promise<T | null> {
    const previous = read();
    const planned = plan(previous);
    if (planned === null) return null;
    if (!("next" in planned)) return planned.result;
    const cost = listWriteCost(previous, planned.next);
    const meter = await ensureRows(previous, cost, nowMs);
    if (meter === null) return null;
    const next: ListData = { ...planned.next, meter: { ...meter, spent: meter.spent + cost } };
    store.write(previous, next);
    cached = next;
    return planned.result;
  }

  return { read, commit };
}
