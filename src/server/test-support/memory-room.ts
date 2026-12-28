import type { DatabaseSync } from "node:sqlite";

import { createRoomStore } from "../room-store";
import { memoryDatabase } from "./memory-database";

/** A room over a real SQLite database in memory, the engine the host runs too. */
export function memoryRoom(): {
  store: ReturnType<typeof createRoomStore>;
  database: DatabaseSync;
  /** The SQL the store has run so far. */
  statements: string[];
} {
  const { database, statements, sql, atomically } = memoryDatabase();
  const store = createRoomStore({ sql, atomically });
  return { store, database, statements };
}
