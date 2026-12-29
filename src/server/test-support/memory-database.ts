import { DatabaseSync } from "node:sqlite";

import type { Sql } from "../day-table";

/** A SQLite database in memory, the engine the host runs too, with the SQL it has run recorded. */
export function memoryDatabase() {
  const database = new DatabaseSync(":memory:");
  const statements: string[] = [];
  const sql: Sql = (query, ...params) => {
    statements.push(query);
    return database.prepare(query).all(...params);
  };
  const atomically = <T>(change: () => T): T => {
    database.exec("BEGIN");
    try {
      const result = change();
      database.exec("COMMIT");
      return result;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  };
  return { database, statements, sql, atomically };
}
