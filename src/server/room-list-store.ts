import {
  LIST_SCHEMA_VERSION,
  listedDiff,
  type ListData,
  type ListMeter,
  type ListedRoom,
} from "../multiplayer/room-list";
import type { Sql } from "./day-table";

export interface RoomListStoreDeps {
  atomically: <T>(change: () => T) => T;
  sql: Sql;
}

const META_SCHEMA =
  "CREATE TABLE IF NOT EXISTS list_meta (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)";
const ROW_SCHEMA = "CREATE TABLE IF NOT EXISTS listed_room (id TEXT PRIMARY KEY, content TEXT NOT NULL) WITHOUT ROWID";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function isMeter(v: unknown): v is ListMeter {
  return isObject(v) && isNumber(v["granted"]) && isNumber(v["spent"]) && isNumber(v["day"]);
}

function isClaim(v: unknown): boolean {
  return (
    isObject(v) &&
    isText(v["code"]) &&
    isText(v["roomId"]) &&
    isText(v["owner"]) &&
    (v["retiredUntilMs"] === null || isNumber(v["retiredUntilMs"]))
  );
}

function isListed(v: unknown): v is ListedRoom {
  return (
    isObject(v) &&
    isText(v["id"]) &&
    (v["access"] === "closed" || v["access"] === "open") &&
    (v["name"] === null || isText(v["name"])) &&
    (v["hostName"] === null || isText(v["hostName"])) &&
    isText(v["hillId"]) &&
    isNumber(v["players"]) &&
    isNumber(v["connected"]) &&
    isNumber(v["places"]) &&
    (v["state"] === "waiting" || v["state"] === "playing") &&
    isNumber(v["createdAtMs"]) &&
    isNumber(v["updatedAtMs"]) &&
    isNumber(v["revision"])
  );
}

function parseList(text: string): ListData | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!isObject(parsed)) return null;
    const codes = parsed["codes"];
    const listed = parsed["listed"];
    if (
      parsed["schemaVersion"] !== LIST_SCHEMA_VERSION ||
      !isMeter(parsed["meter"]) ||
      !Array.isArray(codes) ||
      !codes.every(isClaim) ||
      !Array.isArray(listed) ||
      !listed.every(isListed)
    ) {
      return null;
    }
    return {
      schemaVersion: LIST_SCHEMA_VERSION,
      meter: parsed["meter"],
      codes: codes as ListData["codes"],
      listed,
    };
  } catch {
    return null;
  }
}

/** The list's data in one meta row and its listed rooms one row each; the meta row also carries the ready list. */
export function createRoomListStore({ sql, atomically }: RoomListStoreDeps) {
  const metaExists = (): boolean =>
    sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'list_meta'").length > 0;

  function read(): ListData | null {
    if (!metaExists()) return null;
    const row = sql("SELECT content FROM list_meta WHERE id = 1")[0];
    if (row === undefined) return null;
    return parseList(String(row["content"]));
  }

  /** Writes `next` over `previous`: tables on the first write, the meta row, and the listed rows that changed. */
  function write(previous: ListData | null, next: ListData): void {
    atomically(() => {
      if (previous === null) {
        sql(META_SCHEMA);
        sql(ROW_SCHEMA);
        sql("INSERT INTO list_meta (id, content) VALUES (1, ?)", JSON.stringify(next));
      } else {
        sql("UPDATE list_meta SET content = ? WHERE id = 1", JSON.stringify(next));
      }
      const diff = listedDiff(previous?.listed ?? [], next.listed);
      for (const row of diff.upserts) {
        sql(
          "INSERT INTO listed_room (id, content) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content",
          row.id,
          JSON.stringify(row),
        );
      }
      for (const id of diff.deletes) sql("DELETE FROM listed_room WHERE id = ?", id);
    });
  }

  return { read, write };
}
