import type { DurableObject } from "cloudflare:workers";
import type { ListData } from "../multiplayer/room-list";
import { createRoomListStore } from "./room-list-store";

type Storage = ConstructorParameters<typeof DurableObject>[0]["storage"];

/** The only way the list object writes: its one meta row with all its data. */
export function createRoomListStorage(storage: Storage) {
  const store = createRoomListStore({
    sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
    atomically: (change) => storage.transactionSync(change),
  });
  let cached: ListData | null | undefined;

  function read(): ListData | null {
    if (cached === undefined) cached = store.read();
    return cached;
  }

  /** Takes `plan`'s next data and writes it; a plan with no next data writes nothing and returns its result. */
  function commit<T>(plan: (data: ListData | null) => { next: ListData; result: T } | { result: T }): T {
    const previous = read();
    const planned = plan(previous);
    if ("next" in planned) {
      store.write(previous, planned.next);
      cached = planned.next;
    }
    return planned.result;
  }

  return { read, commit };
}
