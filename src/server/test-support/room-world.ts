import { vi } from "vitest";

import { CHALLENGE_REVISION } from "../../challenge/challenge-rules";
import { field } from "../../game/field";
import { ROOM } from "../../multiplayer/room-rules";
import { ROOM_ALLOWANCE_NAME } from "../allowance-store";
import { ROOM_NETWORK_HEADER, type RemoteAllowance } from "../room-api";
import { MultiplayerRoom, RoomAllowance } from "../worker";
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

export interface TestAllowance {
  readonly ctx: FakeDurableObjectState;
  readonly object: RoomAllowance;
  readonly remote: RemoteAllowance;
  readonly env: { ROOM_ALLOWANCE: { getByName: (name: string) => RemoteAllowance } };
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
  };
  return { ctx, object, remote, env: { ROOM_ALLOWANCE: { getByName: () => remote } }, grants };
}

export const totalRows = (ctx: FakeDurableObjectState): number => ctx.rowsWritten + ctx.setAlarms.length;

export const grantedRows = (allowance: TestAllowance, from = 0): number =>
  allowance.grants
    .slice(from)
    .filter((grant) => grant.outcome === "granted")
    .reduce((sum, grant) => sum + grant.rows, 0);

export const testEnv = (allowance = testAllowance()) => allowance.env;

export function newRoom(ctx: FakeDurableObjectState, allowance = testAllowance()): MultiplayerRoom {
  return new MultiplayerRoom(ctx, allowance.env);
}

export async function openRoom(
  allowance = testAllowance(),
): Promise<{ ctx: FakeDurableObjectState; room: MultiplayerRoom }> {
  const ctx = createFakeDurableObjectState(CODE);
  const room = newRoom(ctx, allowance);
  if (!(await room.create(HILL, T0))) throw new Error("the test room was not created");
  return { ctx, room };
}

export async function connect(
  ctx: FakeDurableObjectState,
  room: MultiplayerRoom,
  atMs = Date.now(),
): Promise<FakeWebSocket> {
  vi.setSystemTime(atMs);
  const response = await withUpgradeResponse(() =>
    room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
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
