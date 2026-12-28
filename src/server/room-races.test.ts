import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { ROOM_NETWORK_HEADER } from "./room-api";
import {
  installCloudflareGlobals,
  withUpgradeResponse,
  type FakeDurableObjectState,
} from "./test-support/cloudflare-workers";
import { KEY1, KEY2, T0, apiWorld, hello, storedRecord } from "./test-support/room-world";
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
    world.list.remote.replaceCode = async (roomId, oldCode, candidates, nowMs) => {
      entered.resolve();
      const fresh = await gate.promise;
      return fresh ?? original(roomId, oldCode, candidates, nowMs);
    };
    vi.setSystemTime(T0 + 20);
    const change = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    const second = await joinWorld(world, made.code, KEY2, "Ola", T0 + 30, "203.0.113.8");
    expect(second.ws.readyState).toBe(second.ws.OPEN);
    gate.resolve(await original(made.id, made.code, ["GHJKMN"], T0 + 20));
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
    world.list.remote.replaceCode = async (roomId, oldCode, candidates, nowMs) => {
      entered.resolve();
      const fresh = await gate.promise;
      return fresh ?? original(roomId, oldCode, candidates, nowMs);
    };
    vi.setSystemTime(T0 + 30);
    const change = made.room.room.webSocketMessage(made.ws, JSON.stringify({ type: "newCode" }));
    await entered.promise;
    await second.room.room.webSocketMessage(second.ws, JSON.stringify({ type: "ready", ready: true }));
    vi.setSystemTime(T0 + 30 + ROOM.LEADER_PASS_MS + 1_000);
    await made.room.room.alarm();
    const fresh = await original(made.id, made.code, ["GHJKMN"], T0 + 30);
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
