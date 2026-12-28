import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { ROOM_NETWORK_HEADER } from "./room-api";
import {
  installCloudflareGlobals,
  withUpgradeResponse,
  type FakeDurableObjectState,
} from "./test-support/cloudflare-workers";
import {
  KEY1,
  KEY2,
  T0,
  apiWorld,
  connect,
  hello,
  makeRoomByApi,
  meterOf,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import { hashPlayerKey } from "./http";
import worker from "./worker";

const ORIGIN = "https://game.example";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

const deferred = <T = void>(): Deferred<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const flush = async (count = 8): Promise<void> => {
  if (count <= 0) return;
  await Promise.resolve();
  return flush(count - 1);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const storedState = (ctx: FakeDurableObjectState): Record<string, unknown> => {
  const state = storedRecord(ctx);
  if (state === null) throw new TypeError("no stored room");
  return state;
};

const listMeta = (ctx: FakeDurableObjectState): Record<string, unknown> => {
  const row = ctx.database.prepare("SELECT content FROM list_meta WHERE id = 1").get();
  const content = row === undefined ? undefined : field(row, "content");
  if (typeof content !== "string") throw new TypeError("no list meta");
  const parsed: unknown = JSON.parse(content);
  if (!isRecord(parsed)) throw new TypeError("bad list meta");
  return parsed;
};

async function makeAndJoin(
  world: ReturnType<typeof apiWorld>,
  body: Record<string, unknown> = { access: "open" },
  key = KEY1,
  name = "Ala",
  network = "203.0.113.7",
  at = T0,
) {
  vi.setSystemTime(at);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    "CF-Connecting-IP": network,
  };
  const init: RequestInit = { method: "POST", headers };
  if (Object.keys(body).length > 0) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const made = await worker.fetch(new Request(`${ORIGIN}/api/rooms`, init), world.env);
  if (made.status !== 200) throw new Error(`make ${made.status}`);
  const parsed: unknown = await made.json();
  const code = field(parsed, "code");
  const id = field(parsed, "id");
  if (typeof code !== "string" || typeof id !== "string") throw new TypeError("no made room");
  const joined = await joinWorld(world, code, key, name, at + 10, network);
  return { code, id, ...joined };
}

async function joinWorld(
  world: ReturnType<typeof apiWorld>,
  target: string,
  key: string,
  name: string,
  at: number,
  network = "203.0.113.7",
) {
  vi.setSystemTime(at);
  const response = await withUpgradeResponse(() =>
    worker.fetch(
      new Request(`${ORIGIN}/api/rooms/${target}`, {
        headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": network },
      }),
      world.env,
    ),
  );
  if (response.status !== 101) throw new Error(`join ${response.status}`);
  const room = [...world.rooms.values()].find((one) => one.ctx.getWebSockets().at(-1)?.readyState === 1);
  if (room === undefined) throw new Error("no room");
  const ws = room.ctx.lastSocket();
  await hello(room.room, ws, key, name, at);
  return { ws, room };
}

function gateFirstReport(world: ReturnType<typeof apiWorld>) {
  const gate = deferred();
  const entered = deferred();
  const remote = world.list.remote;
  const original = remote.report;
  let first = true;
  remote.report = async (report, nowMs) => {
    if (first) {
      first = false;
      entered.resolve(undefined);
      await gate.promise;
    }
    return original(report, nowMs);
  };
  return { gate, entered };
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = async (ctx: FakeDurableObjectState): Promise<void> => {
  if (ctx.background.length === 0) return;
  await Promise.all(ctx.background.splice(0));
  return settle(ctx);
};

const holdRelease = (allowance: ReturnType<typeof testAllowance>) => {
  const gate = deferred();
  const entered = deferred();
  const remote = allowance.list.remote;
  const original = remote.releaseRoom;
  let calls = 0;
  remote.releaseRoom = async (roomId, nowMs) => {
    calls += 1;
    entered.resolve(undefined);
    await gate.promise;
    return original(roomId, nowMs);
  };
  return { gate, entered, calls: () => calls };
};

describe("a room that is ending", () => {
  it("ends once when two ends ask at the same time and refuses a join meanwhile", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const owner = await hashPlayerKey(KEY1);
    const hold = holdRelease(allowance);
    const returns = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    const ends = Promise.all([made.room.endIfEmpty(owner, T0 + 20), made.room.endIfEmpty(owner, T0 + 20)]);
    await hold.entered.promise;
    const during = await made.room.fetch(
      new Request(`https://game.example/api/rooms/${made.code}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.7" },
      }),
    );
    expect(during.status).toBe(404);
    hold.gate.resolve(undefined);
    expect(await ends).toEqual([true, true]);
    expect(hold.calls()).toBe(1);
    expect(made.ctx.deleted).toBe(1);
    expect(returns).toHaveBeenCalledTimes(1);
    returns.mockRestore();
  });

  it("keeps one end when another ends while a leave is ending the room", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const owner = await hashPlayerKey(KEY1);
    const hold = holdRelease(allowance);
    const returns = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(T0 + 20);
    const leaving = made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    await hold.entered.promise;
    const end = made.room.endIfEmpty(owner, T0 + 21);
    hold.gate.resolve(undefined);
    await Promise.all([leaving, end]);
    expect(hold.calls()).toBe(1);
    expect(made.ctx.deleted).toBe(1);
    expect(returns).toHaveBeenCalledTimes(1);
    returns.mockRestore();
  });

  it("closes the room without a new socket joining while the leave is ending it", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    const hold = holdRelease(allowance);
    vi.setSystemTime(T0 + 20);
    const leaving = made.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
    await hold.entered.promise;
    const joining = await made.room.fetch(
      new Request(`https://game.example/api/rooms/${made.code}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.8" },
      }),
    );
    expect(joining.status).toBe(404);
    expect(made.ctx.getWebSockets()).toHaveLength(1);
    hold.gate.resolve(undefined);
    await leaving;
    expect(made.ctx.getWebSockets()).toHaveLength(1);
    expect(made.ctx.getWebSockets()[0]).toBe(ws);
    expect(ws.readyState).not.toBe(ws.OPEN);
  });
});

describe("races between turns and list calls", () => {
  it("a player joins while the network of another is being hashed", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const gate = deferred();
    const entered = deferred();
    const subtle = crypto.subtle;
    const realImport = subtle.importKey.bind(subtle);
    let first = true;
    const spy = vi.spyOn(subtle, "importKey").mockImplementation((...args) => {
      if (!first) return realImport(...args);
      first = false;
      entered.resolve();
      return gate.promise.then(() => realImport(...args));
    });
    vi.setSystemTime(T0 + 20);
    const joining = withUpgradeResponse(() =>
      made.room.room.fetch(
        new Request(`${ORIGIN}/api/rooms/${made.code}`, {
          headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.8" },
        }),
      ),
    );
    await entered.promise;
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "ready", ready: true }));
    gate.resolve(undefined);
    const response = await joining;
    spy.mockRestore();
    expect(response.status).toBe(101);
    expect(made.room.ctx.getWebSockets()).toHaveLength(2);
    expect(storedState(made.room.ctx)).toMatchObject({ players: [{ name: "Ala", ready: true }] });
  });

  it("a player joins while a new code is being claimed", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    const gate = deferred<string | null>();
    const entered = deferred();
    const original = world.list.remote.replaceCode;
    world.list.remote.replaceCode = async (roomId, candidates, nowMs) => {
      entered.resolve();
      const fresh = await gate.promise;
      return fresh ?? original(roomId, candidates, nowMs);
    };
    vi.setSystemTime(T0 + 20);
    const change = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 30, "203.0.113.8");
    expect(second.ws.readyState).toBe(second.ws.OPEN);
    gate.resolve(await original(made.id, ["GHJKMN"], T0 + 20));
    await change;
    expect(storedState(made.room.ctx)).toMatchObject({
      code: "GHJKMN",
      players: [{ name: "Ala" }, { name: "Ola" }],
    });
    expect(field(made.ws.lastMessage(), "view")).toMatchObject({ code: "GHJKMN" });
  });

  it("a leader loses the lead while the list is asked", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    expect(second.ws.readyState).toBe(second.ws.OPEN);
    const gate = deferred<string | null>();
    const entered = deferred();
    const original = world.list.remote.replaceCode;
    world.list.remote.replaceCode = async (roomId, candidates, nowMs) => {
      entered.resolve();
      const fresh = await gate.promise;
      return fresh ?? original(roomId, candidates, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const change = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: true }));
    vi.setSystemTime(T0 + 30 + ROOM.LEADER_PASS_MS + 1_000);
    await made.room.room.alarm();
    const fresh = await original(made.id, ["GHJKMN"], T0 + 30);
    gate.resolve(fresh);
    await change;
    expect(fresh).toBe("GHJKMN");
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "notHost" });
    expect(await world.list.object.resolveCode(made.code, T0 + 1_000)).toBe(made.id);
    expect(await world.list.object.resolveCode("GHJKMN", T0 + 1_000)).toBeNull();
    expect(
      await world.list.object.claimRoom({
        roomId: "f".repeat(32),
        code: "GHJKMN",
        owner: "other",
        listed: null,
        nowMs: T0 + 1_000,
      }),
    ).toBe("taken");
  });

  it("a room made hidden while a report is on its way", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const { gate, entered } = gateFirstReport(world);
    vi.setSystemTime(T0 + 30);
    const leaving = second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "leave" }));
    await entered.promise;
    const hiding = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "hidden" }));
    await flush();
    gate.resolve(undefined);
    await Promise.all([leaving, hiding]);
    expect(field(made.ws.lastMessage(), "view")).toMatchObject({ access: "hidden" });
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
  });

  it("two reports finishing in the other order", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const gates: Deferred<void>[] = [];
    const original = world.list.remote.report;
    world.list.remote.report = async (report, nowMs) => {
      const gate = deferred();
      gates.push(gate);
      await gate.promise;
      return original(report, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const settings = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "settings", hillId: "own-16" }));
    await flush();
    expect(gates).toHaveLength(1);
    const leaving = second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "leave" }));
    await flush();
    expect(gates).toHaveLength(1);
    gates[0]?.resolve(undefined);
    await flush();
    expect(gates).toHaveLength(2);
    gates[1]?.resolve(undefined);
    await Promise.all([settings, leaving]);
    const list = await world.list.object.rooms(T0 + 40);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ hillId: "own-16", players: 1 });
  });

  it("a send that fails while the list is asked", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    second.ws.failSend = true;
    const { gate, entered } = gateFirstReport(world);
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0 + 30);
    const settings = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "settings", hillId: "own-16" }));
    await entered.promise;
    const joining = joinWorld(world, made.code, "C".repeat(43), "Ewa", T0 + 40, "203.0.113.9");
    await flush();
    gate.resolve(undefined);
    const third = await joining;
    await settings;
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(third.ws.readyState).toBe(third.ws.OPEN);
    expect(storedState(made.room.ctx)).toMatchObject({
      players: [{ name: "Ala" }, { name: "Ola", connected: false }, { name: "Ewa" }],
    });
    const meta = listMeta(world.list.ctx);
    const listed = meta["listed"];
    if (!Array.isArray(listed)) throw new TypeError("no listed rows");
    expect(listed).toHaveLength(1);
    const row: unknown = listed[0];
    expect(row).toMatchObject({ players: 3, connected: 2, hillId: "own-16" });
  });

  it("removes a reserved row when the leader loses the lead while listing a hidden room", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    const gate = deferred<boolean>();
    const entered = deferred();
    const original = world.list.remote.reserveListing;
    world.list.remote.reserveListing = async (row, nowMs) => {
      entered.resolve();
      const done = await gate.promise;
      return done ? original(row, nowMs) : false;
    };
    vi.setSystemTime(T0 + 30);
    const changing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await entered.promise;
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: true }));
    vi.setSystemTime(T0 + 30 + ROOM.LEADER_PASS_MS + 1_000);
    await made.room.room.alarm();
    gate.resolve(true);
    await changing;
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "notHost" });
    expect(await world.list.object.rooms(T0 + 1_000)).toEqual([]);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
  });

  it("keeps the access when hiding fails at the list", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const original = world.list.remote.removeListing;
    world.list.remote.removeListing = () => Promise.reject(new Error("list down"));
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "hidden" }));
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "failed" });
    world.list.remote.removeListing = original;
    spy.mockRestore();
    expect(storedState(made.room.ctx)).toMatchObject({ access: "open" });
    expect(await world.list.object.rooms(T0 + 40)).toHaveLength(1);
  });
});

describe("list work is paid before the list is asked", () => {
  it("charges an access change whose turn is refused when the same key replaces its connection", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const gate = deferred();
    const entered = deferred();
    const original = world.list.remote.reserveListing;
    world.list.remote.reserveListing = async (row, nowMs) => {
      entered.resolve();
      await gate.promise;
      return original(row, nowMs);
    };
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    const changing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await entered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    gate.resolve();
    await changing;
    await settle(made.room.ctx);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_ACCESS_ROWS);
    world.list.remote.reserveListing = original;
  });

  it("charges a new code whose turn is refused when the same key replaces its connection", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    const gate = deferred();
    const entered = deferred();
    const original = world.list.remote.replaceCode;
    world.list.remote.replaceCode = async (roomId, candidates, nowMs) => {
      entered.resolve();
      await gate.promise;
      return original(roomId, candidates, nowMs);
    };
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    const changing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    gate.resolve();
    await changing;
    expect(storedState(made.room.ctx)).toMatchObject({ code: made.code });
    expect(await world.list.object.resolveCode(made.code, T0 + 40)).toBe(made.id);
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_CODE_ROWS);
    world.list.remote.replaceCode = original;
  });

  it("charges a hiding whose turn is refused and puts the row back", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const gate = deferred();
    const entered = deferred();
    const original = world.list.remote.removeListing;
    world.list.remote.removeListing = async (roomId, nowMs) => {
      entered.resolve();
      await gate.promise;
      return original(roomId, nowMs);
    };
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    const hiding = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "hidden" }));
    await entered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    gate.resolve();
    await hiding;
    await settle(made.room.ctx);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "open" });
    expect((await world.list.object.rooms(T0 + 40)).map((row) => row.id)).toEqual([made.id]);
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_ACCESS_ROWS);
    world.list.remote.removeListing = original;
  });

  it("refuses an access change without rows for it and asks the list nothing", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const state = storedState(made.room.ctx);
    const meter = meterOf(made.room.ctx);
    const left = 2 * ROOM.LIST_ACCESS_ROWS + 2 + ROOM.DELETE_ROWS - 1;
    made.room.ctx.database
      .prepare("UPDATE room SET content = ? WHERE id = 1")
      .run(JSON.stringify({ ...state, meter: { ...meter, granted: meter.spent + left } }));
    let asked = 0;
    const original = world.list.remote.reserveListing;
    world.list.remote.reserveListing = async (row, nowMs) => {
      asked += 1;
      return original(row, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "failed" });
    expect(asked).toBe(0);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    world.list.remote.reserveListing = original;
  });

  it("does not charge the list work again in the turn after a successful access change", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await settle(made.room.ctx);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "open" });
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_ACCESS_ROWS);
  });
});

describe("a join granted across midnight", () => {
  it("stamps the top-up with the day of the grant and does not return it the next day", async () => {
    const dayMs = 86_400_000;
    const midnight = (Math.floor(T0 / dayMs) + 1) * dayMs;
    const start = midnight - 1_000;
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, start);
    const gate = deferred();
    const entered = deferred();
    const original = allowance.object.grant.bind(allowance.object);
    const spy = vi.spyOn(allowance.object, "grant").mockImplementation(async (network, rows, nowMs) => {
      entered.resolve(undefined);
      await gate.promise;
      return original(network, rows, nowMs);
    });
    const joining = connect(made.ctx, made.room, start + 500);
    await entered.promise;
    vi.setSystemTime(midnight + 500);
    gate.resolve(undefined);
    await joining;
    spy.mockRestore();
    const meter = meterOf(made.ctx);
    expect(meter.day).toBe(Math.floor(start / dayMs));
    expect(meter.granted).toBe(ROOM.MAKE_ROOM_ROWS + ROOM.TOP_UP_ROWS);
    const returns = vi.spyOn(allowance.object, "returnRows");
    vi.setSystemTime(start + ROOM.IDLE_ROOM_MS + 1_000);
    await made.room.alarm();
    expect(made.ctx.deleted).toBe(1);
    expect(returns).not.toHaveBeenCalled();
    returns.mockRestore();
  });
});

describe("code changes after a lost answer", () => {
  it("finds the active claim by room id and takes the claim's code", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const original = world.list.remote.replaceCode;
    let calls = 0;
    world.list.remote.replaceCode = async (roomId, candidates, nowMs) => {
      const code = await original(roomId, candidates, nowMs);
      if (calls++ === 0) throw new Error("lost answer");
      return code;
    };
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "failed" });
    expect(storedState(made.room.ctx)).toMatchObject({ code: made.code });
    const meta = listMeta(world.list.ctx);
    const listed = meta["codes"];
    if (!Array.isArray(listed)) throw new TypeError("no claims");
    const active = listed
      .filter(isRecord)
      .find((claim) => claim["roomId"] === made.id && claim["retiredUntilMs"] === null);
    const claimCode = String(field(active, "code"));
    expect(claimCode).not.toBe(made.code);
    world.list.remote.replaceCode = () => Promise.resolve(claimCode);
    vi.setSystemTime(T0 + 40);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    expect(storedState(made.room.ctx)).toMatchObject({ code: claimCode });
    expect(field(made.ws.lastMessage(), "view")).toMatchObject({ code: claimCode });
    world.list.remote.replaceCode = original;
    vi.setSystemTime(T0 + 50);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    const fresh = field(field(made.ws.lastMessage(), "view"), "code");
    expect(typeof fresh).toBe("string");
    expect(fresh).not.toBe(claimCode);
    expect(storedState(made.room.ctx)).toMatchObject({ code: fresh });
    expect(await world.list.object.resolveCode(String(fresh), T0 + 60)).toBe(made.id);
    spy.mockRestore();
  });
});

describe("undoing a show and reporting", () => {
  it("remembers a failed undo of a reservation and retries it with the next change", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const reserveGate = deferred();
    const reserveEntered = deferred();
    const reserveOriginal = world.list.remote.reserveListing;
    world.list.remote.reserveListing = async (row, nowMs) => {
      reserveEntered.resolve();
      await reserveGate.promise;
      return reserveOriginal(row, nowMs);
    };
    let removes = 0;
    const removeOriginal = world.list.remote.removeListing;
    world.list.remote.removeListing = async (roomId, nowMs) => {
      removes += 1;
      if (removes === 1) throw new Error("list down");
      return removeOriginal(roomId, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const showing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await reserveEntered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    reserveGate.resolve(undefined);
    await showing;
    expect(removes).toBe(1);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
    vi.setSystemTime(T0 + 40);
    await made.room.room.webSocketMessage(replacement, JSON.stringify({ type: "ready", ready: true }));
    expect(removes).toBe(2);
    expect(await world.list.object.rooms(T0 + 50)).toEqual([]);
    world.list.remote.reserveListing = reserveOriginal;
    world.list.remote.removeListing = removeOriginal;
    spy.mockRestore();
  });

  it("does not hold the next message while a report is on its way", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const gate = deferred();
    const entered = deferred();
    const original = world.list.remote.report;
    world.list.remote.report = async (row, nowMs) => {
      entered.resolve();
      await gate.promise;
      return original(row, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const first = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "settings", hillId: "own-16" }));
    await entered.promise;
    await first;
    const second = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "ready", ready: true }));
    await second;
    expect(storedState(made.room.ctx)).toMatchObject({ hillId: "own-16", players: [{ ready: true }] });
    gate.resolve(undefined);
    await settle(made.room.ctx);
    expect((await world.list.object.rooms(T0 + 40)).map((row) => row.hillId)).toEqual(["own-16"]);
    world.list.remote.report = original;
  });
});

describe("the room's own check of a list id", () => {
  it("refuses a list id directly when the room is not open", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "closed" }));
    const response = await made.room.room.fetch(
      new Request(`https://game.example/api/rooms/${made.id}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.1" },
      }),
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "notFound" });
  });

  it("refuses a list id when the room stops being open while the network is hashed", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const gate = deferred();
    const entered = deferred();
    const subtle = crypto.subtle;
    const realImport = subtle.importKey.bind(subtle);
    let first = true;
    const spy = vi.spyOn(subtle, "importKey").mockImplementation((...args) => {
      if (!first) return realImport(...args);
      first = false;
      entered.resolve(undefined);
      return gate.promise.then(() => realImport(...args));
    });
    vi.setSystemTime(T0 + 30);
    const joining = withUpgradeResponse(() =>
      made.room.room.fetch(
        new Request(`https://game.example/api/rooms/${made.id}`, {
          headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.8" },
        }),
      ),
    );
    await entered.promise;
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "closed" }));
    gate.resolve(undefined);
    const response = await joining;
    spy.mockRestore();
    expect(response.status).toBe(404);
  });
});
