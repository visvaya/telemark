import { describe, expect, it } from "vitest";

import { createRoom, type RoomState } from "../multiplayer/room";
import { ROOM } from "../multiplayer/room-rules";
import { memoryRoom } from "./test-support/memory-room";

const T0 = 1_000_000;
const HILL = "own-15";

const roomOptions = { id: "a".repeat(32), networkKey: "b".repeat(64), places: ROOM.DEFAULT_PLACES };
const aRoom = (code = "ACDEFG", atMs = T0): RoomState => createRoom(code, HILL, atMs, roomOptions);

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
    const first = aRoom("ACDEFG");
    expect(store.create(first)).toBe(true);
    statements.length = 0;
    expect(store.create(aRoom("ACDEFG", T0 + 5000))).toBe(false);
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

  it.each([
    ["cannot be read", "not JSON"],
    ["is not a room state", '{"schemaVersion":2}'],
  ])("deletes a row that %s and frees the code", (_what, content) => {
    const { store, database } = memoryRoom();
    store.create(aRoom());
    database.prepare("UPDATE room SET content = ? WHERE id = 1").run(content);
    expect(store.read()).toBeNull();
    expect(database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 0 });
    expect(store.create(aRoom())).toBe(true);
    expect(store.read()).toEqual(aRoom());
  });

  it("deletes a row of another schema version", () => {
    const { store, database } = memoryRoom();
    store.create(aRoom());
    const old = { ...aRoom(), schemaVersion: ROOM.SCHEMA_VERSION - 1 };
    database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(old));
    expect(store.read()).toBeNull();
    expect(database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 0 });
  });

  it("fails to write when the stored room differs from the previous one", () => {
    const { store, database } = memoryRoom();
    const room = aRoom();
    store.create(room);
    const other = { ...room, nextPlayerNumber: 9 };
    database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(other));
    expect(() => store.write(room, { ...room, lastActivityMs: T0 + 500 })).toThrow("the stored room changed");
    expect(store.read()).toEqual(other);
  });

  it("refuses to write a room the database never held", () => {
    const { store } = memoryRoom();
    expect(() => store.write(null, aRoom())).toThrow("there is no room to write");
  });
});
