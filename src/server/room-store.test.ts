import { describe, expect, it } from "vitest";

import { createRoom, type RoomState } from "../multiplayer/room";
import { memoryRoom } from "./test-support/memory-room";

const T0 = 1_000_000;
const HILL = "own-15";

const aRoom = (code = "ACDEF", atMs = T0): RoomState => createRoom(code, HILL, atMs);

describe("the stored state of a room", () => {
  it("reads nothing and creates no table from an empty database", () => {
    const { store, database, statements } = memoryRoom();
    expect(store.read()).toBeNull();
    expect(statements.every((query) => query.startsWith("SELECT"))).toBe(true);
    expect(database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
  });

  it("keeps the room as one row that reads back plain JSON", () => {
    const { store, database } = memoryRoom();
    const room = aRoom();
    expect(store.create(room)).toBe(true);
    expect(store.read()).toEqual(room);
    expect(store.read()).not.toBe(room);
    const rows = database.prepare("SELECT id, content FROM room").all();
    expect(rows).toHaveLength(1);
    expect(JSON.parse(String(rows[0]?.["content"] ?? ""))).toEqual(room);
  });

  it("refuses to create a room over a living one, leaving it as it was", () => {
    const { store, database, statements } = memoryRoom();
    const first = aRoom("ACDEF");
    expect(store.create(first)).toBe(true);
    statements.length = 0;
    expect(store.create(aRoom("ACDEF", T0 + 5000))).toBe(false);
    expect(store.read()).toEqual(first);
    expect(statements.filter((query) => !query.startsWith("SELECT"))).toEqual([]);
    expect(database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 1 });
  });

  it("writes a changed room and leaves the row alone when nothing changed", () => {
    const { store, database, statements } = memoryRoom();
    const room = aRoom();
    store.create(room);
    statements.length = 0;
    const next = { ...room, lastActivityMs: T0 + 500 };
    expect(store.write(room, next)).toBe(true);
    expect(store.read()).toEqual(next);
    const writes = () => statements.filter((query) => query.startsWith("UPDATE"));
    expect(writes()).toHaveLength(1);
    statements.length = 0;
    expect(store.write(next, { ...next })).toBe(false);
    expect(writes()).toEqual([]);
    expect(database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 1 });
  });

  it("rolls back a failed create, so an empty database stays empty", () => {
    const { store, database } = memoryRoom();
    database.exec("CREATE TABLE room (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)");
    database.exec("CREATE TRIGGER stop BEFORE INSERT ON room BEGIN SELECT RAISE(ABORT, 'stop'); END");
    expect(() => store.create(aRoom())).toThrow("stop");
    expect(database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 0 });
  });

  it("refuses a row that is not a room state", () => {
    const { store, database } = memoryRoom();
    store.create(aRoom());
    database.prepare("UPDATE room SET content = ? WHERE id = 1").run('{"schemaVersion":1}');
    expect(() => store.read()).toThrow("the stored room is not a room state");
  });

  it("refuses to write a room the database never held", () => {
    const { store } = memoryRoom();
    expect(() => store.write(null, aRoom())).toThrow("there is no room to write");
  });
});
