import type { RoomJump, RoomPlayer, RoomState } from "../multiplayer/room";
import { ROOM_PHASES } from "../multiplayer/room-protocol";
import { ROOM } from "../multiplayer/room-rules";
import type { Sql } from "./day-table";

export interface RoomStoreDeps {
  /** Runs a change of the database as one: when it fails halfway, nothing of it stays. */
  atomically: <T>(change: () => T) => T;
  sql: Sql;
}

const SCHEMA = "CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isNullableNumber = (v: unknown): v is number | null => v === null || isNumber(v);

const isJump = (v: unknown): v is RoomJump =>
  isObject(v) &&
  isText(v["inputs"]) &&
  isNumber(v["distanceM"]) &&
  isNumber(v["points"]) &&
  typeof v["fell"] === "boolean";

const isPhase = (v: unknown): v is "gate" | "flying" => v === "gate" || v === "flying";

const isPlayer = (v: unknown): v is RoomPlayer =>
  isObject(v) &&
  isText(v["id"]) &&
  isText(v["shortId"]) &&
  isText(v["name"]) &&
  typeof v["connected"] === "boolean" &&
  isNullableNumber(v["disconnectedAtMs"]) &&
  isNullableNumber(v["holdUntilMs"]) &&
  typeof v["ready"] === "boolean" &&
  isNumber(v["joinedAtMs"]) &&
  isNumber(v["joinsFromRound"]) &&
  (v["phase"] === null || isPhase(v["phase"])) &&
  Array.isArray(v["jumps"]) &&
  v["jumps"].every((jump) => jump === null || isJump(jump));

const isRoomState = (v: unknown): v is RoomState =>
  isObject(v) &&
  v["schemaVersion"] === ROOM.SCHEMA_VERSION &&
  isText(v["code"]) &&
  ROOM_PHASES.some((phase) => phase === v["phase"]) &&
  typeof v["ended"] === "boolean" &&
  isText(v["hillId"]) &&
  (v["hostId"] === null || isText(v["hostId"])) &&
  isNumber(v["round"]) &&
  isNullableNumber(v["roundStartedAtMs"]) &&
  isNullableNumber(v["roundSeed"]) &&
  isNumber(v["lastActivityMs"]) &&
  isNumber(v["nextPlayerNumber"]) &&
  Array.isArray(v["players"]) &&
  v["players"].every(isPlayer);

/** The room's state as plain JSON in one row of the object's database, read once and written after each change. */
export function createRoomStore({ sql, atomically }: RoomStoreDeps) {
  const exists = (): boolean => sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'room'").length > 0;

  /** The state of the room, or null when the database holds none. Reads touch no row and create no table. */
  function read(): RoomState | null {
    if (!exists()) return null;
    const row = sql("SELECT content FROM room WHERE id = 1")[0];
    if (row === undefined) return null;
    const parsed: unknown = JSON.parse(String(row["content"]));
    if (!isRoomState(parsed)) throw new Error("the stored room is not a room state");
    return parsed;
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
   * room stayed as it was.
   */
  function write(previous: RoomState | null, next: RoomState): boolean {
    if (previous !== null && JSON.stringify(previous) === JSON.stringify(next)) return false;
    if (!exists()) throw new Error("there is no room to write");
    sql("UPDATE room SET content = ? WHERE id = 1", JSON.stringify(next));
    return true;
  }

  return { read, create, write };
}

export type RoomStore = ReturnType<typeof createRoomStore>;
