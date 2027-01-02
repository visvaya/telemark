import type { CpuLevelSetting } from "../../game/competition-common";
import { vi } from "vitest";

import { CHALLENGE_REVISION } from "../../challenge/challenge-rules";
import { field } from "../../game/field";
import { ROOM } from "../../multiplayer/room-rules";
import { ROOM_ALLOWANCE_NAME } from "../allowance-store";
import type { RemoteDay } from "../challenge-api";
import { ROOM_NETWORK_HEADER, type RemoteAllowance, type RemoteRoom } from "../room-api";
import { ROOM_LIST_NAME, type RemoteRoomList } from "../room-list-types";
import { RoomList } from "../room-list-object";
import worker, { MultiplayerRoom, RoomAllowance } from "../worker";
import {
  createFakeDurableObjectState,
  withUpgradeResponse,
  type FakeDurableObjectState,
  type FakeWebSocket,
} from "./cloudflare-workers";

export const T0 = 1_700_000_000_000;
export const CODE = "ACDEFG";
export const KEY1 = "A".repeat(43);
export const KEY2 = "B".repeat(43);
export const HILL = "own-15";

export const stored = (ctx: FakeDurableObjectState): unknown => {
  const row = ctx.database.prepare("SELECT content FROM room WHERE id = 1").get();
  const content = row === undefined ? undefined : field(row, "content");
  return typeof content === "string" ? (JSON.parse(content) as unknown) : null;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The stored room as a record, or null when there is none. */
export const storedRecord = (ctx: FakeDurableObjectState): Record<string, unknown> | null => {
  const value = stored(ctx);
  return isRecord(value) ? value : null;
};

export interface TestMeter {
  granted: number;
  spent: number;
  day: number;
}

/** The meter in the stored room. */
export const meterOf = (ctx: FakeDurableObjectState): TestMeter => {
  const meter = field(stored(ctx), "meter");
  const granted = field(meter, "granted");
  const spent = field(meter, "spent");
  const day = field(meter, "day");
  if (typeof granted !== "number" || typeof spent !== "number" || typeof day !== "number") {
    throw new TypeError("the room has no meter");
  }
  return { granted, spent, day };
};

interface TestList {
  readonly ctx: FakeDurableObjectState;
  readonly object: RoomList;
  readonly remote: RemoteRoomList;
  readonly grants: { network: string; rows: number; nowMs: number; outcome: string }[];
  /** Makes the next settle succeed and then throw as if its answer was lost; returns the restore. */
  readonly loseNextSettle: () => () => void;
}

export interface TestAllowance {
  readonly ctx: FakeDurableObjectState;
  readonly object: RoomAllowance;
  readonly remote: RemoteAllowance;
  readonly list: TestList;
  readonly env: {
    ROOM_ALLOWANCE: { getByName: (name: string) => RemoteAllowance };
    ROOM_LIST: { getByName: (name: string) => RemoteRoomList };
  };
  readonly grants: { network: string; rows: number; nowMs: number; outcome: string }[];
}

export function testAllowance(): TestAllowance {
  const ctx = createFakeDurableObjectState(ROOM_ALLOWANCE_NAME);
  const object = new RoomAllowance(ctx, {});
  const grants: TestAllowance["grants"] = [];
  const remote: RemoteAllowance = {
    grant: async (network, rows, nowMs) => {
      const granted = await object.grant(network, rows, nowMs);
      grants.push({ network, rows, nowMs, outcome: granted ? "granted" : "dayFull" });
      return granted;
    },
    returnRows: async (rows, day, nowMs) => {
      await object.returnRows(rows, day, nowMs);
    },
  };
  const allowanceEnv = { getByName: () => remote };
  const listCtx = createFakeDurableObjectState(ROOM_LIST_NAME);
  const listObject = new RoomList(listCtx, { ROOM_ALLOWANCE: allowanceEnv });
  let settleImpl: RemoteRoomList["settle"] = (want, nowMs) => listObject.settle(want, nowMs);
  const listRemote: RemoteRoomList = {
    settle: (want, nowMs) => settleImpl(want, nowMs),
    resolveCode: (code) => listObject.resolveCode(code),
    resolveOpen: (listId, nowMs) => listObject.resolveOpen(listId, nowMs),
    ownedBy: (owner) => listObject.ownedBy(owner),
    rooms: (nowMs) => listObject.rooms(nowMs),
  };
  const loseNextSettle = (): (() => void) => {
    const previous = settleImpl;
    let first = true;
    settleImpl = async (want, nowMs) => {
      const answer = await previous(want, nowMs);
      if (first) {
        first = false;
        throw new Error("lost answer");
      }
      return answer;
    };
    return () => {
      settleImpl = previous;
    };
  };
  const list: TestList = { ctx: listCtx, object: listObject, remote: listRemote, grants, loseNextSettle };
  const env = {
    ROOM_ALLOWANCE: allowanceEnv,
    ROOM_LIST: { getByName: () => listRemote },
  };
  return { ctx, object, remote, list, env, grants };
}

export const totalRows = (ctx: FakeDurableObjectState): number => ctx.rowsWritten;

/** Awaits every promise handed to the object's waitUntil, until none is left. */
export const settleBackground = async (ctx: { background: Promise<unknown>[] }): Promise<void> => {
  if (ctx.background.length === 0) return;
  await Promise.all(ctx.background.splice(0));
  return settleBackground(ctx);
};

export const grantedRows = (allowance: TestAllowance, from = 0): number =>
  allowance.grants
    .slice(from)
    .filter((grant) => grant.outcome === "granted")
    .reduce((sum, grant) => sum + grant.rows, 0);

export const testEnv = (allowance = testAllowance()) => allowance.env;

export function newRoom(ctx: FakeDurableObjectState, allowance = testAllowance()): MultiplayerRoom {
  return new MultiplayerRoom(ctx, allowance.env);
}

export function createRequest(
  ctx: FakeDurableObjectState,
  overrides: {
    code?: string;
    codes?: readonly string[];
    hillId?: string;
    access?: "hidden" | "closed" | "open";
    name?: string | null;
    places?: number;
    computerLevel?: CpuLevelSetting | null;
    nowMs?: number;
  } = {},
) {
  return {
    id: ctx.id.name ?? CODE,
    codes: overrides.codes ?? [overrides.code ?? CODE],
    hillId: overrides.hillId ?? HILL,
    access: overrides.access ?? ("hidden" as const),
    name: overrides.name ?? null,
    places: overrides.places ?? ROOM.DEFAULT_PLACES,
    computerLevel: overrides.computerLevel ?? null,
    nowMs: overrides.nowMs ?? T0,
  };
}

export async function openRoom(
  allowance = testAllowance(),
): Promise<{ ctx: FakeDurableObjectState; room: MultiplayerRoom }> {
  const ctx = createFakeDurableObjectState(CODE);
  const room = newRoom(ctx, allowance);
  const made = await room.create(createRequest(ctx));
  if (!made.ok) throw new Error("the test room was not created");
  return { ctx, room };
}

export async function connect(
  ctx: FakeDurableObjectState,
  room: MultiplayerRoom,
  atMs = Date.now(),
  code: unknown = storedRecord(ctx)?.["code"],
): Promise<FakeWebSocket> {
  vi.setSystemTime(atMs);
  const response = await withUpgradeResponse(() =>
    room.fetch(
      new Request(`https://game.example/api/rooms/${typeof code === "string" ? code : CODE}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.1" },
      }),
    ),
  );
  if (response.status !== 101) throw new Error(`the connection was refused: ${response.status}`);
  if (response.headers.get("Cache-Control") !== "no-store") throw new Error("the upgrade was cached");
  return ctx.lastSocket();
}

export const helloText = (key: string, name: string) =>
  JSON.stringify({ type: "hello", key, name, revision: CHALLENGE_REVISION, protocol: ROOM.PROTOCOL });

export async function hello(
  room: MultiplayerRoom,
  ws: FakeWebSocket,
  key: string,
  name: string,
  atMs = Date.now(),
): Promise<void> {
  vi.setSystemTime(atMs);
  await room.webSocketMessage(ws, helloText(key, name));
}

export async function joinPlayers(
  ctx: FakeDurableObjectState,
  room: MultiplayerRoom,
  count: number,
  index = 0,
): Promise<void> {
  if (index >= count) return;
  const ws = await connect(ctx, room, T0 + index);
  await hello(room, ws, `${"A".repeat(42)}${index}`, `P${index}`, T0 + index);
  await joinPlayers(ctx, room, count, index + 1);
}

export async function joinFirst(): Promise<{ ctx: FakeDurableObjectState; room: MultiplayerRoom; ws: FakeWebSocket }> {
  const { ctx, room } = await openRoom();
  const ws = await connect(ctx, room, T0);
  await hello(room, ws, KEY1, "Ala", T0);
  return { ctx, room, ws };
}

const rateLimitAllows = () => ({
  limit: (_options: { key: string }) => Promise.resolve({ success: true }),
});
const unusedDay = (): RemoteDay => {
  throw new Error("the challenge is not used here");
};

/** A worker environment with rooms kept in memory, the list and the allowance given. */
export function apiWorld(allowance = testAllowance()) {
  const rooms = new Map<string, { ctx: FakeDurableObjectState; room: MultiplayerRoom }>();
  const remoteRoom = (roomId: string): RemoteRoom => {
    let known = rooms.get(roomId);
    if (known === undefined) {
      const ctx = createFakeDurableObjectState(roomId);
      known = { ctx, room: newRoom(ctx, allowance) };
      rooms.set(roomId, known);
    }
    const made = known;
    return {
      create: (request) => made.room.create(request),
      fetch: (request: Request) => made.room.fetch(request),
      endIfEmpty: (owner, nowMs) => made.room.endIfEmpty(owner, nowMs),
    };
  };
  const env = {
    CHALLENGE_DAYS: { getByName: unusedDay },
    ROOMS: { getByName: remoteRoom },
    ROOM_LIST: allowance.env.ROOM_LIST,
    ROOM_ALLOWANCE: allowance.env.ROOM_ALLOWANCE,
    API_LIMIT: rateLimitAllows(),
    START_LIMIT: rateLimitAllows(),
    ROOM_LIMIT: rateLimitAllows(),
    JOIN_LIMIT: rateLimitAllows(),
    LIST_LIMIT: rateLimitAllows(),
  };
  return { env, rooms, allowance, list: allowance.list };
}

/** Makes a room through the Worker API at `atMs`, taking its making grant. */
export async function makeRoomByApi(allowance = testAllowance(), atMs = T0, body: Record<string, unknown> = {}) {
  const world = apiWorld(allowance);
  vi.setSystemTime(atMs);
  const headers: Record<string, string> = { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" };
  const init: RequestInit = { method: "POST", headers };
  if (Object.keys(body).length > 0) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  const response = await worker.fetch(new Request("https://game.example/api/rooms", init), world.env);
  if (response.status !== 200) throw new Error(`making a room gave ${response.status}`);
  const parsed = (await response.json()) as unknown;
  const code = field(parsed, "code");
  const id = field(parsed, "id");
  if (typeof code !== "string") throw new TypeError("the API gave no room code");
  const made = typeof id === "string" ? world.rooms.get(id) : [...world.rooms.values()][0];
  if (made === undefined) throw new Error("the API made no room object");
  return { ...world, code, id: typeof id === "string" ? id : (made.ctx.id.name ?? ""), ctx: made.ctx, room: made.room };
}
