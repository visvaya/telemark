import type { DurableObject } from "cloudflare:workers";
import type { ListData } from "../multiplayer/room-list";
import { createRoomListStore } from "./room-list-store";

type Storage = ConstructorParameters<typeof DurableObject>[0]["storage"];

/** The only way the list object writes: the meta row and the listed rows it changes. */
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

  /**
   * Takes `plan`'s next data and writes it. A plan with no next data writes nothing and returns its result; null means
   * the list has no rows yet for the plan.
   */
  function commit<T>(
    plan: (data: ListData | null) => { next: ListData; result: T } | { result: T } | null,
  ): Promise<T | null> {
    const previous = read();
    const planned = plan(previous);
    if (planned === null) return Promise.resolve(null);
    if (!("next" in planned)) return Promise.resolve(planned.result);
    store.write(previous, planned.next);
    cached = planned.next;
    return Promise.resolve(planned.result);
  }

  return { read, commit };
}
