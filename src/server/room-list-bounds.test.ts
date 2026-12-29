import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { RoomList } from "./room-list-object";
import { installCloudflareGlobals, withUpgradeResponse } from "./test-support/cloudflare-workers";
import { codeOfIndex, isRecord, listMetaOf, listedRowAt } from "./test-support/list-test-fixtures";
import { KEY1, T0, apiWorld, hello, testAllowance } from "./test-support/room-world";
import worker, { MultiplayerRoom } from "./worker";

const ORIGIN = "https://game.example";

const roomOf = (world: ReturnType<typeof apiWorld>, id: string) => {
  const found = world.rooms.get(id);
  if (found === undefined) throw new Error("no room");
  return found;
};

const settle = async (ctx: { background: Promise<unknown>[] }): Promise<void> => {
  if (ctx.background.length === 0) return;
  await Promise.all(ctx.background.splice(0));
  return settle(ctx);
};

async function makeRoom(world: ReturnType<typeof apiWorld>, body: Record<string, unknown>) {
  vi.setSystemTime(T0);
  const made = await worker.fetch(
    new Request(`${ORIGIN}/api/rooms`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${KEY1}`,
        "CF-Connecting-IP": "203.0.113.7",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
    world.env,
  );
  if (made.status !== 200) throw new Error(`make ${made.status}`);
  const parsed: unknown = await made.json();
  const code = field(parsed, "code");
  const id = field(parsed, "id");
  if (typeof code !== "string" || typeof id !== "string") throw new TypeError("no made room");
  return { code, id };
}

async function joinAt(world: ReturnType<typeof apiWorld>, id: string, code: string, atMs: number) {
  vi.setSystemTime(atMs);
  const room = world.rooms.get(id);
  if (room === undefined) throw new Error("no room");
  const response = await withUpgradeResponse(() =>
    worker.fetch(
      new Request(`${ORIGIN}/api/rooms/${code}`, {
        headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": "203.0.113.7" },
      }),
      world.env,
    ),
  );
  if (response.status !== 101) throw new Error(`join ${response.status}`);
  const ws = room.ctx.lastSocket();
  await hello(room.room, ws, KEY1, "Ala", atMs);
  return { ws, room };
}

async function getList(world: ReturnType<typeof apiWorld>, atMs: number) {
  vi.setSystemTime(atMs);
  const response = await worker.fetch(
    new Request(`${ORIGIN}/api/rooms`, { headers: { "CF-Connecting-IP": "198.51.100.1" } }),
    world.env,
  );
  const parsed: unknown = await response.json();
  if (typeof parsed !== "object" || parsed === null || !("rooms" in parsed)) throw new TypeError("no list");
  const rooms = parsed.rooms;
  if (!Array.isArray(rooms)) throw new TypeError("no list");
  const list: unknown[] = rooms;
  return list;
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("list lifecycle and bounds", () => {
  it("renews a listed row after restarts at 20, 40 and 59 minutes, and it is still listed at 61", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const { ws } = await joinAt(world, made.id, made.code, T0 + 10);
    let ctx = roomOf(world, made.id).ctx;
    const turn = async (index: number): Promise<void> => {
      if (index >= 3) return;
      const minute = [20, 40, 59][index] ?? 59;
      vi.setSystemTime(T0 + minute * 60_000);
      ctx = ctx.restart(true);
      const room = new MultiplayerRoom(ctx, world.allowance.env);
      await room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: minute !== 40 }));
      await settle(ctx);
      return turn(index + 1);
    };
    await turn(0);
    const listed = listMetaOf(world.list.ctx)["listed"];
    if (!Array.isArray(listed)) throw new TypeError("no listed rows");
    const row = listed.filter(isRecord).find((one) => one["id"] === made.id);
    expect(row).toBeDefined();
    expect(field(row, "updatedAtMs")).toBe(T0 + 40 * 60_000);
    const at61 = await getList(world, T0 + 61 * 60_000);
    expect(at61.filter(isRecord).map((one) => one["id"])).toContain(made.id);
  });

  it("replaces an unreadable list meta row on the next claim", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    const first = await list.settle(
      { kind: "live", roomId: "1".repeat(32), codes: ["ACDEFG"], owner: "a", listed: null },
      T0,
    );
    expect(first).toEqual({ ok: true, code: "ACDEFG" });
    allowance.list.ctx.database.prepare("UPDATE list_meta SET content = ? WHERE id = 1").run("{not json");
    const fresh = new RoomList(allowance.list.ctx);
    const result = await fresh.settle(
      { kind: "live", roomId: "2".repeat(32), codes: ["GHJKMN"], owner: "b", listed: null },
      T0 + 10,
    );
    expect(result).toEqual({ ok: true, code: "GHJKMN" });
    const meta = listMetaOf(allowance.list.ctx);
    expect(meta["codes"]).toHaveLength(1);
    expect(meta["codes"]).toMatchObject([{ code: "GHJKMN" }]);
  });

  it("counts an unjoined row only for its first two minutes", async () => {
    const allowance = testAllowance();
    const ctx = allowance.list.ctx;
    ctx.database.exec("CREATE TABLE list_meta (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)");
    const listed = Array.from({ length: ROOM.LIST_MAX_ROOMS }, (_value, i) => ({
      ...listedRowAt(i.toString(16).padStart(32, "0"), T0),
      name: `R${i}`,
      players: 0,
      connected: 0,
    }));
    ctx.database
      .prepare("INSERT INTO list_meta (id, content) VALUES (1, ?)")
      .run(JSON.stringify({ schemaVersion: ROOM.LIST_SCHEMA_VERSION, codes: [], listed }));
    const list = new RoomList(ctx);
    const early = await list.settle(
      {
        kind: "live",
        roomId: "f".repeat(32),
        codes: ["ACDEFG"],
        owner: "new",
        listed: listedRowAt("f".repeat(32), T0 + ROOM.LIST_EMPTY_ROOM_MS),
      },
      T0 + ROOM.LIST_EMPTY_ROOM_MS,
    );
    expect(early).toEqual({ ok: false, reason: "listFull" });
    const late = await list.settle(
      {
        kind: "live",
        roomId: "f".repeat(32),
        codes: ["ACDEFG"],
        owner: "new",
        listed: listedRowAt("f".repeat(32), T0 + ROOM.LIST_EMPTY_ROOM_MS + 1),
      },
      T0 + ROOM.LIST_EMPTY_ROOM_MS + 1,
    );
    expect(late).toEqual({ ok: true, code: "ACDEFG" });
    const meta = listMetaOf(ctx);
    expect(meta["listed"]).toHaveLength(1);
  });

  it("refuses a new row over 500 in settle, while updating a row already in the list", async () => {
    const allowance = testAllowance();
    const ctx = allowance.list.ctx;
    ctx.database.exec("CREATE TABLE list_meta (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)");
    const listed = Array.from({ length: ROOM.LIST_MAX_ROOMS }, (_value, i) =>
      listedRowAt(i.toString(16).padStart(32, "0"), T0),
    );
    ctx.database
      .prepare("INSERT INTO list_meta (id, content) VALUES (1, ?)")
      .run(JSON.stringify({ schemaVersion: ROOM.LIST_SCHEMA_VERSION, codes: [], listed }));
    const list = new RoomList(ctx);
    const row = listedRowAt("f".repeat(32), T0);
    const hidden = await list.settle(
      { kind: "live", roomId: "f".repeat(32), codes: ["ACDEFG"], owner: "a", listed: null },
      T0,
    );
    expect(hidden).toEqual({ ok: true, code: "ACDEFG" });
    expect(
      await list.settle({ kind: "live", roomId: "f".repeat(32), codes: ["ACDEFG"], owner: "a", listed: row }, T0),
    ).toEqual({ ok: false, reason: "listFull" });
    const first = listed[0];
    if (first === undefined) throw new TypeError("no first row");
    const updated = { ...first, revision: 2, updatedAtMs: T0 + 10 };
    expect(
      await list.settle({ kind: "live", roomId: first.id, codes: ["GHJKMN"], owner: "b", listed: updated }, T0 + 10),
    ).toEqual({ ok: true, code: "GHJKMN" });
    expect((await list.rooms(T0 + 20)).length).toBe(ROOM.LIST_RETURN_LIMIT);
  });

  it("keeps a newer reported revision when an older one arrives", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    const id = "1".repeat(32);
    const rowNewer = { ...listedRowAt(id, T0 + 10), revision: 2, name: "New" };
    const first = await list.settle(
      { kind: "live", roomId: id, codes: ["ACDEFG"], owner: "a", listed: rowNewer },
      T0 + 10,
    );
    expect(first).toEqual({ ok: true, code: "ACDEFG" });
    const older = { ...listedRowAt(id, T0 + 20), revision: 1, name: "Old" };
    await list.settle({ kind: "live", roomId: id, codes: ["ACDEFG"], owner: "a", listed: older }, T0 + 20);
    const meta = listMetaOf(allowance.list.ctx);
    const listed = meta["listed"];
    if (!Array.isArray(listed)) throw new TypeError("no listed rows");
    expect(listed[0]).toMatchObject({ revision: 2, name: "New", updatedAtMs: T0 + 10 });
  });

  it("refuses a second active room of the same key", async () => {
    const list = testAllowance().list.object;
    const first = await list.settle(
      { kind: "live", roomId: "1".repeat(32), codes: ["ACDEFG"], owner: "a", listed: null },
      T0,
    );
    expect(first).toEqual({ ok: true, code: "ACDEFG" });
    const second = await list.settle(
      { kind: "live", roomId: "2".repeat(32), codes: ["GHJKMN"], owner: "a", listed: null },
      T0,
    );
    expect(second).toEqual({ ok: false, reason: "ownerBusy" });
  });

  it("bounds retired claims to ten per room and 5,000 overall, far under 2 MB", async () => {
    const allowance = testAllowance();
    const ctx = allowance.list.ctx;
    ctx.database.exec("CREATE TABLE list_meta (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)");
    const codes = [
      { code: "ACDEFG", roomId: "1".repeat(32), owner: "a".repeat(64), retiredUntilMs: null },
      ...Array.from({ length: 15 }, (_value, i) => ({
        code: codeOfIndex(i + 1),
        roomId: "1".repeat(32),
        owner: "a".repeat(64),
        retiredUntilMs: T0 + i + 1,
      })),
      ...Array.from({ length: 6000 }, (_value, i) => ({
        code: codeOfIndex(i + 20),
        roomId: (i + 2).toString(16).padStart(32, "0"),
        owner: "b".repeat(64),
        retiredUntilMs: T0 + i + 100,
      })),
    ];
    const listed = Array.from({ length: ROOM.LIST_MAX_ROOMS }, (_value, i) =>
      listedRowAt((i + 7000).toString(16).padStart(32, "0"), T0),
    );
    ctx.database
      .prepare("INSERT INTO list_meta (id, content) VALUES (1, ?)")
      .run(JSON.stringify({ schemaVersion: ROOM.LIST_SCHEMA_VERSION, codes, listed }));
    const list = new RoomList(ctx);
    expect(
      await list.settle({ kind: "live", roomId: "e".repeat(32), codes: ["HHHHHH"], owner: "c", listed: null }, T0),
    ).toEqual({ ok: true, code: "HHHHHH" });
    const meta = listMetaOf(ctx);
    const saved = meta["codes"];
    if (!Array.isArray(saved)) throw new TypeError("no claims");
    const retired = saved.filter((claim) => field(claim, "retiredUntilMs") !== null);
    const oneRoom = retired.filter((claim) => field(claim, "roomId") === "1".repeat(32));
    expect(oneRoom.length).toBeLessThanOrEqual(ROOM.MAX_RETIRED_CODES_PER_ROOM);
    expect(retired.length).toBeLessThanOrEqual(ROOM.MAX_RETIRED_CODES);
    expect(retired.length).toBeGreaterThan(ROOM.MAX_RETIRED_CODES - 10);
    const row = ctx.database.prepare("SELECT content FROM list_meta WHERE id = 1").get();
    const text = String(field(row, "content"));
    const bytes = Buffer.byteLength(text);
    expect(bytes).toBeLessThan(1_000_000);
    expect(bytes * 2).toBeLessThan(2 * 1024 * 1024);
  });
  it("writes nothing when a settle repeats what the list already says or refuses", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    const ctx = allowance.list.ctx;
    const want = {
      kind: "live" as const,
      roomId: "1".repeat(32),
      codes: ["ACDEFG"],
      owner: "a",
      listed: listedRowAt("1".repeat(32), T0),
    };
    expect(await list.settle(want, T0)).toEqual({ ok: true, code: "ACDEFG" });
    const rows = ctx.rowsWritten;
    expect(await list.settle(want, T0 + 10)).toEqual({ ok: true, code: "ACDEFG" });
    expect(ctx.rowsWritten).toBe(rows);
    expect(
      await list.settle({ kind: "live", roomId: "2".repeat(32), codes: ["ACDEFG"], owner: "b", listed: null }, T0),
    ).toEqual({ ok: false, reason: "taken" });
    expect(
      await list.settle({ kind: "live", roomId: "3".repeat(32), codes: ["GHJKMN"], owner: "a", listed: null }, T0),
    ).toEqual({ ok: false, reason: "ownerBusy" });
    expect(ctx.rowsWritten).toBe(rows);
    expect(await list.settle({ kind: "gone", roomId: "1".repeat(32) }, T0 + 20)).toEqual({ ok: true, code: null });
    const goneRows = ctx.rowsWritten;
    expect(await list.settle({ kind: "gone", roomId: "1".repeat(32) }, T0 + 30)).toEqual({ ok: true, code: null });
    expect(ctx.rowsWritten).toBe(goneRows);
    expect(ctx.rowsWritten).toBeGreaterThan(rows);
  });
});
