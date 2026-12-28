import { ROOM } from "../multiplayer/room-rules";
import type { Sql } from "./day-table";

/** The fixed name of the one allowance object all rooms share. */
export const ROOM_ALLOWANCE_NAME = "all-rooms";

const DAY_MS = 86_400_000;
/** How long after the UTC day's end the alarm deletes its key and counts. */
const ALARM_DELAY_MS = 1_000;
/** How long after a failed deletion the allowance tries again. */
const RETRY_MS = 60 * 60 * 1000;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS allowance_day (id INTEGER PRIMARY KEY CHECK (id = 1), day INTEGER NOT NULL, key TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS allowance_network (network TEXT PRIMARY KEY, rows INTEGER NOT NULL) WITHOUT ROWID",
];

type GrantOutcome = "granted" | "dayFull";

export interface AllowanceDeps {
  sql: Sql;
  /** Runs a change of the database as one: when it fails halfway, nothing of it stays. */
  atomically: <T>(change: () => T) => T;
  /** A fresh secret for one UTC day, as hex. */
  randomKey: () => string;
  /** The keyed hash under which one network is kept. */
  hmac: (key: string, network: string) => Promise<string>;
}

interface DayRow {
  day: number;
  key: string;
}

const dayOf = (nowMs: number): number => Math.floor(nowMs / DAY_MS);
const dayEndAlarmMs = (day: number): number => (day + 1) * DAY_MS + ALARM_DELAY_MS;

function dayRowOf(sql: Sql): DayRow | null {
  const row = sql("SELECT day, key FROM allowance_day WHERE id = 1")[0];
  return row === undefined ? null : { day: Number(row["day"]), key: String(row["key"]) };
}

function totalRows(sql: Sql): number {
  return Number(sql("SELECT COALESCE(SUM(rows), 0) AS n FROM allowance_network")[0]?.["n"] ?? 0);
}

function networkRows(sql: Sql, network: string): number {
  const row = sql("SELECT rows FROM allowance_network WHERE network = ?", network)[0];
  return row === undefined ? 0 : Number(row["rows"]);
}

/**
 * The rules of the one allowance object: a UTC day's key, the keyed hashes of networks and the rows granted to them.
 * Hashing is asynchronous and happens before the day's counts are read; from that read to the write there is no
 * await, so two grants at once cannot both pass on the last free rows.
 */
export function createAllowanceStore({ sql, atomically, randomKey, hmac }: AllowanceDeps) {
  const exists = (): boolean =>
    sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'allowance_day'").length > 0;

  const dayRow = (): DayRow | null => (exists() ? dayRowOf(sql) : null);

  /** The key for today, or a fresh candidate when today has no stored key yet. */
  function keyFor(nowMs: number): { day: number; key: string } {
    const day = dayOf(nowMs);
    const row = dayRow();
    return { day, key: row?.day === day ? row.key : randomKey() };
  }

  /** Applies one hashed grant; "stale" only when another grant made the day's key between the read and here. */
  function apply(
    network: string,
    rows: number,
    nowMs: number,
    candidate: { day: number; key: string },
  ): { outcome: GrantOutcome | "stale"; createdDay: boolean } {
    const nowDay = dayOf(nowMs);
    return atomically(() => {
      const tables = exists();
      const row = tables ? dayRowOf(sql) : null;
      if (row?.day === nowDay && row.key !== candidate.key) return { outcome: "stale", createdDay: false };
      const sameDay = row?.day === nowDay;
      const used = sameDay ? totalRows(sql) : 0;
      const own = sameDay ? networkRows(sql, network) : 0;
      if (used + rows > ROOM.MAX_ROWS_PER_DAY || own + rows > ROOM.MAX_NETWORK_ROWS_PER_DAY) {
        return { outcome: "dayFull", createdDay: false };
      }
      if (!tables) for (const statement of SCHEMA) sql(statement);
      if (!sameDay) {
        if (row !== null) {
          sql("DELETE FROM allowance_network");
          sql("DELETE FROM allowance_day");
        }
        sql("INSERT INTO allowance_day (id, day, key) VALUES (1, ?, ?)", nowDay, candidate.key);
      }
      if (own === 0) sql("INSERT INTO allowance_network (network, rows) VALUES (?, ?)", network, rows);
      else sql("UPDATE allowance_network SET rows = rows + ? WHERE network = ?", rows, network);
      return { outcome: "granted", createdDay: !sameDay };
    });
  }

  /**
   * Grants `rows` to `network` for the UTC day of `nowMs`; false when the network or all networks together would
   * pass their day's limit. A refused grant writes nothing.
   */
  async function grant(
    network: string,
    rows: number,
    nowMs: number,
  ): Promise<{ outcome: GrantOutcome; createdDay: boolean }> {
    if (!Number.isInteger(rows) || rows <= 0) throw new Error("a grant needs a positive whole number of rows");
    const candidate = keyFor(nowMs);
    const hashed = await hmac(candidate.key, network);
    const applied = apply(hashed, rows, nowMs, candidate);
    if (applied.outcome === "stale") return grant(network, rows, nowMs);
    return { outcome: applied.outcome, createdDay: applied.createdDay };
  }

  /** Deletes the key and every network's rows, as the end of the day does. */
  function clear(): void {
    atomically(() => {
      if (!exists()) return;
      sql("DELETE FROM allowance_network");
      sql("DELETE FROM allowance_day");
    });
  }

  return {
    grant: async (network: string, rows: number, nowMs: number): Promise<boolean> =>
      (await grant(network, rows, nowMs)).outcome === "granted",
    grantWithDay: grant,
    dayRow,
    clear,
    dayOf,
    dayEndAlarmMs,
  };
}

export type AllowanceStore = ReturnType<typeof createAllowanceStore>;

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** HMAC-SHA-256 of `network` under `key`, as hex. */
export async function hmacNetwork(key: string, network: string): Promise<string> {
  const encoder = new TextEncoder();
  const raw = Uint8Array.from(key.match(/../g) ?? [], (part) => Number.parseInt(part, 16));
  const cryptoKey = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(network));
  return hexOf(new Uint8Array(signature));
}

/** How long after a failed end-of-day deletion the allowance tries again. */
export const allowanceRetryMs = RETRY_MS;
