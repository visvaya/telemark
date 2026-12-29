import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { ROOM_CLOSE_CODES } from "./room-session";
import { installCloudflareGlobals, withUpgradeResponse, type FakeWebSocket } from "./test-support/cloudflare-workers";
import { codeOfIndex, listMetaOf, listedRowAt } from "./test-support/list-test-fixtures";
import {
  KEY1,
  KEY2,
  T0,
  apiWorld,
  hello,
  meterOf,
  settleBackground,
  stored,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import worker, { MultiplayerRoom } from "./worker";

const ORIGIN = "https://game.example";

interface Made {
  code: string;
  id: string;
}

const madeOf = (v: unknown): Made => {
  const code = field(v, "code");
  const id = field(v, "id");
  if (typeof code !== "string" || typeof id !== "string") throw new TypeError("no room code or id");
  return { code, id };
};

const wsOf = (opened: { ws: FakeWebSocket | null }): FakeWebSocket => {
  if (opened.ws === null) throw new Error("no connection was opened");
  return opened.ws;
};

const roomOf = (world: ReturnType<typeof apiWorld>, id: string) => {
  const found = world.rooms.get(id);
  if (found === undefined) throw new Error(`no room object ${id}`);
  return found;
};

const listRowOf = (v: unknown): ListRow | null => {
  const id = field(v, "id");
  const access = field(v, "access");
  const name = field(v, "name");
  const hostName = field(v, "hostName");
  const hillId = field(v, "hillId");
  const players = field(v, "players");
  const places = field(v, "places");
  const state = field(v, "state");
  if (
    typeof id !== "string" ||
    typeof access !== "string" ||
    !(name === null || typeof name === "string") ||
    !(hostName === null || typeof hostName === "string") ||
    typeof hillId !== "string" ||
    typeof players !== "number" ||
    typeof places !== "number" ||
    typeof state !== "string"
  ) {
    return null;
  }
  return { id, access, name, hostName, hillId, players, places, state };
};

async function postRoom(
  world: ReturnType<typeof apiWorld>,
  body: Record<string, unknown> = {},
  key = KEY1,
  network = "203.0.113.7",
  atMs = T0,
) {
  vi.setSystemTime(atMs);
  const headers: Record<string, string> = { Authorization: `Bearer ${key}`, "CF-Connecting-IP": network };
  const init: RequestInit = { method: "POST", headers };
  if (Object.keys(body).length > 0) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await worker.fetch(new Request(`${ORIGIN}/api/rooms`, init), world.env);
  return { status: response.status, body: (await response.json()) as unknown };
}

async function makeRoom(
  world: ReturnType<typeof apiWorld>,
  body: Record<string, unknown> = {},
  key = KEY1,
  network = "203.0.113.7",
  atMs = T0,
): Promise<Made> {
  const made = await postRoom(world, body, key, network, atMs);
  if (made.status !== 200) throw new Error(`making a room gave ${made.status}: ${JSON.stringify(made.body)}`);
  return madeOf(made.body);
}

interface ListRow {
  id: string;
  access: string;
  name: string | null;
  hostName: string | null;
  hillId: string;
  players: number;
  places: number;
  state: string;
}

async function getList(world: ReturnType<typeof apiWorld>, atMs = T0, network = "198.51.100.1") {
  vi.setSystemTime(atMs);
  const response = await worker.fetch(
    new Request(`${ORIGIN}/api/rooms`, { headers: { "CF-Connecting-IP": network } }),
    world.env,
  );
  const parsed: unknown = await response.json();
  const rows = field(parsed, "rooms");
  if (!Array.isArray(rows)) throw new TypeError("the list has no rooms");
  const parsedRows: ListRow[] = [];
  for (const item of rows) {
    const row = listRowOf(item);
    if (row === null) throw new Error("the list has a malformed row");
    parsedRows.push(row);
  }
  return { status: response.status, body: { rooms: parsedRows }, raw: JSON.stringify(parsed) };
}

async function joinAt(
  world: ReturnType<typeof apiWorld>,
  roomId: string,
  target: string,
  key: string,
  name: string,
  atMs = T0,
  network = "203.0.113.7",
): Promise<{ status: number; ws: FakeWebSocket | null; accepted: boolean; last: unknown }> {
  vi.setSystemTime(atMs);
  const response = await withUpgradeResponse(() =>
    worker.fetch(
      new Request(`${ORIGIN}/api/rooms/${target}`, {
        method: "GET",
        headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": network },
      }),
      world.env,
    ),
  );
  if (response.status !== 101)
    return { status: response.status, ws: null, accepted: false, last: await response.json() };
  const made = world.rooms.get(roomId);
  if (made === undefined) throw new Error("no room object");
  const ws = made.ctx.lastSocket();
  await hello(made.room, ws, key, name, atMs);
  const last = ws.messages().at(-1);
  const accepted = field(last, "type") === "room";
  return { status: 101, ws, accepted, last };
}

/** The leader asks for a new code; returns the code the leader then sees. */
async function changeCode(room: ReturnType<typeof roomOf>["room"], leader: FakeWebSocket): Promise<string> {
  vi.setSystemTime(T0 + 20);
  await room.webSocketMessage(leader, JSON.stringify({ type: "newCode" }));
  const code = field(field(leader.lastMessage(), "view"), "code");
  if (typeof code !== "string") throw new TypeError("no code in the view");
  return code;
}

async function failedClosedReport() {
  const world = apiWorld();
  const made = await makeRoom(world, { access: "open" });
  const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
  const room = roomOf(world, made.id);
  await settleBackground(room.ctx);
  const spy = vi.mocked(console.error).mockImplementation(() => undefined);
  const original = world.list.remote.settle;
  let failed = false;
  world.list.remote.settle = async (want, nowMs) => {
    if (!failed && want.kind === "live" && want.listed?.hillId === "own-16") {
      failed = true;
      throw new Error("list down");
    }
    return original(want, nowMs);
  };
  vi.setSystemTime(T0 + 20);
  await room.room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "settings", hillId: "own-16" }));
  await settleBackground(room.ctx);
  world.list.remote.settle = original;
  return { world, made, joined, room, spy };
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Opens a socket with this code and says nothing on it. */
const openAt = (world: ReturnType<typeof apiWorld>, code: string, atMs: number, network = "203.0.113.9") => {
  vi.setSystemTime(atMs);
  const headers = { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": network };
  return withUpgradeResponse(() => worker.fetch(new Request(`${ORIGIN}/api/rooms/${code}`, { headers }), world.env));
};

describe("listed rooms", () => {
  it("lists open and closed rooms but not hidden ones, and never gives a closed room's code", async () => {
    const world = apiWorld();
    const open = await makeRoom(world, { access: "open", name: "Friends" });
    const closed = await makeRoom(world, { access: "closed" }, KEY2, "203.0.113.8");
    const hidden = await makeRoom(world, {}, "C".repeat(43), "203.0.113.9");

    expect((await joinAt(world, open.id, open.code, KEY1, "Ala", T0 + 10)).accepted).toBe(true);
    expect((await joinAt(world, closed.id, closed.code, KEY2, "Ola", T0 + 20)).accepted).toBe(true);
    expect((await joinAt(world, hidden.id, hidden.code, "C".repeat(43), "Ewa", T0 + 30)).accepted).toBe(true);

    const list = await getList(world, T0 + 40);
    expect(list.status).toBe(200);
    expect(list.body.rooms).toHaveLength(2);
    expect(list.body.rooms.map((row) => row.access).toSorted()).toEqual(["closed", "open"]);
    const closedRow = list.body.rooms.find((row) => row.access === "closed");
    expect(closedRow).toMatchObject({ name: null, hostName: "Ola", players: 1, places: 8, state: "waiting" });
    expect(list.raw).not.toContain(closed.code);
    expect(list.raw).not.toContain(hidden.code);

    const byListId = await joinAt(world, closed.id, closed.id, KEY2, "Ola", T0 + 50, "203.0.113.8");
    expect(byListId.status).toBe(404);
    const byCode = await joinAt(world, closed.id, closed.code, KEY2, "Ola", T0 + 51, "203.0.113.8");
    expect(byCode.accepted).toBe(true);
    const openByList = await joinAt(world, open.id, open.id, KEY1, "Ala", T0 + 52, "203.0.114.1");
    expect(openByList.accepted).toBe(true);
    const hiddenByList = await joinAt(world, hidden.id, hidden.id, "C".repeat(43), "Ewa", T0 + 53, "203.0.113.9");
    expect(hiddenByList.status).toBe(404);
  });

  it("leaves the list before the leader is told when made hidden, and ends on last leave", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    expect(joined.ws).not.toBeNull();
    expect((await getList(world, T0 + 20)).body.rooms).toHaveLength(1);
    const room = roomOf(world, made.id).room;
    const listBefore = world.list.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    await room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "access", access: "hidden" }));
    expect(world.list.ctx.rowsWritten).toBeGreaterThan(listBefore);
    // The leader's answer came only after the row was gone.
    expect((await getList(world, T0 + 31)).body.rooms).toHaveLength(0);
    expect(wsOf(joined).lastMessage()).toMatchObject({ type: "room", view: { access: "hidden" } });
    vi.setSystemTime(T0 + 40);
    await room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "leave" }));
    expect(roomOf(world, made.id).ctx.deleted).toBe(1);
    expect((await getList(world, T0 + 50)).body.rooms).toHaveLength(0);
  });

  it("removes a player who returns and bans one who cannot", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const first = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const second = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 11, "203.0.113.8");
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 20);
    await room.webSocketMessage(wsOf(first), JSON.stringify({ type: "remove", id: "p2" }));
    expect(wsOf(second).lastMessage()).toMatchObject({ type: "refused", reason: "removed" });
    expect(wsOf(second).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.removed);
    const back = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 30, "203.0.113.8");
    expect(back.accepted).toBe(true);
    vi.setSystemTime(T0 + 40);
    await room.webSocketMessage(wsOf(first), JSON.stringify({ type: "ban", id: "p3", network: true }));
    expect(wsOf(back).lastMessage()).toMatchObject({ type: "refused", reason: "banned" });
    const again = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 50, "203.0.113.8");
    expect(again.accepted).toBe(false);
    expect(again.last).toMatchObject({ type: "refused", reason: "banned" });
    const newKey = await joinAt(world, made.id, made.code, "D".repeat(43), "Jan", T0 + 60, "203.0.113.8");
    expect(newKey.accepted).toBe(false);
    expect(newKey.last).toMatchObject({ type: "refused", reason: "banned" });
    const otherNet = await joinAt(world, made.id, made.code, "D".repeat(43), "Jan", T0 + 61, "203.0.114.8");
    expect(otherNet.accepted).toBe(true);
    // The leader sees the banned names.
    expect(wsOf(first).lastMessage()).toMatchObject({
      type: "room",
      view: { banned: [{ id: "p3", name: "Ola" }] },
    });
  });

  it("lets somebody of the banned network who was already in the room stay and come back", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const leader = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10, "203.0.113.7");
    const houseMate = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 11, "203.0.113.8");
    const guest = await joinAt(world, made.id, made.code, "C".repeat(43), "Ewa", T0 + 12, "203.0.113.8");
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 20);
    await room.webSocketMessage(wsOf(leader), JSON.stringify({ type: "ban", id: "p3" }));
    expect(wsOf(guest).lastMessage()).toMatchObject({ type: "refused", reason: "banned" });
    // House mate is still connected, may leave, return and the room works.
    await room.webSocketMessage(wsOf(houseMate), JSON.stringify({ type: "leave" }));
    const back = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 30, "203.0.113.8");
    expect(back.accepted).toBe(true);
  });

  it("lists none against a forbidden room name and accepts an empty one as the leader's name", async () => {
    const world = apiWorld();
    const bad = await postRoom(world, { name: "kurwa" });
    expect(bad).toMatchObject({ status: 422, body: { error: "badName" } });
    expect(world.rooms.size).toBe(0);
    expect(world.list.ctx.rowsWritten).toBe(0);
    const empty = await makeRoom(world, { name: "", access: "open" });
    await joinAt(world, empty.id, empty.code, KEY1, "Ala", T0 + 10);
    const list = await getList(world, T0 + 20);
    expect(list.body.rooms[0]).toMatchObject({ name: null, hostName: "Ala" });
  });

  it("ends an earlier room of the same key when nobody else is connected there", async () => {
    const world = apiWorld();
    const first = await makeRoom(world, {});
    const second = await makeRoom(world, {});
    expect(first.id).not.toBe(second.id);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(1);
    // The owner alone connected in it is closed as ended, and a new room is made.
    const joined = await joinAt(world, second.id, second.code, KEY1, "Ala", T0 + 10);
    const third = await postRoom(world, {});
    expect(third.status).toBe(200);
    expect(world.rooms.get(second.id)?.ctx.deleted).toBe(1);
    expect(wsOf(joined).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.ended);
  });

  it("changes the code: the old stops at once and is not given out again for a day", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "closed" });
    const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const room = roomOf(world, made.id).room;
    const newCode = await changeCode(room, wsOf(joined));
    expect(newCode).not.toBe(made.code);
    // The old code names the living room, but refuses a newcomer at hello.
    const oldCode = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 30);
    expect(oldCode.status).toBe(101);
    expect(oldCode.accepted).toBe(false);
    expect(oldCode.last).toMatchObject({ type: "refused", reason: "notFound" });
    expect(await world.list.object.resolveCode(made.code)).toBe(made.id);
    expect((await joinAt(world, made.id, newCode, KEY2, "Ola", T0 + 31)).accepted).toBe(true);
    // The old code cannot be claimed by a new room today.
    const list = world.list.object;
    const freshRoomId = "f".repeat(32);
    const before = await list.settle(
      { kind: "live", roomId: freshRoomId, codes: [made.code], owner: "owner", listed: null },
      T0 + 40,
    );
    expect(before).toEqual({ ok: false, reason: "taken" });
    const afterDay = await list.settle(
      { kind: "live", roomId: freshRoomId, codes: [made.code], owner: "owner", listed: null },
      T0 + 86_400_000 + 41,
    );
    expect(afterDay).toEqual({ ok: true, code: made.code });
  });

  it("tells a player of the room the new code for an old one without a row, refuses newcomers, and keeps removed and banned players out", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "closed", places: 4 });
    const host = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 11);
    await joinAt(world, made.id, made.code, "C".repeat(43), "Ewa", T0 + 12);
    const room = roomOf(world, made.id).room;
    const newCode = await changeCode(room, wsOf(host));
    expect(await world.list.object.resolveCode(made.code)).toBe(made.id);

    const { ctx } = roomOf(world, made.id);
    const rowsBefore = ctx.rowsWritten;
    const told = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 30);
    expect(told.accepted).toBe(true);
    expect(field(told.last, "view")).toMatchObject({ code: newCode });
    expect(wsOf(told).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(wsOf(host).closeCalls).toEqual([]);
    expect(ctx.rowsWritten).toBe(rowsBefore);
    const back = await joinAt(world, made.id, newCode, KEY1, "Ala", T0 + 30);
    expect(back.accepted).toBe(true);
    expect(wsOf(host).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.replaced);

    const stranger = await joinAt(world, made.id, made.code, "D".repeat(43), "Jan", T0 + 31);
    expect(stranger.status).toBe(101);
    expect(stranger.accepted).toBe(false);
    expect(stranger.last).toMatchObject({ type: "refused", reason: "notFound" });

    vi.setSystemTime(T0 + 40);
    await room.webSocketMessage(wsOf(back), JSON.stringify({ type: "remove", id: "p2" }));
    const removed = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 41);
    expect(removed.accepted).toBe(false);
    expect(removed.last).toMatchObject({ type: "refused", reason: "notFound" });

    vi.setSystemTime(T0 + 50);
    await room.webSocketMessage(wsOf(back), JSON.stringify({ type: "ban", id: "p3", network: false }));
    const banned = await joinAt(world, made.id, made.code, "C".repeat(43), "Ewa", T0 + 51);
    expect(banned.accepted).toBe(false);
    expect(["notFound", "banned"]).toContain(field(banned.last, "reason"));
    expect(storedRecord(roomOf(world, made.id).ctx)?.["players"]).toHaveLength(1);
  });

  it("keeps silent strangers with an old code from the room's places and rows", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "closed", places: 2 });
    const host = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const { ctx, room } = roomOf(world, made.id);
    const newCode = await changeCode(room, wsOf(host));
    await settleBackground(ctx);
    // The alarm of the leader's own hello has rung, so only the idle end is ahead.
    const start = T0 + 20_000;
    vi.setSystemTime(start);
    await room.alarm();
    const rowsBefore = ctx.rowsWritten;
    const alarmBefore = ctx.alarmMs;
    expect((await openAt(world, made.code, start + 1000)).status).toBe(101);
    // Refusing another stranger is no turn: it writes nothing.
    const stranger = await joinAt(world, made.id, made.code, "D".repeat(43), "Jan", start + 1100);
    expect(stranger.accepted).toBe(false);
    expect((await openAt(world, made.code, start + 1200)).status).toBe(101);
    expect((await openAt(world, made.code, start + 1300)).status).toBe(429);
    expect(ctx.rowsWritten).toBe(rowsBefore);
    expect(ctx.alarmMs).toBe(alarmBefore);
    // A real turn sets the alarm again; the deadlines of the silent strangers must not pull it closer.
    vi.setSystemTime(start + 1400);
    await room.webSocketMessage(wsOf(host), JSON.stringify({ type: "ready", ready: true }));
    await settleBackground(ctx);
    const rowsAfterTurn = ctx.rowsWritten;
    expect(rowsAfterTurn).toBeGreaterThan(rowsBefore);
    expect(ctx.alarmMs).toBeGreaterThan(start + 12_000);
    // Those who know the code of today still get in, and the late strangers go when the next one knocks.
    expect((await openAt(world, made.code, start + 12_000)).status).toBe(101);
    expect(ctx.rowsWritten).toBe(rowsAfterTurn);
    const friend = await joinAt(world, made.id, newCode, KEY2, "Ola", start + 12_100);
    expect(friend.accepted).toBe(true);
  });

  it("takes a top-up for the living code typed in lower case", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "closed", places: 2 });
    const room = roomOf(world, made.id);
    const before = storedRecord(room.ctx);
    if (before === null) throw new TypeError("no stored room");
    const meter = meterOf(room.ctx);
    room.ctx.database
      .prepare("UPDATE room SET content = ? WHERE id = 1")
      .run(JSON.stringify({ ...before, meter: { ...meter, granted: meter.spent + ROOM.DELETE_ROWS + 10 } }));
    const grantsBefore = world.allowance.grants.length;
    const typed = made.code.toLowerCase();
    expect(typed).not.toBe(made.code);
    const joined = await joinAt(world, made.id, typed, KEY1, "Ala", T0 + 10);
    expect(joined.accepted).toBe(true);
    expect(world.allowance.grants.length).toBe(grantsBefore + 1);
  });

  it("writes no row and takes no top-up for an old code before hello, and bounds pending connections", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "closed", places: 2 });
    const host = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const room = roomOf(world, made.id);
    await changeCode(room.room, wsOf(host));
    await settleBackground(room.ctx);
    const before = storedRecord(room.ctx);
    if (before === null) throw new TypeError("no stored room");
    const meter = meterOf(room.ctx);
    room.ctx.database
      .prepare("UPDATE room SET content = ? WHERE id = 1")
      .run(JSON.stringify({ ...before, meter: { ...meter, granted: meter.spent + ROOM.DELETE_ROWS + 10 } }));
    const rowsBefore = room.ctx.rowsWritten;
    const grantsBefore = world.allowance.grants.length;
    const meterBefore = meterOf(room.ctx);
    const first = await openAt(world, made.code, T0 + 30, "203.0.113.9");
    expect(first.status).toBe(101);
    expect(room.ctx.rowsWritten).toBe(rowsBefore);
    expect(world.allowance.grants.length).toBe(grantsBefore);
    expect(meterOf(room.ctx)).toEqual(meterBefore);
    const second = await openAt(world, made.code, T0 + 31, "203.0.113.10");
    expect(second.status).toBe(101);
    const third = await openAt(world, made.code, T0 + 32, "203.0.113.11");
    expect(third.status).toBe(429);
    expect(await third.json()).toEqual({ error: "tooMany" });
    expect(room.ctx.rowsWritten).toBe(rowsBefore);
    expect(world.allowance.grants.length).toBe(grantsBefore);
    expect(meterOf(room.ctx)).toEqual(meterBefore);
  });

  it("claims a code for only one of two rooms asking at once", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    const outcomes = await Promise.all([
      list.settle({ kind: "live", roomId: "1".repeat(32), codes: ["ACDEFG"], owner: "a", listed: null }, T0),
      list.settle({ kind: "live", roomId: "2".repeat(32), codes: ["ACDEFG"], owner: "b", listed: null }, T0),
    ]);
    expect(
      outcomes.map((outcome) => (outcome.ok ? "ok" : outcome.reason)).toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(["ok", "taken"]);
  });

  it("lists at most 500 rooms, then refuses a listed new one and still makes hidden ones", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    const outcomes = await Promise.all(
      Array.from({ length: ROOM.LIST_MAX_ROOMS }, (_value, i) => {
        const id = i.toString(16).padStart(32, "0");
        const row = {
          id,
          access: "closed" as const,
          name: `R${i}`,
          hostName: "H",
          hillId: "own-15",
          players: 1,
          connected: 1,
          places: 8,
          state: "waiting" as const,
          createdAtMs: T0 + i,
          updatedAtMs: T0 + i,
          revision: 1,
        };
        return list
          .settle({ kind: "live", roomId: id, codes: [codeOfIndex(i)], owner: `o${i}`, listed: row }, T0 + i)
          .then((outcome) => (outcome.ok ? "ok" : outcome.reason));
      }),
    );
    expect(outcomes.every((outcome) => outcome === "ok")).toBe(true);
    const world = apiWorld(allowance);
    const closed = await postRoom(world, { access: "closed" }, "Z".repeat(43), "203.0.113.50", T0 + 1000);
    expect(closed).toMatchObject({ status: 503, body: { error: "listFull" } });
    const hidden = await makeRoom(world, {}, "Z".repeat(43), "203.0.113.50", T0 + 1001);
    expect(hidden.code).toMatch(/^[0-9A-Z]{6}$/);
  });

  it("hides a stale row from a reader without a write, and drops it with the next settle", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    const id = "1".repeat(32);
    await list.settle(
      {
        kind: "live",
        roomId: id,
        codes: ["ACDEFG"],
        owner: "o",
        listed: {
          id,
          access: "open",
          name: "Old",
          hostName: "H",
          hillId: "own-15",
          players: 1,
          connected: 1,
          places: 8,
          state: "waiting",
          createdAtMs: T0,
          updatedAtMs: T0,
          revision: 1,
        },
      },
      T0,
    );
    expect(await list.rooms(T0)).toHaveLength(1);
    const written = allowance.list.ctx.rowsWritten;
    const lateMs = T0 + ROOM.LIST_EXPIRE_MS + 1;
    expect(await list.rooms(lateMs)).toEqual([]);
    expect(await list.resolveOpen(id, T0)).toBe(id);
    expect(await list.resolveOpen(id, lateMs)).toBeNull();
    expect(allowance.list.ctx.rowsWritten).toBe(written);
    await list.settle({ kind: "live", roomId: "2".repeat(32), codes: ["ACDEFH"], owner: "p", listed: null }, lateMs);
    expect(listMetaOf(allowance.list.ctx)["listed"]).toEqual([]);
  });

  it("takes two rooms reporting at once and keeps the list meter within its grants", async () => {
    const allowance = testAllowance();
    const list = allowance.list.object;
    await list.settle(
      { kind: "live", roomId: "1".repeat(32), codes: ["ACDEFG"], owner: "a", listed: listedRowAt("1".repeat(32), T0) },
      T0,
    );
    await list.settle(
      { kind: "live", roomId: "2".repeat(32), codes: ["GHJKMN"], owner: "b", listed: listedRowAt("2".repeat(32), T0) },
      T0,
    );
    const outcomes = await Promise.all([
      list.settle(
        {
          kind: "live",
          roomId: "1".repeat(32),
          codes: ["ACDEFG"],
          owner: "a",
          listed: { ...listedRowAt("1".repeat(32), T0 + 10), revision: 2 },
        },
        T0 + 10,
      ),
      list.settle(
        {
          kind: "live",
          roomId: "2".repeat(32),
          codes: ["GHJKMN"],
          owner: "b",
          listed: { ...listedRowAt("2".repeat(32), T0 + 10), revision: 2 },
        },
        T0 + 10,
      ),
    ]);
    expect(outcomes).toEqual([
      { ok: true, code: "ACDEFG" },
      { ok: true, code: "GHJKMN" },
    ]);
    expect((await list.rooms(T0 + 20)).map((one) => one.id).toSorted()).toEqual(["1".repeat(32), "2".repeat(32)]);
  });

  it("counts the list's rows in the same day allowance", async () => {
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const made = await makeRoom(world, { access: "open" });
    await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    expect(allowance.list.ctx.rowsWritten).toBeLessThanOrEqual(ROOM.MAX_ROWS_PER_DAY);
  });
});

describe("reports, races and named cases", () => {
  it("never lists a hidden room in any state", async () => {
    const world = apiWorld();
    const hidden = await makeRoom(world, {});
    const joined = await joinAt(world, hidden.id, hidden.code, KEY1, "Ala", T0 + 10);
    expect(joined.accepted).toBe(true);
    expect((await getList(world, T0 + 20)).body.rooms).toHaveLength(0);
    vi.setSystemTime(T0 + 30);
    await roomOf(world, hidden.id).room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "start" }));
    expect((await getList(world, T0 + 40)).body.rooms).toHaveLength(0);
  });

  it("keeps the code of a closed room in no outsider answer", async () => {
    const world = apiWorld();
    const closed = await makeRoom(world, { access: "closed" });
    await joinAt(world, closed.id, closed.code, KEY1, "Ala", T0 + 10);
    const list = await getList(world, T0 + 20);
    expect(list.raw).not.toContain(closed.code);
    const byListId = await joinAt(world, closed.id, closed.id, KEY2, "Ola", T0 + 30);
    expect(byListId.status).toBe(404);
    expect(JSON.stringify(byListId.last)).not.toContain(closed.code);
  });

  it("reports the leader's name in the row after the leader is lost and after they are back", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const first = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const second = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    expect(first.accepted && second.accepted).toBe(true);
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 1000);
    await room.webSocketClose(wsOf(first), 1000, "lost");
    let row = (await getList(world, T0 + 2000)).body.rooms[0];
    expect(row).toMatchObject({ hostName: "Ala", name: null });
    // After the 30 s the stand-in is the leader in the row.
    vi.setSystemTime(T0 + 1000 + ROOM.LEADER_TAKEOVER_MS);
    await room.alarm();
    row = (await getList(world, T0 + 32_000)).body.rooms[0];
    expect(row).toMatchObject({ hostName: "Ola", name: null });
    // The old leader back within 5 minutes leads and names the row again.
    const back = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 33_000);
    expect(back.accepted).toBe(true);
    row = (await getList(world, T0 + 34_000)).body.rooms[0];
    expect(row).toMatchObject({ hostName: "Ala", name: null });
  });

  it("reports again after a crash between the room's change and its report", async () => {
    const { world, room, spy } = await failedClosedReport();
    // The room changed and stayed; the list still has the old row.
    expect((await getList(world, T0 + 21)).body.rooms[0]?.hillId).toBe("own-3");
    const ctx = room.ctx.restart(true);
    const fresh = new MultiplayerRoom(ctx, world.allowance.env);
    vi.setSystemTime(T0 + 30);
    await fresh.alarm();
    await settleBackground(ctx);
    expect((await getList(world, T0 + 31)).body.rooms[0]?.hillId).toBe("own-16");
    spy.mockRestore();
  });

  it("retries a failed report with the next alarm without disturbing the room", async () => {
    const { world, joined, room, spy } = await failedClosedReport();
    expect((await getList(world, T0 + 21)).body.rooms[0]?.hillId).toBe("own-3");
    vi.setSystemTime(T0 + 22);
    await room.room.alarm();
    await settleBackground(room.ctx);
    expect((await getList(world, T0 + 23)).body.rooms[0]?.hillId).toBe("own-16");
    expect(wsOf(joined).closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.ended)).toBe(false);
    spy.mockRestore();
  });

  it("refuses a join from the list while the room is being made hidden", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const room = roomOf(world, made.id);
    const hide = room.room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "access", access: "hidden" }));
    const join = joinAt(world, made.id, made.id, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const [, result] = await Promise.all([hide, join]);
    expect(result.status).toBe(404);
    expect((await getList(world, T0 + 30)).body.rooms).toHaveLength(0);
  });

  it("refuses removal by somebody who does not lead", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const first = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const second = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 30);
    await room.webSocketMessage(wsOf(second), JSON.stringify({ type: "remove", id: "p1" }));
    expect(wsOf(second).lastMessage()).toMatchObject({ type: "refused", reason: "notHost" });
    expect(wsOf(first).closeCalls).toEqual([]);
  });

  it("removes only when another leads after the host was lost", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const first = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const second = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const third = await joinAt(world, made.id, made.code, "C".repeat(43), "Ewa", T0 + 30, "203.0.113.9");
    expect(first.accepted && second.accepted && third.accepted).toBe(true);
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 1000);
    await room.webSocketClose(wsOf(first), 1000, "lost");
    vi.setSystemTime(T0 + 2000);
    await room.webSocketMessage(wsOf(second), JSON.stringify({ type: "remove", id: "p3" }));
    expect(wsOf(second).lastMessage()).toMatchObject({ type: "refused", reason: "notHost" });
    vi.setSystemTime(T0 + 1000 + ROOM.LEADER_TAKEOVER_MS);
    await room.alarm();
    vi.setSystemTime(T0 + 1000 + ROOM.LEADER_TAKEOVER_MS + 10);
    await room.webSocketMessage(wsOf(second), JSON.stringify({ type: "remove", id: "p3" }));
    expect(wsOf(third).lastMessage()).toMatchObject({ type: "refused", reason: "removed" });
    expect(wsOf(third).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.removed);
  });

  it("closes both connections of a removed player", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const first = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const second = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const again = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 30, "203.0.113.8");
    expect(first.accepted && second.accepted && again.accepted).toBe(true);
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 40);
    await room.webSocketMessage(wsOf(first), JSON.stringify({ type: "remove", id: "p2" }));
    expect(wsOf(second).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.replaced);
    expect(wsOf(again).closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.removed);
  });

  it("lets the leader ban without the network, so another key of that network gets in", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const first = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    const second = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const room = roomOf(world, made.id).room;
    vi.setSystemTime(T0 + 30);
    await room.webSocketMessage(wsOf(first), JSON.stringify({ type: "ban", id: "p2", network: false }));
    expect(wsOf(second).lastMessage()).toMatchObject({ type: "refused", reason: "banned" });
    const newKey = await joinAt(world, made.id, made.code, "D".repeat(43), "Jan", T0 + 40, "203.0.113.8");
    expect(newKey.accepted).toBe(true);
    const sameKey = await joinAt(world, made.id, made.code, KEY2, "Ola", T0 + 50, "203.0.114.8");
    expect(sameKey.accepted).toBe(false);
    expect(sameKey.last).toMatchObject({ type: "refused", reason: "banned" });
  });
  it("does not report from a room without the rows for a report, keeping those for its removal", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    expect(joined.accepted).toBe(true);
    const room = roomOf(world, made.id);
    const state = storedRecord(room.ctx);
    if (state === null) throw new Error("no room");
    const meter = meterOf(room.ctx);
    const patched = {
      ...state,
      meter: { ...meter, granted: meter.spent + ROOM.DELETE_ROWS + 2 },
    };
    room.ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(patched));
    const before = JSON.stringify(listMetaOf(world.list.ctx));
    vi.setSystemTime(T0 + 20);
    await room.room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "settings", hillId: "own-16" }));
    const after = storedRecord(room.ctx);
    if (after === null) throw new Error("no room after settings");
    expect(after["hillId"]).toBe("own-16");
    expect(JSON.stringify(listMetaOf(world.list.ctx))).toBe(before);
    const nowMeter = meterOf(room.ctx);
    expect(nowMeter.granted - nowMeter.spent).toBeGreaterThanOrEqual(ROOM.DELETE_ROWS);
  });

  it("releases a dead list row at the first try to join the room", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const room = roomOf(world, made.id);
    await room.ctx.storage.deleteAll();
    vi.setSystemTime(T0 + 20);
    const response = await withUpgradeResponse(() =>
      worker.fetch(
        new Request(`${ORIGIN}/api/rooms/${made.id}`, {
          headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": "203.0.113.8" },
        }),
        world.env,
      ),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "notFound" });
    expect(await world.list.object.rooms(T0 + 30)).toEqual([]);
    expect(await world.list.object.resolveCode(made.code)).toBeNull();
  });

  it("does not wake a listed room just to renew its row", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    expect(joined.accepted).toBe(true);
    const room = roomOf(world, made.id);
    vi.setSystemTime(T0 + 60_000);
    await room.room.alarm();
    expect(room.ctx.alarmMs).toBe(Number(field(stored(room.ctx), "lastActivityMs")) + ROOM.IDLE_ROOM_MS);
  });

  it("reports a living listed room again after 20 minutes on a writing turn", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const joined = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    expect(joined.accepted).toBe(true);
    const room = roomOf(world, made.id);
    const updatedAtOf = (): number => {
      const listed = field(listMetaOf(world.list.ctx), "listed");
      if (!Array.isArray(listed)) return 0;
      const rows: unknown[] = listed;
      for (const one of rows) {
        if (field(one, "id") !== made.id) continue;
        const updated: unknown = field(one, "updatedAtMs");
        return typeof updated === "number" ? updated : 0;
      }
      return 0;
    };
    const before = updatedAtOf();
    const at = T0 + 10 + ROOM.LIST_REPORT_AFTER_MS;
    vi.setSystemTime(at);
    await room.room.webSocketMessage(wsOf(joined), JSON.stringify({ type: "ready", ready: true }));
    const after = updatedAtOf();
    expect(after).toBeGreaterThan(before);
    expect(after).toBe(at);
    expect((await getList(world, at + 1)).body.rooms).toHaveLength(1);
  });
});

describe("joining by list id", () => {
  it("refuses a newcomer's hello on a list-id connection after the room is no longer open", async () => {
    const world = apiWorld();
    const made = await makeRoom(world, { access: "open" });
    const leader = await joinAt(world, made.id, made.code, KEY1, "Ala", T0 + 10);
    vi.setSystemTime(T0 + 20);
    const response = await withUpgradeResponse(() =>
      worker.fetch(
        new Request(`${ORIGIN}/api/rooms/${made.id}`, {
          headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": "203.0.113.9" },
        }),
        world.env,
      ),
    );
    expect(response.status).toBe(101);
    const room = roomOf(world, made.id);
    const waiting = room.ctx.lastSocket();
    vi.setSystemTime(T0 + 30);
    await room.room.webSocketMessage(wsOf(leader), JSON.stringify({ type: "access", access: "closed" }));
    vi.setSystemTime(T0 + 40);
    await hello(room.room, waiting, KEY2, "Ola", T0 + 40);
    expect(waiting.lastMessage()).toMatchObject({ type: "refused", reason: "notFound" });
    expect(waiting.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.refused);
  });
});
