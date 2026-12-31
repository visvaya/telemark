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
  const rules = createAllowanceStore({
    sql,
    atomically,
    randomKey: () => {
      keyNumber += 1;
      return `${keyNumber.toString(16).padStart(2, "0")}${"ab".repeat(31)}`;
    },
    hmac: hmacNetwork,
    ...overrides,
  });
  const store = {
    ...rules,
    grant: async (network: string, rows: number, nowMs: number): Promise<boolean> =>
      (await rules.grant(network, rows, nowMs)).outcome === "granted",
  };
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

  it("refuses all networks together past the day's total, counting what the allowance writes", async () => {
    const { store, row } = openAllowance();
    const networks = Array.from({ length: 5 }, (_value, i) => `198.51.100.${i + 1}`);
    const fit = Math.floor(ROOM.MAX_ROWS_PER_DAY / ROOM.MAX_NETWORK_ROWS_PER_DAY);
    expect(fit).toBeGreaterThan(0);
    expect(fit).toBeLessThan(networks.length);
    const outcomes = await Promise.all(
      networks.map((network) => store.grant(network, ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0)),
    );
    expect(outcomes.filter(Boolean)).toHaveLength(fit);
    expect(outcomes.filter((one) => !one)).toHaveLength(networks.length - fit);
    const used = Number(row("SELECT total FROM allowance_day WHERE id = 1")?.["total"]);
    const left = ROOM.MAX_ROWS_PER_DAY - used;
    expect(await store.grant("203.0.113.1", left - 1, DAY0)).toBe(false);
    expect(await store.grant("203.0.113.1", left - 2, DAY0)).toBe(true);
  });

  it("writes its day row and the network row for every grant, and none for a refused grant", async () => {
    const { store, totalChanges, row } = openAllowance();
    let before = totalChanges();
    expect(await store.grant(NETWORK, 100, DAY0)).toBe(true);
    expect(totalChanges() - before).toBe(2);
    expect(Number(row("SELECT total FROM allowance_day")?.["total"])).toBe(100 + 7);
    before = totalChanges();
    expect(await store.grant(NETWORK, 100, DAY0)).toBe(true);
    expect(totalChanges() - before).toBe(2);
    expect(Number(row("SELECT total FROM allowance_day")?.["total"])).toBe(200 + 7 + 2);
    before = totalChanges();
    expect(await store.grant("203.0.113.8", 100, DAY0)).toBe(true);
    expect(totalChanges() - before).toBe(2);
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

  it("counts an IPv6 address under its first 48 bits", async () => {
    const { store, rows } = openAllowance();
    await store.grant("2001:db8:1:2::1", 10, DAY0);
    await store.grant("2001:db8:1:3::9", 20, DAY0);
    expect(rows("SELECT rows FROM allowance_network")).toEqual([{ rows: 30 }]);
    await store.grant("2001:db8:2:0::1", 5, DAY0);
    expect(
      rows("SELECT rows FROM allowance_network")
        .map((r) => Number(r["rows"]))
        .toSorted((a, b) => a - b),
    ).toEqual([5, 30]);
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

  it("counts a grant carrying an earlier day in the stored day and never wipes a newer one", async () => {
    const { store, rows, row } = openAllowance();
    await store.grant(NETWORK, 100, DAY0 + DAY_MS);
    const key = String(row("SELECT key FROM allowance_day")?.["key"]);
    const total = Number(row("SELECT total FROM allowance_day")?.["total"]);
    expect(await store.grant("203.0.113.8", 20, DAY0)).toBe(true);
    expect(String(row("SELECT key FROM allowance_day")?.["key"])).toBe(key);
    expect(Number(row("SELECT day FROM allowance_day")?.["day"])).toBe(20_001);
    expect(Number(row("SELECT total FROM allowance_day")?.["total"])).toBe(total + 20 + 2);
    expect(rows("SELECT COUNT(*) AS n FROM allowance_network")[0]?.["n"]).toBe(2);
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
    expect(await store.grant(NETWORK, ROOM.MAX_NETWORK_ROWS_PER_DAY - 10, DAY0)).toMatchObject({ outcome: "granted" });
    delayed = true;
    const outcomes = await Promise.all([store.grant(NETWORK, 6, DAY0), store.grant(NETWORK, 6, DAY0)]);
    expect(outcomes.map(({ outcome }) => outcome).toSorted()).toEqual(["dayFull", "granted"]);
  });

  it("writes nothing for a concurrently refused grant on the last free rows of the whole day", async () => {
    const { store, row, totalChanges } = openAllowance();
    const fit = Math.floor(ROOM.MAX_ROWS_PER_DAY / ROOM.MAX_NETWORK_ROWS_PER_DAY);
    const filled = await Promise.all(
      Array.from({ length: fit }, (_value, i) =>
        store.grant(`198.51.100.${i + 1}`, ROOM.MAX_NETWORK_ROWS_PER_DAY, DAY0),
      ),
    );
    expect(filled.every(Boolean)).toBe(true);
    const used = Number(row("SELECT total FROM allowance_day WHERE id = 1")?.["total"]);
    const next = (offset: number) => `198.51.100.${fit + offset}`;
    expect(await store.grant(next(1), ROOM.MAX_ROWS_PER_DAY - used - 12, DAY0)).toBe(true);
    const before = totalChanges();
    const outcomes = await Promise.all([store.grant(next(2), 6, DAY0), store.grant(next(3), 6, DAY0)]);
    expect(outcomes.toSorted((a, b) => Number(a) - Number(b))).toEqual([false, true]);
    expect(totalChanges() - before).toBe(2);
  });
});
