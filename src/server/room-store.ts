import type { RoomState } from "../multiplayer/room";
import { isRoomStateShape } from "../multiplayer/room-shape";
import type { Sql } from "./day-table";

export interface RoomStoreDeps {
  /** Runs a change of the database as one: when it fails halfway, nothing of it stays. */
  atomically: <T>(change: () => T) => T;
  sql: Sql;
}

const SCHEMA = "CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)";

function parseRoom(content: string): RoomState | null {
  try {
    const parsed: unknown = JSON.parse(content);
    return isRoomStateShape(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** The room's state as plain JSON in one row of the object's database, read once and written after each change. */
export function createRoomStore({ sql, atomically }: RoomStoreDeps) {
  const exists = (): boolean => sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'room'").length > 0;

  function content(): string | null {
    if (!exists()) return null;
    const row = sql("SELECT content FROM room WHERE id = 1")[0];
    return row === undefined ? null : String(row["content"]);
  }

  /** The state of the room, or null when the database holds none. A row that cannot be read is deleted. */
  function read(): RoomState | null {
    const text = content();
    if (text === null) return null;
    const state = parseRoom(text);
    if (state === null) {
      sql("DELETE FROM room WHERE id = 1");
      return null;
    }
    return state;
  }

  /** Creates the room in the database unless one lives there already; false leaves the stored room as it was. */
  function create(state: RoomState): boolean {
    return atomically(() => {
      if (read() !== null) return false;
      sql(SCHEMA);
      sql("INSERT INTO room (id, content) VALUES (1, ?)", JSON.stringify(state));
      return true;
    });
  }

  /**
   * Writes `next` in place of `previous`, after a change and before anything is sent; false, with no write, when the
   * room stayed as it was. Throws when another writer has changed the stored row since `previous` was read.
   */
  function write(previous: RoomState | null, next: RoomState): boolean {
    if (previous === null) throw new Error("there is no room to write");
    const stored = content();
    if (stored === null) throw new Error("there is no room to write");
    const before = JSON.stringify(previous);
    if (stored !== before) throw new Error("the stored room changed since it was read");
    const after = JSON.stringify(next);
    if (before === after) return false;
    sql("UPDATE room SET content = ? WHERE id = 1", after);
    return true;
  }

  return { read, create, write };
}
