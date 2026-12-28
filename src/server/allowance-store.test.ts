import { describe, expect, it } from "vitest";

import { ROOM } from "../multiplayer/room-rules";
import { createAllowanceStore, hmacNetwork, type AllowanceDeps } from "./allowance-store";
import { memoryDatabase } from "./test-support/memory-database";

const DAY_MS = 86_400_000;

const noop = (): void => undefined;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = noop;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const DAY0 = 20_000 * DAY_MS;
const NETWORK = "203.0.113.7";

function openAllowance(overrides: Partial<AllowanceDeps> = {}) {
  const { database, statements, sql, atomically } = memoryDatabase();
  let keyNumber = 0;
  const store = createAllowanceStore({
    sql,
    atomically,
    randomKey: () => {
      keyNumber += 1;
      return `${keyNumber.toString(16).padStart(2, "0")}${"ab".repeat(31)}`;
    },
    hmac: hmacNetwork,
    ...overrides,
  });
  const totalChanges = (): number =>
    Number((database.prepare("SELECT total_changes() AS n").get() as Record<string, unknown> | undefined)?.["n"] ?? 0);
  const row = (query: string, ...params: string[]): Record<string, unknown> | undefined =>
    database.prepare(query).get(...params);
  const rows = (query: string, ...params: string[]): Record<string, unknown>[] =>
    database.prepare(query).all(...params);
  return { database, statements, store, totalChanges, row, rows };
}

describe("the rules of the allowance", () => {
  it("refuses a network's grant past its day's rows, and starts empty on the next UTC day", async () => {
    const { store, row } = openAllowance();
    expect(await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0)).toBe(true);
    expect(await store.grant(NETWORK, 1, DAY0)).toBe(false);
    expect(await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0 + DAY_MS)).toBe(true);
    expect(Number(row("SELECT COUNT(*) AS n FROM allowance_network")?.["n"])).toBe(1);
    expect(Number(row("SELECT rows FROM allowance_network")?.["rows"])).toBe(ROOM.MAX_NETWORK_ROWS_PER_DAY);
  });

  it("refuses all networks together past the day's total", async () => {
    const { store } = openAllowance();
    const networks = Array.from({ length: 5 }, (_value, i) => `198.51.100.${i + 1}`);
    const outcomes = await Promise.all(
      networks.map((network) => store.grant(network, ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0)),
    );
    expect(outcomes).toEqual(networks.map(() => true));
    expect(await store.grant("203.0.113.1", 1, DAY0)).toBe(false);
  });

  it("writes one row after the day's first grant, and none for a refused grant", async () => {
    const { store, totalChanges } = openAllowance();
    let before = totalChanges();
    expect(await store.grant(NETWORK, 100, DAY0)).toBe(true);
    expect(totalChanges() - before).toBe(2);
    before = totalChanges();
    expect(await store.grant(NETWORK, 100, DAY0)).toBe(true);
    expect(totalChanges() - before).toBe(1);
    before = totalChanges();
    expect(await store.grant("203.0.113.8", 100, DAY0)).toBe(true);
    expect(totalChanges() - before).toBe(1);
    await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY - 200, DAY0);
    before = totalChanges();
    expect(await store.grant(NETWORK, 1, DAY0)).toBe(false);
    expect(totalChanges() - before).toBe(0);
  });

  it("writes nothing when the day's first grant is refused", async () => {
    const { store, database, totalChanges } = openAllowance();
    const before = totalChanges();
    expect(await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY + 1, DAY0)).toBe(false);
    expect(totalChanges()).toBe(before);
    expect(database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).toEqual([]);
  });

  it("keeps the network only as an HMAC under the day's random key, and has no secondary index", async () => {
    const { store, rows, row } = openAllowance();
    await store.grant(NETWORK, 10, DAY0);
    const day = row("SELECT day, key FROM allowance_day WHERE id = 1");
    const key = String(day?.["key"]);
    const stored = rows("SELECT network, rows FROM allowance_network");
    expect(stored).toHaveLength(1);
    expect(stored[0]?.["network"]).toBe(await hmacNetwork(key, NETWORK));
    expect(stored[0]?.["network"]).not.toBe(NETWORK);
    expect(rows("SELECT name FROM sqlite_master WHERE type = 'index'")).toEqual([]);
  });

  it("clears the old key and rows on the first grant of a new day, even when the alarm did not run", async () => {
    const { store, rows, database } = openAllowance();
    await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0);
    const oldKey = String(database.prepare("SELECT key FROM allowance_day WHERE id = 1").get()?.["key"]);
    const oldHash = String(database.prepare("SELECT network FROM allowance_network").get()?.["network"]);
    await store.grant(NETWORK, 10, DAY0 + DAY_MS);
    const newKey = String(database.prepare("SELECT key FROM allowance_day WHERE id = 1").get()?.["key"]);
    expect(newKey).not.toBe(oldKey);
    expect(rows("SELECT network, rows FROM allowance_network")).toEqual([
      { network: await hmacNetwork(newKey, NETWORK), rows: 10 },
    ]);
    expect(String(database.prepare("SELECT network FROM allowance_network").get()?.["network"])).not.toBe(oldHash);
    store.clear();
    expect(rows("SELECT * FROM allowance_network")).toEqual([]);
    expect(rows("SELECT * FROM allowance_day")).toEqual([]);
  });

  it("lets only one of two grants at once take the last free rows", async () => {
    const { sql, atomically } = memoryDatabase();
    let delayed = false;
    let waiting = 0;
    const waitingGate = deferred();
    const store = createAllowanceStore({
      sql,
      atomically,
      randomKey: () => "cd".repeat(32),
      hmac: async (key, network) => {
        if (delayed) {
          waiting += 1;
          if (waiting === 2) waitingGate.resolve();
          await waitingGate.promise;
        }
        return hmacNetwork(key, network);
      },
    });
    expect(await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY - 10, DAY0)).toBe(true);
    delayed = true;
    const outcomes = await Promise.all([store.grant(NETWORK, 6, DAY0), store.grant(NETWORK, 6, DAY0)]);
    expect(outcomes.toSorted((a, b) => Number(a) - Number(b))).toEqual([false, true]);
  });

  it("writes nothing for a concurrently refused grant on the last free rows of the whole day", async () => {
    const { store, totalChanges } = openAllowance();
    await store.grant("198.51.100.1", ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0);
    await store.grant("198.51.100.2", ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0);
    await store.grant("198.51.100.3", ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0);
    await store.grant("198.51.100.4", ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0);
    await store.grant("198.51.100.5", ROOM.MAX_NETWORK_ROWS_PER_DAY - 10, DAY0);
    const before = totalChanges();
    const outcomes = await Promise.all([store.grant("198.51.100.6", 6, DAY0), store.grant("198.51.100.7", 6, DAY0)]);
    expect(outcomes.toSorted((a, b) => Number(a) - Number(b))).toEqual([false, true]);
    expect(totalChanges() - before).toBe(1);
  });
});
