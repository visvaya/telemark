import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { encodeInputs } from "../storage/input-codec";
import { ROOM_ALLOWANCE_NAME } from "./allowance-store";
import { ROOM_NETWORK_HEADER } from "./room-api";
import { ROOM_CLOSE_CODES } from "./room-session";
import {
  createFakeDurableObjectState,
  installCloudflareGlobals,
  withUpgradeResponse,
} from "./test-support/cloudflare-workers";
import {
  CODE,
  HILL,
  KEY1,
  KEY2,
  T0,
  apiWorld as apiEnv,
  connect,
  hello,
  joinFirst,
  joinPlayers,
  makeRoomByApi,
  newRoom,
  openRoom,
  meterOf,
  stored,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import { isLobbyChange } from "./room-connections";
import worker, { MultiplayerRoom, RoomAllowance } from "./worker";
import type { RoomEvent } from "../multiplayer/room";
import { newRoom as pureRoom } from "../multiplayer/test-support/room-fixtures";

const DAY_MS = 86_400_000;

async function sequence(count: number, action: (index: number) => Promise<void> | void, index = 0): Promise<void> {
  if (index >= count) return;
  await action(index);
  await sequence(count, action, index + 1);
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the allowance object", () => {
  it("clears after the UTC day and retries a failed clear ever later, up to 6 hours", async () => {
    const { ctx, object } = testAllowance();
    const day = 20_000 * DAY_MS;
    expect(await object.grant("203.0.113.7", 100, day)).toBe(true);
    const end = day + DAY_MS;
    expect(ctx.alarmMs).not.toBeNull();
    expect(ctx.alarmMs).toBeGreaterThan(end);
    expect(ctx.alarmMs).toBeLessThan(end + 60_000);
    const count = (table: string): number =>
      Number(
        (ctx.database.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as Record<string, unknown> | undefined)?.[
          "n"
        ] ?? 0,
      );
    vi.setSystemTime(end - 1_000);
    await object.alarm();
    expect(count("allowance_day")).toBe(1);
    expect(ctx.alarmMs).toBeGreaterThan(end);
    const realExec = ctx.storage.sql.exec;
    const failing = vi.spyOn(ctx.storage.sql, "exec").mockImplementation((query, ...params) => {
      if (query.startsWith("DELETE")) throw new Error("no delete");
      return realExec(query, ...params);
    });
    let now = end + 1_000;
    const waits: number[] = [];
    const attempt = async (attemptIndex: number): Promise<void> => {
      if (attemptIndex >= 10) return;
      vi.setSystemTime(now);
      await expect(object.alarm()).rejects.toThrow("no delete");
      const next = ctx.alarmMs ?? now;
      waits.push(next - now);
      now = next;
      return attempt(attemptIndex + 1);
    };
    await attempt(0);
    expect(waits.slice(0, 3)).toEqual([60_000, 120_000, 240_000]);
    expect(Math.max(...waits)).toBe(6 * 60 * 60_000);
    expect(count("allowance_day")).toBe(1);
    failing.mockRestore();
    vi.setSystemTime(ctx.alarmMs ?? now);
    await object.alarm();
    expect(count("allowance_day")).toBe(0);
    expect(count("allowance_network")).toBe(0);
  });
});

describe("the limits of the room server", () => {
  it("answers dayFull for a refused make and failed for a broken allowance, without drawing a code", async () => {
    const allowance = testAllowance();
    const world = apiEnv(allowance);
    vi.setSystemTime(T0);
    const grant = vi.spyOn(allowance.object, "grant").mockResolvedValueOnce(false);
    const refused = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
      }),
      world.env,
    );
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: "dayFull" });
    expect(world.rooms.size).toBe(0);
    grant.mockRejectedValueOnce(new Error("the allowance stopped"));
    const broken = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
      }),
      world.env,
    );
    expect(broken.status).toBe(500);
    expect(await broken.json()).toEqual({ error: "failed" });
    expect(world.rooms.size).toBe(0);
    grant.mockRestore();
  });

  it("takes a grant for making a room before a code is drawn, and takes none on a wrong input", async () => {
    const allowance = testAllowance();
    const world = apiEnv(allowance);
    vi.setSystemTime(T0);
    const badHill = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${KEY1}`,
          "Content-Type": "application/json",
          "CF-Connecting-IP": "203.0.113.7",
        },
        body: JSON.stringify({ hillId: "x".repeat(64) }),
      }),
      world.env,
    );
    expect(badHill.status).toBe(422);
    expect(allowance.grants).toEqual([]);
    const made = await makeRoomByApi(allowance);
    expect(made.code).toMatch(/^[34679ACDEFGHJKMNPQRTUVWXY]{6}$/);
    expect(allowance.grants).toEqual([
      { network: "203.0.113.7", rows: ROOM.MAKE_ROOM_ROWS, nowMs: T0, outcome: "granted" },
    ]);
  });

  it("leaves other networks able to make, list and hide rooms when one network uses all its rows", async () => {
    const allowance = testAllowance();
    const world = apiEnv(allowance);
    vi.setSystemTime(T0);
    expect(await allowance.object.grant("203.0.113.1", ROOM.MAX_NETWORK_ROWS_PER_DAY, T0)).toBe(true);
    expect(await allowance.object.grant("203.0.113.1", 1, T0)).toBe(false);
    const made = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${KEY1}`,
          "CF-Connecting-IP": "203.0.113.8",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access: "open" }),
      }),
      world.env,
    );
    expect(made.status).toBe(200);
    const body: unknown = await made.json();
    const code = String(field(body, "code"));
    const id = String(field(body, "id"));
    vi.setSystemTime(T0 + 10);
    const joined = await withUpgradeResponse(() =>
      worker.fetch(
        new Request(`https://game.example/api/rooms/${code}`, {
          headers: {
            Upgrade: "websocket",
            Origin: "https://game.example",
            "CF-Connecting-IP": "203.0.113.8",
          },
        }),
        world.env,
      ),
    );
    expect(joined.status).toBe(101);
    const room = world.rooms.get(id);
    if (room === undefined) throw new Error("no room");
    const ws = room.ctx.lastSocket();
    await hello(room.room, ws, KEY1, "Ala", T0 + 10);
    vi.setSystemTime(T0 + 20);
    const listed = await worker.fetch(
      new Request("https://game.example/api/rooms", { headers: { "CF-Connecting-IP": "203.0.113.9" } }),
      world.env,
    );
    expect(await listed.json()).toMatchObject({ rooms: [{ id, players: 1 }] });
    vi.setSystemTime(T0 + 30);
    await room.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "hidden" }));
    expect(await world.list.object.rooms(T0 + 40)).toEqual([]);
    expect(allowance.grants.every((grant) => grant.network !== "room-list")).toBe(true);
    expect(allowance.grants.every((grant) => grant.network !== "203.0.113.1")).toBe(true);
  });

  it("counts a client's forged x-telemark-network header under its real network, with no socket tags or stored address", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance);
    vi.setSystemTime(T0 + 1000);
    const joinsAt = allowance.grants.length;
    const response = await withUpgradeResponse(() =>
      worker.fetch(
        new Request(`https://game.example/api/rooms/${made.code}`, {
          headers: {
            Upgrade: "websocket",
            Origin: "https://game.example",
            "CF-Connecting-IP": "203.0.113.8",
            [ROOM_NETWORK_HEADER]: "198.51.100.99",
          },
        }),
        made.env,
      ),
    );
    expect(response.status).toBe(101);
    expect(allowance.grants.slice(joinsAt).map((grant) => grant.network)).toEqual(["203.0.113.8"]);
    const ws = made.ctx.lastSocket();
    expect(made.ctx.getTags(ws)).toEqual([]);
    const content = JSON.stringify(stored(made.ctx));
    expect(content).not.toContain("203.0.113.8");
    expect(content).not.toContain("198.51.100.99");
  });

  it("counts an IPv6 allowance under /48 while its rate limit stays on /64", async () => {
    const allowance = testAllowance();
    const world = apiEnv(allowance);
    vi.setSystemTime(T0);
    const made = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "2001:db8:1:2::1" },
      }),
      world.env,
    );
    expect(made.status).toBe(200);
    expect(allowance.grants.map((grant) => grant.network)).toEqual(["2001:db8:1"]);
  });

  it("takes no grant for a wrong code or a full room", async () => {
    const allowance = testAllowance();
    const missingCtx = createFakeDurableObjectState("GHJKMN");
    const missing = newRoom(missingCtx, allowance);
    const wrong = await missing.fetch(
      new Request("https://game.example/api/rooms/GHJKMN", {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.7" },
      }),
    );
    expect(wrong.status).toBe(404);
    expect(allowance.grants).toEqual([]);

    const { ctx, room } = await openRoom(allowance);
    await joinPlayers(ctx, room, ROOM.DEFAULT_PLACES);
    await sequence(ROOM.DEFAULT_PLACES, async (i) => {
      await connect(ctx, room, T0 + 100 + i);
    });
    const before = allowance.grants.length;
    const full = await room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.7" },
      }),
    );
    expect(full.status).toBe(429);
    expect(allowance.grants).toHaveLength(before);
  });

  it("refuses a join with failed when the allowance throws or the network header is missing or empty", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const before = stored(ctx);
    const rowsBefore = ctx.rowsWritten;
    const grant = vi.spyOn(allowance.object, "grant").mockRejectedValue(new Error("the allowance stopped"));
    const failed = await room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.7" },
      }),
    );
    grant.mockRestore();
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: "failed" });
    expect(ctx.getWebSockets()).toEqual([]);
    expect(stored(ctx)).toEqual(before);
    expect(ctx.rowsWritten).toBe(rowsBefore);

    const headersList = [{ Upgrade: "websocket" }, { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "" }];
    const answers = await Promise.all(
      headersList.map(async (headers) => {
        const refused = await room.fetch(new Request(`https://game.example/api/rooms/${CODE}`, { headers }));
        const body: unknown = await refused.json();
        return { status: refused.status, body };
      }),
    );
    expect(answers).toEqual(headersList.map(() => ({ status: 500, body: { error: "failed" } })));
    expect(ctx.getWebSockets()).toEqual([]);
  });

  it("lets others play on when a joining connection's top-up is refused as dayFull", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const first = await connect(ctx, room, T0);
    await hello(room, first, KEY1, "Ala", T0);
    const second = await connect(ctx, room, T0 + 1);
    await hello(room, second, "B".repeat(43), "Ola", T0 + 1);
    vi.setSystemTime(T0 + 100);
    await room.webSocketMessage(first, JSON.stringify({ type: "start" }));
    const state = storedRecord(ctx);
    if (state === null) throw new Error("no room to patch");
    const meter = meterOf(ctx);
    const next = { ...state, meter: { ...meter, spent: meter.granted - 10 } };
    ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(next));
    const grant = vi.spyOn(allowance.object, "grant").mockResolvedValue(false);
    const refused = await room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.7" },
      }),
    );
    grant.mockRestore();
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({ error: "dayFull" });
    expect(ctx.getWebSockets()).toHaveLength(2);
    const view = field(first.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    if (typeof seed !== "number" || typeof startsAtMs !== "number") throw new TypeError("no round started");
    const { inputs, logic } = pilotJump(HILL, seed, 1);
    vi.setSystemTime(startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
    await room.webSocketMessage(first, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
    expect(second.closeCalls).toEqual([]);
    expect(stored(ctx)).toMatchObject({
      phase: "round",
      players: [{ name: "Ala", jumps: [{ inputs: encodeInputs(inputs) }, null] }, { name: "Ola" }],
    });
  });

  it("keeps what another player did while the alarm of a renewed connection was being set", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    const state = storedRecord(ctx);
    const { granted } = meterOf(ctx);
    const meter = { ...meterOf(ctx), spent: granted - ROOM.LOW_ROWS };
    const low = { ...state, meter, alarmAtMs: T0 + DAY_MS };
    ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(low));
    const gate = Promise.withResolvers<undefined>();
    vi.spyOn(ctx.storage, "setAlarm").mockImplementation(() => gate.promise);

    const settings = room.webSocketMessage(
      host,
      JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false }),
    );
    const ready = room.webSocketMessage(guest, JSON.stringify({ type: "ready", ready: true }));
    gate.resolve(undefined);
    await Promise.all([settings, ready]);

    expect(host.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(stored(ctx)).toMatchObject({
      hillIds: ["own-16"],
      players: [
        { name: "Ala", connected: false },
        { name: "Ola", ready: true },
      ],
    });
  });

  it("reads the same rows for grants and refusals with 1 and with 5,000 networks", async () => {
    const accepted: number[] = [];
    await sequence(2, async (which) => {
      const count = which === 0 ? 1 : 5000;
      const ctx = createFakeDurableObjectState(ROOM_ALLOWANCE_NAME);
      const allowance = new RoomAllowance(ctx, {});
      const day = 20_000 * DAY_MS;
      await allowance.grant("198.51.100.1", 1, day);
      const insert = ctx.database.prepare("INSERT INTO allowance_network (network, rows) VALUES (?, ?)");
      for (let i = 2; i <= count; i++) insert.run(`seeded-${i}`, 0);
      ctx.database.prepare("UPDATE allowance_day SET networks = ?, total = 1000 WHERE id = 1").run(count);

      let read = ctx.rowsRead;
      expect(await allowance.grant("203.0.113.9", 10, day)).toBe(true);
      accepted.push(ctx.rowsRead - read);

      ctx.database.prepare("UPDATE allowance_day SET total = ? WHERE id = 1").run(ROOM.MAX_ROWS_PER_DAY);
      read = ctx.rowsRead;
      const writes = ctx.rowsWritten;
      expect(await allowance.grant("203.0.113.10", 1, day)).toBe(false);
      expect(ctx.rowsRead - read).toBe(1);
      expect(ctx.rowsWritten).toBe(writes);
    });
    expect(accepted).toHaveLength(2);
    expect(accepted[0]).toBe(accepted[1]);
  });
});

describe("the limits on a leader's changes", () => {
  it("counts access, newCode, remove, ban and unban as lobby changes too", () => {
    const state = pureRoom(T0);
    const next = { ...state, name: "Changed" };
    const events: RoomEvent[] = [
      { type: "access", player: "p", access: "closed" },
      { type: "newCode", player: "p", code: "GHJKMN" },
      { type: "remove", player: "p", id: "p1" },
      { type: "ban", player: "p", id: "p1" },
      { type: "unban", player: "p", id: "p1" },
    ];
    for (const event of events) expect(isLobbyChange(state, event, next)).toBe(true);
  });

  it("accepts five access or newCode messages in ten minutes, then refuses tooOften before the list is asked", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    await Promise.all(made.ctx.background.splice(0));
    let asks = 0;
    const original = allowance.list.remote.settle;
    allowance.list.remote.settle = async (want, nowMs) => {
      if (want.kind === "live" && want.codes.length > 1) asks += 1;
      return original(want, nowMs);
    };
    await sequence(ROOM.LIST_CHANGE_LIMIT, async (i) => {
      vi.setSystemTime(T0 + 100 + i);
      await made.room.webSocketMessage(ws, JSON.stringify({ type: "newCode" }));
    });
    expect(asks).toBe(ROOM.LIST_CHANGE_LIMIT);
    const lastCode = field(storedRecord(made.ctx), "code");
    const restarted = new MultiplayerRoom(made.ctx.restart(true), made.env);
    vi.setSystemTime(T0 + 200);
    await restarted.webSocketMessage(ws, JSON.stringify({ type: "newCode" }));
    expect(ws.lastMessage()).toMatchObject({ type: "refused", reason: "tooOften" });
    expect(asks).toBe(ROOM.LIST_CHANGE_LIMIT);
    expect(field(storedRecord(made.ctx), "code")).toBe(lastCode);
    vi.setSystemTime(T0 + 100 + ROOM.LIST_CHANGE_WINDOW_MS + 10);
    await restarted.webSocketMessage(ws, JSON.stringify({ type: "newCode" }));
    expect(asks).toBe(ROOM.LIST_CHANGE_LIMIT + 1);
    expect(field(storedRecord(made.ctx), "code")).not.toBe(lastCode);
    allowance.list.remote.settle = original;
  });
  it("refuses a sixth access message as tooOften before the list is asked", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    await Promise.all(made.ctx.background.splice(0));
    let asks = 0;
    const original = allowance.list.remote.settle;
    allowance.list.remote.settle = async (want, nowMs) => {
      asks += 1;
      return original(want, nowMs);
    };
    const targets = ["closed", "hidden", "closed", "hidden", "closed"] as const;
    await sequence(ROOM.LIST_CHANGE_LIMIT, async (i) => {
      vi.setSystemTime(T0 + 100 + i);
      await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: targets[i] ?? "closed" }));
    });
    expect(asks).toBe(ROOM.LIST_CHANGE_LIMIT);
    const lastAccess = field(storedRecord(made.ctx), "access");
    vi.setSystemTime(T0 + 200);
    await made.room.webSocketMessage(ws, JSON.stringify({ type: "access", access: "hidden" }));
    await Promise.all(made.ctx.background.splice(0));
    expect(ws.lastMessage()).toMatchObject({ type: "refused", reason: "tooOften" });
    expect(asks).toBe(ROOM.LIST_CHANGE_LIMIT);
    expect(field(storedRecord(made.ctx), "access")).toBe(lastAccess);
    allowance.list.remote.settle = original;
  });
});
