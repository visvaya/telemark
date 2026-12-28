import { ROOM, utcDayOf } from "../multiplayer/room-rules";
import type { Sql } from "./day-table";
import { allowanceNetworkOf } from "./http";

export const ROOM_ALLOWANCE_NAME = "all-rooms";
const ALARM_DELAY_MS = 1_000;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS allowance_day (id INTEGER PRIMARY KEY CHECK (id = 1), day INTEGER NOT NULL, key TEXT NOT NULL, total INTEGER NOT NULL, networks INTEGER NOT NULL, retries INTEGER NOT NULL DEFAULT 0)",
  "CREATE TABLE IF NOT EXISTS allowance_network (network TEXT PRIMARY KEY, rows INTEGER NOT NULL) WITHOUT ROWID",
];

type GrantOutcome = "granted" | "dayFull";

export type AllowanceDeps = {
  sql: Sql;
  /** Runs a change of the database as one: when it fails halfway, nothing of it stays. */
  atomically: <T>(change: () => T) => T;
  randomKey: () => string;
  hmac: (key: string, network: string) => Promise<string>;
};

type DayRow = { day: number; key: string; total: number; networks: number; retries: number };
type Candidate = { day: number; key: string; fromNull: boolean; fromDay: number | null; fromKey: string | null };
type ApplyResult = { outcome: GrantOutcome | "stale"; createdDay: boolean };
type GrantResult = { outcome: GrantOutcome; createdDay: boolean };

const dayEndAlarmMs = (day: number): number => (day + 1) * 86_400_000 + ALARM_DELAY_MS;

function dayRowOf(sql: Sql): DayRow | null {
  try {
    const row = sql("SELECT day, key, total, networks, retries FROM allowance_day WHERE id = 1")[0];
    if (row === undefined) return null;
    const n = (key: string): number => Number(row[key]);
    return {
      day: n("day"),
      key: String(row["key"]),
      total: n("total"),
      networks: n("networks"),
      retries: n("retries"),
    };
  } catch (error) {
    if (error instanceof Error && /no such table/i.test(error.message)) return null;
    throw error;
  }
}

const networkRows = (sql: Sql, network: string): number => {
  const row = sql("SELECT rows FROM allowance_network WHERE network = ?", network)[0];
  return row === undefined ? 0 : Number(row["rows"]);
};

const dayFull = { outcome: "dayFull", createdDay: false } as const;

/** Rows the first grant writes: two tables at two rows each, the day, the network and the alarm. */
const FIRST_GRANT_WRITES = 7;

/**
 * The rules of the one allowance object: a UTC day's key and total, the keyed hashes of networks and the rows
 * granted to them. The total includes the rows the allowance itself writes for each grant, and is checked from
 * its own row first, so a refusal by the total reads no network row.
 */
export function createAllowanceStore({ sql, atomically, randomKey, hmac }: AllowanceDeps) {
  function apply(network: string, rows: number, candidate: Candidate): ApplyResult {
    return atomically(() => {
      const row = dayRowOf(sql);
      const stale =
        row === null
          ? !candidate.fromNull
          : candidate.fromNull || row.day !== candidate.fromDay || row.key !== candidate.fromKey;
      if (stale) return { outcome: "stale", createdDay: false };
      const newDay = row === null || row.day < candidate.day;
      const ownWrites = row === null ? FIRST_GRANT_WRITES : newDay ? row.networks + 3 : 2;
      const used = row === null || newDay ? 0 : row.total;
      if (used + rows + ownWrites > ROOM.MAX_ROWS_PER_DAY || rows > ROOM.MAX_NETWORK_ROWS_PER_DAY) return dayFull;
      const previous = row !== null && !newDay ? networkRows(sql, network) : 0;
      if (previous + rows > ROOM.MAX_NETWORK_ROWS_PER_DAY) return dayFull;
      if (row === null) {
        for (const statement of SCHEMA) sql(statement);
        sql(
          "INSERT INTO allowance_day (id, day, key, total, networks, retries) VALUES (1, ?, ?, ?, 1, 0)",
          candidate.day,
          candidate.key,
          rows + ownWrites,
        );
        sql("INSERT INTO allowance_network (network, rows) VALUES (?, ?)", network, rows);
      } else if (!newDay) {
        if (previous === 0) sql("INSERT INTO allowance_network (network, rows) VALUES (?, ?)", network, rows);
        else sql("UPDATE allowance_network SET rows = rows + ? WHERE network = ?", rows, network);
        sql(
          "UPDATE allowance_day SET total = total + ?, networks = networks + ?, retries = 0 WHERE id = 1",
          rows + ownWrites,
          previous === 0 ? 1 : 0,
        );
      } else {
        sql("DELETE FROM allowance_network");
        sql(
          "UPDATE allowance_day SET day = ?, key = ?, total = ?, networks = 1, retries = 0 WHERE id = 1",
          candidate.day,
          candidate.key,
          rows + ownWrites,
        );
        sql("INSERT INTO allowance_network (network, rows) VALUES (?, ?)", network, rows);
      }
      return { outcome: "granted", createdDay: newDay };
    });
  }

  /**
   * Grants `rows` to `network` for the UTC day of `nowMs`; false when the network or all networks together would
   * pass their day's limit. An earlier day counts in the stored day and never wipes a newer one.
   */
  async function grant(rawNetwork: string, rows: number, nowMs: number): Promise<GrantResult> {
    if (!Number.isInteger(rows) || rows <= 0) throw new Error("a grant needs a positive whole number of rows");
    const network = allowanceNetworkOf(rawNetwork);
    const nowDay = utcDayOf(nowMs);
    const first = dayRowOf(sql);
    const candidate: Candidate =
      first !== null && first.day >= nowDay
        ? { day: first.day, key: first.key, fromNull: false, fromDay: first.day, fromKey: first.key }
        : {
            day: nowDay,
            key: randomKey(),
            fromNull: first === null,
            fromDay: first?.day ?? null,
            fromKey: first?.key ?? null,
          };
    const sameDay = first !== null && first.day === candidate.day;
    const ownWrites = first === null ? FIRST_GRANT_WRITES : sameDay ? 2 : first.networks + 3;
    const used = sameDay ? first.total : 0;
    if (used + rows + ownWrites > ROOM.MAX_ROWS_PER_DAY) return dayFull;
    const hashed = await hmac(candidate.key, network);
    const applied = apply(hashed, rows, candidate);
    if (applied.outcome === "stale") return grant(rawNetwork, rows, nowMs);
    return { outcome: applied.outcome, createdDay: applied.createdDay };
  }

  /**
   * Gives unspent rows of a day's grant back to the day's total without changing any network's count. The return
   * itself writes one row, counted in the total; an earlier day or a missing day row changes nothing.
   */
  function returnRows(rows: number, day: number, nowMs: number): boolean {
    if (!Number.isInteger(rows) || rows <= 0) return false;
    return atomically(() => {
      const row = dayRowOf(sql);
      if (row === null || row.day !== day || day !== utcDayOf(nowMs)) return false;
      const next = row.total - rows + 1;
      if (next < 0) return false;
      sql("UPDATE allowance_day SET total = ? WHERE id = 1", next);
      return true;
    });
  }

  function clear(): void {
    atomically(() => {
      sql("DELETE FROM allowance_network");
      sql("DELETE FROM allowance_day");
    });
  }

  function noteRetry(): number {
    return atomically(() => {
      sql("UPDATE allowance_day SET retries = retries + 1 WHERE id = 1");
      return dayRowOf(sql)?.retries ?? 1;
    });
  }

  return {
    grant,
    returnRows,
    dayRow: (): DayRow | null => dayRowOf(sql),
    clear,
    noteRetry,
    dayOf: utcDayOf,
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
