import { LIST_SCHEMA_VERSION, type ListData, type ListedRoom } from "../multiplayer/room-list";
import type { Sql } from "./day-table";

export interface RoomListStoreDeps {
  atomically: <T>(change: () => T) => T;
  sql: Sql;
}

const META_SCHEMA =
  "CREATE TABLE IF NOT EXISTS list_meta (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function isClaim(v: unknown): boolean {
  return (
    isObject(v) &&
    isText(v["code"]) &&
    isText(v["roomId"]) &&
    (v["owner"] === null || isText(v["owner"])) &&
    (v["retiredUntilMs"] === null || isNumber(v["retiredUntilMs"]))
  );
}

/** A row as stored: one written before rooms had several hills carries no number of them. */
type StoredRow = Omit<ListedRoom, "hillCount"> & { hillCount?: number };

function isListed(v: unknown): v is StoredRow {
  return (
    isObject(v) &&
    isText(v["id"]) &&
    (v["access"] === "closed" || v["access"] === "open") &&
    (v["name"] === null || isText(v["name"])) &&
    (v["hostName"] === null || isText(v["hostName"])) &&
    isText(v["hillId"]) &&
    (v["hillCount"] === undefined || isNumber(v["hillCount"])) &&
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
      !Array.isArray(codes) ||
      !codes.every(isClaim) ||
      !Array.isArray(listed) ||
      !listed.every(isListed)
    ) {
      return null;
    }
    return {
      schemaVersion: LIST_SCHEMA_VERSION,
      codes: codes as ListData["codes"],
      listed: listed.map((row) => ({ ...row, hillCount: row.hillCount ?? 1 })),
    };
  } catch {
    return null;
  }
}

/** The list's data in one meta row; a row that cannot be read is replaced by the next write. */
export function createRoomListStore({ sql, atomically }: RoomListStoreDeps) {
  const metaExists = (): boolean =>
    sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'list_meta'").length > 0;

  function read(): ListData | null {
    if (!metaExists()) return null;
    const row = sql("SELECT content FROM list_meta WHERE id = 1")[0];
    if (row === undefined) return null;
    return parseList(String(row["content"]));
  }

  /** Writes `next` as the one meta row, creating the table on the first write. */
  function write(next: ListData): void {
    atomically(() => {
      sql(META_SCHEMA);
      sql(
        "INSERT INTO list_meta (id, content) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET content = excluded.content",
        JSON.stringify(next),
      );
    });
  }

  return { read, write };
}
