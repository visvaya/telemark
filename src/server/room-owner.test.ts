import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { ROOM_CLOSE_CODES } from "./room-session";
import { installCloudflareGlobals, withUpgradeResponse } from "./test-support/cloudflare-workers";
import { KEY1, KEY2, T0, apiWorld, hello } from "./test-support/room-world";
import worker from "./worker";

const ORIGIN = "https://game.example";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const post = (world: ReturnType<typeof apiWorld>, key = KEY1, at = T0) => {
  vi.setSystemTime(at);
  return worker.fetch(
    new Request(`${ORIGIN}/api/rooms`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "CF-Connecting-IP": "203.0.113.7" },
    }),
    world.env,
  );
};

async function make(world: ReturnType<typeof apiWorld>, key = KEY1, at = T0) {
  const response = await post(world, key, at);
  const body = (await response.json()) as unknown;
  return { status: response.status, body, code: String(field(body, "code")), id: String(field(body, "id")) };
}

async function join(
  world: ReturnType<typeof apiWorld>,
  id: string,
  code: string,
  key: string,
  name: string,
  at: number,
) {
  vi.setSystemTime(at);
  const response = await withUpgradeResponse(() =>
    worker.fetch(
      new Request(`${ORIGIN}/api/rooms/${code}`, {
        headers: { Upgrade: "websocket", Origin: ORIGIN, "CF-Connecting-IP": "203.0.113.8" },
      }),
      world.env,
    ),
  );
  if (response.status !== 101) throw new Error(`join ${response.status}`);
  const room = world.rooms.get(id);
  if (room === undefined) throw new Error("no room");
  const ws = room.ctx.lastSocket();
  await hello(room.room, ws, key, name, at);
  return ws;
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

const claimOf = (world: ReturnType<typeof apiWorld>, roomId: string): Record<string, unknown> | null => {
  const row = world.list.ctx.database.prepare("SELECT content FROM list_meta WHERE id = 1").get();
  const content = field(row, "content");
  if (typeof content !== "string") return null;
  const parsed: unknown = JSON.parse(content);
  const codes = field(parsed, "codes");
  if (!Array.isArray(codes)) return null;
  for (const item of codes) {
    if (!isRecord(item)) continue;
    if (item["roomId"] !== roomId) continue;
    if (item["retiredUntilMs"] !== null) continue;
    return item;
  }
  return null;
};

describe("a room owner making another room", () => {
  it("ends the earlier room when the owner is alone and connected, closing their connection as ended", async () => {
    const world = apiWorld();
    const first = await make(world);
    const ws = await join(world, first.id, first.code, KEY1, "Ala", T0 + 10);
    const second = await make(world, KEY1, T0 + 20);
    expect(second.status).toBe(200);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(1);
    expect(world.rooms.get(first.id)?.ctx.getWebSockets().length ?? 0).toBe(1);
    expect(ws.closeCalls.at(-1)).toMatchObject({ code: ROOM_CLOSE_CODES.ended, reason: "ended" });
  });

  it("ends the earlier room when the owner is alone and lost there", async () => {
    const world = apiWorld();
    const first = await make(world);
    const ws = await join(world, first.id, first.code, KEY1, "Ala", T0 + 10);
    await world.rooms.get(first.id)?.room.webSocketClose(ws, 1000, "bye");
    ws.answerClose();
    const second = await make(world, KEY1, T0 + 20);
    expect(second.status).toBe(200);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(1);
  });

  it("ends the earlier room when the only other player there is lost", async () => {
    const world = apiWorld();
    const first = await make(world);
    const owner = await join(world, first.id, first.code, KEY1, "Ala", T0 + 10);
    const other = await join(world, first.id, first.code, KEY2, "Ola", T0 + 11);
    await world.rooms.get(first.id)?.room.webSocketClose(other, 1000, "bye");
    other.answerClose();
    const second = await make(world, KEY1, T0 + 20);
    expect(second.status).toBe(200);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(1);
    expect(owner.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.ended);
  });

  it("refuses with inRoom while another player is connected there", async () => {
    const world = apiWorld();
    const first = await make(world);
    await join(world, first.id, first.code, KEY1, "Ala", T0 + 10);
    await join(world, first.id, first.code, KEY2, "Ola", T0 + 11);
    const second = await make(world, KEY1, T0 + 20);
    expect(second.status).toBe(409);
    expect(second.body).toEqual({ error: "inRoom" });
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(0);
  });

  it("lets the maker make another after leaving while others stay, and the old claim has no owner", async () => {
    const world = apiWorld();
    const first = await make(world);
    const owner = await join(world, first.id, first.code, KEY1, "Ala", T0 + 10);
    await join(world, first.id, first.code, KEY2, "Ola", T0 + 11);
    vi.setSystemTime(T0 + 20);
    await world.rooms.get(first.id)?.room.webSocketMessage(owner, JSON.stringify({ type: "leave" }));
    await Promise.all(world.rooms.get(first.id)?.ctx.background.splice(0) ?? []);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(0);
    const claim = claimOf(world, first.id);
    expect(claim?.["owner"]).toBeNull();
    expect(claim?.["code"]).toBe(first.code);
    const second = await make(world, KEY1, T0 + 30);
    expect(second.status).toBe(200);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(0);
  });

  it.each(["remove", "ban"] as const)(
    "lets the maker make another after a %s while the room goes on",
    async (action) => {
      const world = apiWorld();
      const first = await make(world);
      await join(world, first.id, first.code, KEY1, "Ala", T0 + 10);
      const other = await join(world, first.id, first.code, KEY2, "Ola", T0 + 11);
      const room = world.rooms.get(first.id);
      if (room === undefined) throw new Error("no room");
      vi.setSystemTime(T0 + 20);
      await room.room.webSocketMessage(other, JSON.stringify({ type: "ready", ready: true }));
      vi.setSystemTime(T0 + 10 + ROOM.LEADER_PASS_MS);
      await room.room.alarm();
      vi.setSystemTime(T0 + 10 + ROOM.LEADER_PASS_MS + 10);
      const message = action === "ban" ? { type: action, id: "p1", network: false } : { type: action, id: "p1" };
      await room.room.webSocketMessage(other, JSON.stringify(message));
      await Promise.all(room.ctx.background.splice(0));
      expect(claimOf(world, first.id)?.["owner"]).toBeNull();
      const second = await make(world, KEY1, T0 + 10 + ROOM.LEADER_PASS_MS + 20);
      expect(second.status).toBe(200);
      expect(room.ctx.deleted).toBe(0);
    },
  );

  it("lets the maker make another when somebody else is there and the maker never joined", async () => {
    const world = apiWorld();
    const first = await make(world);
    await join(world, first.id, first.code, KEY2, "Ola", T0 + 11);
    const second = await make(world, KEY1, T0 + 20);
    expect(second.status).toBe(200);
    expect(world.rooms.get(first.id)?.ctx.deleted).toBe(0);
    expect(claimOf(world, first.id)?.["owner"]).toBeNull();
  });
});
