import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import {
  createFakeDurableObjectState,
  installCloudflareGlobals,
  withUpgradeResponse,
} from "./test-support/cloudflare-workers";
import { isRecord, listMetaOf } from "./test-support/list-test-fixtures";
import {
  KEY1,
  T0,
  apiWorld,
  connect,
  createRequest,
  hello,
  makeRoomByApi,
  settleBackground,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import worker, { MultiplayerRoom } from "./worker";

const ORIGIN = "https://game.example";

const activeClaims = (ctx: {
  database: { prepare: (query: string) => { get: () => unknown; all?: () => unknown[] } };
}): Record<string, unknown>[] => {
  const table = ctx.database
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'list_meta'")
    .get();
  if (table === undefined) return [];
  const row = ctx.database.prepare("SELECT content FROM list_meta WHERE id = 1").get();
  const content = field(row, "content");
  if (typeof content !== "string") return [];
  const parsed: unknown = JSON.parse(content);
  const codes = field(parsed, "codes");
  if (!Array.isArray(codes)) return [];
  const items: unknown[] = codes;
  return items.filter((claim): claim is Record<string, unknown> => isRecord(claim) && claim["retiredUntilMs"] === null);
};

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the list follows the room", () => {
  it("F1 leaves no active claim when making a room fails", async () => {
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const realRooms = world.env.ROOMS;
    world.env.ROOMS = {
      getByName: (id: string) => ({
        ...realRooms.getByName(id),
        create: () => Promise.reject(new Error("the room could not be made")),
      }),
    };
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0);
    const response = await worker.fetch(
      new Request(`${ORIGIN}/api/rooms`, {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
      }),
      world.env,
    );
    spy.mockRestore();
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "failed" });
    expect(activeClaims(world.list.ctx)).toEqual([]);
    expect(await world.list.object.rooms(T0 + 100)).toEqual([]);
  });

  it("F2 closes the sockets and stops writing rows when ending fails at the list", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0, { access: "open" });
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const listCtx = allowance.list.ctx;
    const real = listCtx.storage.sql.exec.bind(listCtx.storage.sql);
    const spyList = vi.spyOn(listCtx.storage.sql, "exec").mockImplementation((query, ...params) => {
      if (!/^\s*SELECT\b/i.test(query)) throw new Error("list down");
      return real(query, ...params);
    });
    const spyLog = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0 + 20);
    const before = made.ctx.rowsWritten;
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    expect(ws.readyState).not.toBe(ws.OPEN);
    expect(ws.closeCalls.length).toBeGreaterThan(0);
    await Promise.all(
      Array.from({ length: 100 }, (_value, i) => {
        vi.setSystemTime(T0 + 30 + i);
        return made.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
      }),
    );
    await made.room.webSocketClose(ws, 1000, "bye");
    await settleBackground(made.ctx);
    expect(made.ctx.rowsWritten - before).toBeLessThanOrEqual(8);
    spyList.mockRestore();
    const retryAt = made.ctx.alarmMs ?? T0 + 80_000;
    vi.setSystemTime(retryAt);
    await made.room.alarm();
    expect(made.ctx.deleted).toBe(1);
    expect(await allowance.list.object.rooms(retryAt + 1)).toEqual([]);
    expect(activeClaims(allowance.list.ctx)).toEqual([]);
    spyLog.mockRestore();
  });

  it("N1 removes a row written by a show whose answer was lost", async () => {
    const world = apiWorld();
    const made = await makeRoomByApi(world.allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const spyLog = vi.mocked(console.error).mockImplementation(() => undefined);
    const restore = world.list.loseNextSettle();
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "open" }));
    restore();
    expect(storedRecord(made.ctx)).toMatchObject({ access: "hidden" });
    await settleBackground(made.ctx);
    // One more event would also try again; the room settles at once here anyway.
    vi.setSystemTime(T0 + 30);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    await settleBackground(made.ctx);
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    expect(listMetaOf(world.list.ctx)["listed"]).toEqual([]);
    spyLog.mockRestore();
  });

  it("N2 replaces an older row when the room is listed again as closed", async () => {
    const world = apiWorld();
    const made = await makeRoomByApi(world.allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const spyLog = vi.mocked(console.error).mockImplementation(() => undefined);
    // A show whose answer was lost leaves an older open row behind.
    const restore = world.list.loseNextSettle();
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "open" }));
    restore();
    await settleBackground(made.ctx);
    vi.setSystemTime(T0 + 30);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "closed" }));
    await settleBackground(made.ctx);
    expect(storedRecord(made.ctx)).toMatchObject({ access: "closed" });
    const rooms = await world.list.object.rooms(T0 + 40);
    expect(rooms).toHaveLength(1);
    expect(rooms[0]?.access).toBe("closed");
    spyLog.mockRestore();
  });

  it("N3 does not put the row back after a hide while the room ends", async () => {
    const world = apiWorld();
    const made = await makeRoomByApi(world.allowance, T0, { access: "open" });
    const first = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, first, KEY1, "Ala", T0 + 10);
    const spyLog = vi.mocked(console.error).mockImplementation(() => undefined);
    const original = world.list.remote.settle;
    const entered = Promise.withResolvers<void>();
    const gate = Promise.withResolvers<void>();
    let firstCall = true;
    world.list.remote.settle = async (want, nowMs) => {
      if (firstCall) {
        firstCall = false;
        entered.resolve();
        await gate.promise;
      }
      return original(want, nowMs);
    };
    const restore = () => {
      world.list.remote.settle = original;
    };
    vi.setSystemTime(T0 + 20);
    const hiding = made.room.webSocketMessage(first, JSON.stringify({ type: "access", access: "hidden" }));
    await entered.promise;
    vi.setSystemTime(T0 + 10 + ROOM.IDLE_ROOM_MS);
    const ending = made.room.alarm();
    await Promise.resolve();
    await Promise.resolve();
    gate.resolve();
    await Promise.all([hiding, ending]);
    await settleBackground(made.ctx);
    restore();
    expect(await world.list.object.rooms(T0 + 10 + ROOM.IDLE_ROOM_MS + 100)).toEqual([]);
    expect(listMetaOf(world.list.ctx)["listed"]).toEqual([]);
    spyLog.mockRestore();
  });

  it("N4 keeps the code the room shows usable after a lost answer to a new code", async () => {
    const world = apiWorld();
    const made = await makeRoomByApi(world.allowance, T0, { access: "closed" });
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const spyLog = vi.mocked(console.error).mockImplementation(() => undefined);
    const restore = world.list.loseNextSettle();
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "newCode" }));
    restore();
    const shown = field(storedRecord(made.ctx), "code");
    if (typeof shown !== "string") throw new TypeError("no room code");
    expect(await world.list.object.resolveCode(shown, T0 + 30)).toBe(made.id);
    const active = activeClaims(world.list.ctx);
    expect(active).toHaveLength(1);
    expect(field(active[0], "code")).toBe(shown);
    spyLog.mockRestore();
  });
  it("refuses a join by an id guessed before the room's claim, and then makes the room", async () => {
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const gate = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<string>();
    const original = world.list.remote.settle;
    let first = true;
    world.list.remote.settle = async (want, nowMs) => {
      if (first && want.kind === "live" && want.codes.length > 1) {
        first = false;
        entered.resolve(want.roomId);
        await gate.promise;
      }
      return original(want, nowMs);
    };
    vi.setSystemTime(T0);
    const making = worker.fetch(
      new Request(`${ORIGIN}/api/rooms`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${KEY1}`,
          "CF-Connecting-IP": "203.0.113.7",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access: "open" }),
      }),
      world.env,
    );
    const roomId = await entered.promise;
    vi.setSystemTime(T0 + 5);
    const guessed = await withUpgradeResponse(() =>
      worker.fetch(
        new Request(`${ORIGIN}/api/rooms/${roomId}`, {
          headers: {
            Upgrade: "websocket",
            Origin: ORIGIN,
            "CF-Connecting-IP": "203.0.113.8",
          },
        }),
        world.env,
      ),
    );
    expect(guessed.status).toBe(404);
    expect(await guessed.json()).toEqual({ error: "notFound" });
    gate.resolve();
    const made = await making;
    expect(made.status).toBe(200);
    expect(await made.json()).toMatchObject({ id: roomId });
    world.list.remote.settle = original;
  });

  it("stores the code chosen by a later candidate before answering, and ends a refused room", async () => {
    const allowance = testAllowance();
    const firstCtx = createFakeDurableObjectState("1".repeat(32));
    const first = new MultiplayerRoom(firstCtx, allowance.env);
    expect(await first.create(createRequest(firstCtx, { codes: ["ACDEFG"], nowMs: T0 }))).toEqual({
      ok: true,
      code: "ACDEFG",
    });
    const secondCtx = createFakeDurableObjectState("2".repeat(32));
    const second = new MultiplayerRoom(secondCtx, allowance.env);
    expect(await second.create(createRequest(secondCtx, { codes: ["ACDEFG", "GHJKMN"], nowMs: T0 }))).toEqual({
      ok: true,
      code: "GHJKMN",
    });
    expect(storedRecord(secondCtx)).toMatchObject({ code: "GHJKMN" });
    const thirdCtx = createFakeDurableObjectState("3".repeat(32));
    const third = new MultiplayerRoom(thirdCtx, allowance.env);
    expect(
      await third.create({
        ...createRequest(thirdCtx, { codes: ["ACDEFG", "PQRSTU"], nowMs: T0 }),
        owner: "a".repeat(64),
      }),
    ).toEqual({ ok: true, code: "PQRSTU" });
    const busyCtx = createFakeDurableObjectState("4".repeat(32));
    const busy = new MultiplayerRoom(busyCtx, allowance.env);
    expect(
      await busy.create({
        ...createRequest(busyCtx, { codes: ["YYYYYY"], nowMs: T0 }),
        owner: "a".repeat(64),
      }),
    ).toEqual({ ok: false, reason: "ownerBusy" });
    expect(busyCtx.deleted).toBe(1);
    expect(activeClaims(allowance.list.ctx).some((claim) => field(claim, "roomId") === "4".repeat(32))).toBe(false);
  });

  it("N1 removes the leaked row after a restart and one alarm", async () => {
    const world = apiWorld();
    const made = await makeRoomByApi(world.allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const spyLog = vi.mocked(console.error).mockImplementation(() => undefined);
    const restore = world.list.loseNextSettle();
    vi.setSystemTime(T0 + 20);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "open" }));
    restore();
    expect(storedRecord(made.ctx)).toMatchObject({ access: "hidden" });
    const ctx = made.ctx.restart(true);
    const fresh = new MultiplayerRoom(ctx, world.allowance.env);
    vi.setSystemTime(T0 + 30);
    await fresh.alarm();
    await settleBackground(ctx);
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    expect(listMetaOf(world.list.ctx)["listed"]).toEqual([]);
    spyLog.mockRestore();
  });
});
