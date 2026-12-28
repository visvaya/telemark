import type { DatabaseSync } from "node:sqlite";

import { dayStartMs } from "../../challenge/challenge-day";
import { createDayStore, type DayStore } from "../day-store";
import { memoryDatabase } from "./memory-database";

export const TEST_DAY = "2027-01-15";
export const TEST_SEED = 4242;

/** A day of the challenge over a real SQLite database in memory, the engine the host runs too. */
export function memoryDay(day = TEST_DAY): {
  store: DayStore;
  startMs: number;
  database: DatabaseSync;
  /** The SQL the store has run so far. */
  statements: string[];
} {
  const startMs = dayStartMs(day);
  if (startMs === null) throw new Error(`${day} is no day`);
  const { database, statements, sql, atomically } = memoryDatabase();
  const store = createDayStore({
    sql,
    atomically,
    startMs,
    randomSeed: () => TEST_SEED,
  });
  return { store, startMs, database, statements };
}
