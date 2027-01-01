import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM_CLOSE_CODES } from "./room-session";
import type { SettleWant } from "../multiplayer/room-list";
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

function gateNextSettle(world: ReturnType<typeof apiWorld>, matches: (want: SettleWant) => boolean = () => true) {
  const gate = deferred();
  const entered = deferred();
  const remote = world.list.remote;
  const original = remote.settle;
  let first = true;
  remote.settle = async (want, nowMs) => {
    if (first && matches(want)) {
      first = false;
      entered.resolve(undefined);
      await gate.promise;
    }
    return original(want, nowMs);
  };
  return {
    gate,
    entered,
    restore: () => {
      remote.settle = original;
    },
  };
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
  const original = remote.settle;
  let calls = 0;
  remote.settle = async (want, nowMs) => {
    if (want.kind === "gone") {
      calls += 1;
      entered.resolve(undefined);
      await gate.promise;
    }
    return original(want, nowMs);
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
    await settle(made.room.ctx);
    let claimed: string | null = null;
    const gate = deferred();
    const entered = deferred();
    const original = world.list.remote.settle;
    world.list.remote.settle = async (want, nowMs) => {
      const answer = await (async () => {
        if (want.kind === "live" && want.codes.length > 1 && claimed === null) {
          entered.resolve();
          await gate.promise;
        }
        return original(want, nowMs);
      })();
      if (want.kind === "live" && want.codes.length > 1 && claimed === null && answer.ok) {
        claimed = answer.code;
      }
      return answer;
    };
    vi.setSystemTime(T0 + 20);
    const change = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    expect(second.ws.readyState).toBe(second.ws.OPEN);
    gate.resolve();
    await change;
    await settle(made.room.ctx);
    world.list.remote.settle = original;
    expect(claimed).not.toBeNull();
    expect(claimed).not.toBe(made.code);
    expect(storedState(made.room.ctx)).toMatchObject({
      code: claimed,
      players: [{ name: "Ala" }, { name: "Ola" }],
    });
    expect(field(made.ws.lastMessage(), "view")).toMatchObject({ code: claimed });
  });

  it("a leader loses the lead while the list is asked", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    expect(second.ws.readyState).toBe(second.ws.OPEN);
    await settle(made.room.ctx);
    let claimed: string | null = null;
    const gate = deferred();
    const entered = deferred();
    const original = world.list.remote.settle;
    world.list.remote.settle = async (want, nowMs) => {
      if (want.kind === "live" && want.codes.length > 1 && claimed === null) {
        entered.resolve();
        await gate.promise;
      }
      const answer = await original(want, nowMs);
      if (want.kind === "live" && want.codes.length > 1 && claimed === null && answer.ok) {
        claimed = answer.code;
      }
      return answer;
    };
    vi.setSystemTime(T0 + 30);
    const change = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: true }));
    vi.setSystemTime(T0 + 30 + ROOM.LEADER_PASS_MS + 1_000);
    await made.room.room.alarm();
    gate.resolve();
    await change;
    await settle(made.room.ctx);
    world.list.remote.settle = original;
    expect(claimed).not.toBeNull();
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "notHost" });
    expect(await world.list.object.resolveCode(made.code)).toBe(made.id);
    // The code of a failed new code is retired but still names this living room.
    expect(await world.list.object.resolveCode(String(claimed))).toBe(made.id);
    expect(
      await world.list.object.settle(
        { kind: "live", roomId: "f".repeat(32), codes: [String(claimed)], owner: "other", listed: null },
        T0 + 1_000,
      ),
    ).toEqual({ ok: false, reason: "taken" });
  });

  it("a room made hidden while a report is on its way", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    await settle(made.room.ctx);
    const gate = gateNextSettle(world);
    vi.setSystemTime(T0 + 30);
    const leaving = second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "leave" }));
    await gate.entered.promise;
    const hiding = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "hidden" }));
    await flush();
    gate.gate.resolve(undefined);
    await Promise.all([leaving, hiding]);
    await settle(made.room.ctx);
    gate.restore();
    expect(field(made.ws.lastMessage(), "view")).toMatchObject({ access: "hidden" });
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
  });

  it("two reports finishing in the other order", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    await settle(made.room.ctx);
    const gates: Deferred<void>[] = [];
    const original = world.list.remote.settle;
    world.list.remote.settle = async (want, nowMs) => {
      const gate = deferred();
      gates.push(gate);
      await gate.promise;
      return original(want, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const settings = made.room.room.webSocketMessage(
      made.ws,
      JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false }),
    );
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
    await settle(made.room.ctx);
    world.list.remote.settle = original;
    const list = await world.list.object.rooms(T0 + 40);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ hillId: "own-16", players: 1 });
  });

  it("a send that fails while the list is asked", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    await settle(made.room.ctx);
    second.ws.failSend = true;
    const gate = gateNextSettle(world);
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0 + 30);
    const settings = made.room.room.webSocketMessage(
      made.ws,
      JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false }),
    );
    await gate.entered.promise;
    const joining = joinWorld(world, made.code, "C".repeat(43), "Ewa", T0 + 40, "203.0.113.9");
    await flush();
    gate.gate.resolve(undefined);
    const third = await joining;
    await settings;
    await settle(made.room.ctx);
    gate.restore();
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
    await settle(made.room.ctx);
    const gate = gateNextSettle(world, (want) => want.kind === "live" && want.listed !== null);
    vi.setSystemTime(T0 + 30);
    const changing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await gate.entered.promise;
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: true }));
    vi.setSystemTime(T0 + 30 + ROOM.LEADER_PASS_MS + 1_000);
    await made.room.room.alarm();
    gate.gate.resolve(undefined);
    await changing;
    await settle(made.room.ctx);
    gate.restore();
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "notHost" });
    expect(await world.list.object.rooms(T0 + 1_000)).toEqual([]);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
  });

  it("keeps the access when hiding fails at the list", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    await settle(made.room.ctx);
    const original = world.list.remote.settle;
    world.list.remote.settle = async (want, nowMs) => {
      if (want.kind === "live" && want.listed === null) return Promise.reject(new Error("list down"));
      return original(want, nowMs);
    };
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "hidden" }));
    await settle(made.room.ctx);
    world.list.remote.settle = original;
    spy.mockRestore();
    expect(storedState(made.room.ctx)).toMatchObject({ access: "open" });
    expect(await world.list.object.rooms(T0 + 40)).toHaveLength(1);
  });
});

describe("list work is paid before the list is asked", () => {
  it("charges an access change whose turn is refused when the same key replaces its connection", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    await settle(made.room.ctx);
    const gate = gateNextSettle(world, (want) => want.kind === "live" && want.listed !== null);
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    const changing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await gate.entered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    gate.gate.resolve();
    await changing;
    await settle(made.room.ctx);
    gate.restore();
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_ACCESS_ROWS);
  });

  it("charges a new code whose turn is refused when the same key replaces its connection", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    await settle(made.room.ctx);
    const gate = gateNextSettle(world, (want) => want.kind === "live" && want.codes.length > 1);
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    const changing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await gate.entered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    gate.gate.resolve();
    await changing;
    await settle(made.room.ctx);
    gate.restore();
    expect(storedState(made.room.ctx)).toMatchObject({ code: made.code });
    expect(await world.list.object.resolveCode(made.code)).toBe(made.id);
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_CODE_ROWS);
  });

  it("charges a hiding whose turn is refused and puts the row back", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    await settle(made.room.ctx);
    const gate = gateNextSettle(world, (want) => want.kind === "live" && want.listed === null);
    const before = meterOf(made.room.ctx).spent;
    const rowsBefore = made.room.ctx.rowsWritten;
    vi.setSystemTime(T0 + 30);
    const hiding = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "hidden" }));
    await gate.entered.promise;
    const replacement = await connect(made.room.ctx, made.room.room, T0 + 30);
    await hello(made.room.room, replacement, KEY1, "Ala", T0 + 30);
    gate.gate.resolve();
    await hiding;
    await settle(made.room.ctx);
    gate.restore();
    expect(storedState(made.room.ctx)).toMatchObject({ access: "open" });
    expect((await world.list.object.rooms(T0 + 40)).map((row) => row.id)).toEqual([made.id]);
    const roomRows = made.room.ctx.rowsWritten - rowsBefore;
    expect(meterOf(made.room.ctx).spent - before - roomRows).toBe(2 * ROOM.LIST_ACCESS_ROWS);
  });

  it("refuses an access change without rows for it and asks the list nothing", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    await settle(made.room.ctx);
    const state = storedState(made.room.ctx);
    const meter = meterOf(made.room.ctx);
    const left = 2 * ROOM.LIST_ACCESS_ROWS + 2 + ROOM.DELETE_ROWS - 1;
    made.room.ctx.database
      .prepare("UPDATE room SET content = ? WHERE id = 1")
      .run(JSON.stringify({ ...state, meter: { ...meter, granted: meter.spent + left } }));
    let asked = 0;
    const original = world.list.remote.settle;
    world.list.remote.settle = async (want, nowMs) => {
      asked += 1;
      return original(want, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await settle(made.room.ctx);
    world.list.remote.settle = original;
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "failed" });
    expect(asked).toBe(0);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
  });

  it("does not charge the list work again in the turn after a successful access change", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    await settle(made.room.ctx);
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
  it("keeps the code the room shows usable and retires it only when a new code takes over", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    await settle(made.room.ctx);
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const original = world.list.remote.settle;
    let first = true;
    world.list.remote.settle = async (want, nowMs) => {
      const answer = await original(want, nowMs);
      if (first && want.kind === "live" && want.codes.length > 1) {
        first = false;
        throw new Error("lost answer");
      }
      return answer;
    };
    vi.setSystemTime(T0 + 30);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await settle(made.room.ctx);
    world.list.remote.settle = original;
    expect(made.ws.lastMessage()).toMatchObject({ type: "refused", reason: "failed" });
    expect(storedState(made.room.ctx)).toMatchObject({ code: made.code });
    expect(await world.list.object.resolveCode(made.code)).toBe(made.id);
    vi.setSystemTime(T0 + 50);
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    const fresh = field(field(made.ws.lastMessage(), "view"), "code");
    expect(typeof fresh).toBe("string");
    expect(fresh).not.toBe(made.code);
    expect(storedState(made.room.ctx)).toMatchObject({ code: fresh });
    expect(await world.list.object.resolveCode(String(fresh))).toBe(made.id);
    // The old code is retired but still names the room for a player returning to it.
    expect(await world.list.object.resolveCode(made.code)).toBe(made.id);
    spy.mockRestore();
  });
});

describe("undoing a show and reporting", () => {
  it("remembers a failed reversal and retries it with the next change", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "hidden" });
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 20, "203.0.113.8");
    await settle(made.room.ctx);
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const openGate = deferred();
    const openEntered = deferred();
    const original = world.list.remote.settle;
    let reversals = 0;
    let allowReversal = false;
    world.list.remote.settle = async (want, nowMs) => {
      if (want.kind === "live" && want.listed !== null) {
        openEntered.resolve();
        await openGate.promise;
        return original(want, nowMs);
      }
      if (want.kind === "live" && want.listed === null && !allowReversal) {
        reversals += 1;
        throw new Error("list down");
      }
      return original(want, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const showing = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "access", access: "open" }));
    await openEntered.promise;
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: true }));
    vi.setSystemTime(T0 + 30 + ROOM.LEADER_PASS_MS + 1_000);
    await made.room.room.alarm();
    openGate.resolve();
    await showing;
    await settle(made.room.ctx);
    expect(reversals).toBeGreaterThan(0);
    expect(storedState(made.room.ctx)).toMatchObject({ access: "hidden" });
    expect((await world.list.object.rooms(T0 + 1_000)).map((row) => row.id)).toEqual([made.id]);
    allowReversal = true;
    vi.setSystemTime(T0 + 40 + ROOM.LEADER_PASS_MS + 1_000);
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: false }));
    await settle(made.room.ctx);
    expect(await world.list.object.rooms(T0 + 50 + ROOM.LEADER_PASS_MS + 1_000)).toEqual([]);
    world.list.remote.settle = original;
    spy.mockRestore();
  });

  it("does not hold the next message while a report is on its way", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "open" });
    await settle(made.room.ctx);
    const gate = gateNextSettle(world);
    vi.setSystemTime(T0 + 30);
    const first = made.room.room.webSocketMessage(
      made.ws,
      JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false }),
    );
    await gate.entered.promise;
    await made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "ready", ready: true }));
    expect(storedState(made.room.ctx)).toMatchObject({ hillIds: ["own-16"], players: [{ ready: true }] });
    gate.gate.resolve(undefined);
    await first;
    await settle(made.room.ctx);
    gate.restore();
    expect((await world.list.object.rooms(T0 + 40)).map((row) => row.hillId)).toEqual(["own-16"]);
  });
});

describe("the room's own check of a code", () => {
  it("refuses a new player whose code was changed before their hello, but not one who was in the room", async () => {
    const world = apiWorld();
    const made = await makeAndJoin(world, { access: "closed" });
    const { ctx, room } = made.room;
    const late = await connect(ctx, room, T0 + 30);
    const again = await connect(ctx, room, T0 + 31);
    await room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await hello(room, late, KEY2, "Ola", T0 + 40);
    expect(late.sent.map((text) => JSON.parse(text) as unknown)).toContainEqual({
      type: "refused",
      reason: "notFound",
    });
    expect(storedRecord(ctx)?.["players"]).toHaveLength(1);
    await hello(room, again, KEY1, "Ala", T0 + 41);
    // A player of the room is told the code of today and joins again by it.
    expect(field(field(again.messages().at(-1), "view"), "code")).toBe(storedRecord(ctx)?.["code"]);
    expect(again.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(made.ws.closeCalls).toEqual([]);
    const next = await connect(ctx, room, T0 + 50);
    await hello(room, next, KEY2, "Ola", T0 + 50);
    expect(storedRecord(ctx)?.["players"]).toHaveLength(2);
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
