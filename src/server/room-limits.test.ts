import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { encodeInputs } from "../storage/input-codec";
import type { RemoteDay } from "./challenge-api";
import { ROOM_CLOSE_CODES, readSession } from "./room-session";
import { ROOM_NETWORK_HEADER } from "./room-api";
import {
  createFakeDurableObjectState,
  installCloudflareGlobals,
  withUpgradeResponse,
  type FakeDurableObjectState,
  type FakeWebSocket,
} from "./test-support/cloudflare-workers";
import {
  CODE,
  HILL,
  KEY1,
  KEY2,
  T0,
  connect,
  grantedRows,
  hello,
  helloText,
  joinFirst,
  joinPlayers,
  newRoom,
  openRoom,
  stored,
  testAllowance,
  totalRows,
  type TestAllowance,
} from "./test-support/room-world";
import worker, { type MultiplayerRoom } from "./worker";

const noop = (): void => undefined;

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = noop;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function inOrder<T>(
  items: readonly T[],
  action: (item: T, index: number) => Promise<void> | void,
  index = 0,
): Promise<void> {
  if (index >= items.length) return;
  const item = items[index];
  if (item === undefined) return;
  await action(item, index);
  await inOrder(items, action, index + 1);
}

async function joinUntilFull(
  world: { ctx: FakeDurableObjectState; room: MultiplayerRoom },
  network: string,
  index: number,
  roundStart: number,
  refusals: { status: number; body: unknown }[],
): Promise<void> {
  const response = await withUpgradeResponse(() =>
    world.room.fetch(
      new Request(`https://game.example/api/rooms/${String(index)}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: network },
      }),
    ),
  );
  if (response.status !== 101) {
    refusals.push({ status: response.status, body: (await response.json()) as unknown });
    return;
  }
  const ws = world.ctx.lastSocket();
  vi.setSystemTime(roundStart);
  await hello(
    world.room,
    ws,
    `${String(index)}${String(world.ctx.sockets.length).padStart(42, "A")}`,
    "Ala",
    roundStart,
  );
  await inOrder(
    Array.from({ length: 10 }, (_value, talk) => talk),
    async (talk) => {
      await world.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: talk % 2 === 0 }));
    },
  );
  await world.room.webSocketMessage(ws, JSON.stringify({ type: "leave" }));
  await world.room.webSocketClose(ws, 1000, "bye");
  ws.answerClose();
  await joinUntilFull(world, network, index, roundStart, refusals);
}

const rateLimit = (success = true) => ({
  limit: (_options: { key: string }) => Promise.resolve({ success }),
});

const unusedDay = (): RemoteDay => {
  throw new Error("the challenge is not used here");
};

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the allowance object", () => {
  it("sets one alarm just after the UTC day's end, clears key and rows, and retries a failed clear", async () => {
    const { ctx, object } = testAllowance();
    const day = 20_000 * 86_400_000;
    expect(await object.grant("203.0.113.7", 100, day)).toBe(true);
    const end = day + 86_400_000;
    expect(ctx.alarmMs).not.toBeNull();
    expect(ctx.alarmMs).toBeGreaterThan(end);
    expect(ctx.alarmMs).toBeLessThan(end + 60_000);
    const row = (table: string): number =>
      Number(
        (ctx.database.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as Record<string, unknown> | undefined)?.[
          "n"
        ] ?? 0,
      );
    expect(row("allowance_day")).toBe(1);
    expect(row("allowance_network")).toBe(1);

    vi.setSystemTime(end - 1_000);
    await object.alarm();
    expect(row("allowance_day")).toBe(1);
    expect(ctx.alarmMs).toBeGreaterThan(end);

    const realExec = ctx.storage.sql.exec;
    const failing = vi.spyOn(ctx.storage.sql, "exec").mockImplementation((query, ...params) => {
      if (query.startsWith("DELETE")) throw new Error("no delete");
      return realExec(query, ...params);
    });
    vi.setSystemTime(end + 1_000);
    await expect(object.alarm()).rejects.toThrow("no delete");
    expect(row("allowance_day")).toBe(1);
    expect(row("allowance_network")).toBe(1);
    expect(ctx.alarmMs).toBeGreaterThan(end + 1_000);
    failing.mockRestore();
    vi.setSystemTime(ctx.alarmMs ?? end + 1_000);
    await object.alarm();
    expect(row("allowance_day")).toBe(0);
    expect(row("allowance_network")).toBe(0);
  });
});

function apiEnv(allowance: TestAllowance) {
  const rooms = new Map<string, { ctx: FakeDurableObjectState; room: MultiplayerRoom }>();
  const env = {
    CHALLENGE_DAYS: { getByName: unusedDay },
    ROOMS: {
      getByName: (code: string) => {
        let known = rooms.get(code);
        if (known === undefined) {
          const ctx = createFakeDurableObjectState(code);
          known = { ctx, room: newRoom(ctx, allowance) };
          rooms.set(code, known);
        }
        return {
          create: (hillId: string, nowMs: number) => known.room.create(hillId, nowMs),
          fetch: (request: Request) => known.room.fetch(request),
        };
      },
    },
    ROOM_ALLOWANCE: allowance.env.ROOM_ALLOWANCE,
    API_LIMIT: rateLimit(),
    START_LIMIT: rateLimit(),
    ROOM_LIMIT: rateLimit(),
    JOIN_LIMIT: rateLimit(),
  };
  return { env, rooms };
}

async function makeRoomByApi(allowance: TestAllowance) {
  const world = apiEnv(allowance);
  vi.setSystemTime(T0);
  const response = await worker.fetch(
    new Request("https://game.example/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
    }),
    world.env,
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as unknown;
  const code = field(body, "code");
  if (typeof code !== "string") throw new TypeError("the API gave no room code");
  const made = world.rooms.get(code);
  if (made === undefined) throw new Error("the API made no room object");
  return { ...world, code, ctx: made.ctx, room: made.room };
}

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
    await joinPlayers(ctx, room, ROOM.MAX_PLAYERS);
    await Promise.all(
      Array.from({ length: ROOM.MAX_SOCKETS - ROOM.MAX_PLAYERS }, (_value, i) => connect(ctx, room, T0 + 100 + i)),
    );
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
    const rowsBefore = totalRows(ctx);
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
    expect(totalRows(ctx)).toBe(rowsBefore);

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

  it("keeps silent joins, hello then close, and making then deleting a room within their grants", async () => {
    const silentAllowance = testAllowance();
    const silentRoom = await openRoom(silentAllowance);
    let before = totalRows(silentRoom.ctx) + totalRows(silentAllowance.ctx);
    let grantsBefore = silentAllowance.grants.length;
    await connect(silentRoom.ctx, silentRoom.room, T0);
    expect(totalRows(silentRoom.ctx) + totalRows(silentAllowance.ctx) - before).toBeLessThanOrEqual(
      grantedRows(silentAllowance, grantsBefore),
    );

    const closeAllowance = testAllowance();
    const closeRoom = await openRoom(closeAllowance);
    before = totalRows(closeRoom.ctx) + totalRows(closeAllowance.ctx);
    grantsBefore = closeAllowance.grants.length;
    const ws = await connect(closeRoom.ctx, closeRoom.room, T0);
    await hello(closeRoom.room, ws, KEY1, "Ala", T0);
    vi.setSystemTime(T0 + 100);
    await closeRoom.room.webSocketClose(ws, 1000, "bye");
    expect(totalRows(closeRoom.ctx) + totalRows(closeAllowance.ctx) - before).toBeLessThanOrEqual(
      grantedRows(closeAllowance, grantsBefore),
    );

    const makeAllowance = testAllowance();
    const world = apiEnv(makeAllowance);
    vi.setSystemTime(T0);
    before = totalRows(makeAllowance.ctx);
    const response = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
      }),
      world.env,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as unknown;
    const made = world.rooms.get(String(field(body, "code")));
    if (made === undefined) throw new Error("the API made no room object");
    vi.setSystemTime(T0 + ROOM.IDLE_ROOM_MS);
    await made.room.alarm();
    expect(totalRows(makeAllowance.ctx) + totalRows(made.ctx) - before).toBeLessThanOrEqual(grantedRows(makeAllowance));
    expect(made.ctx.deleted).toBe(1);
  });

  it("keeps a contest and a rematch for 8 players within the grants, without renewing the leader", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance);
    const before = totalRows(made.ctx) + totalRows(allowance.ctx);
    const sockets: FakeWebSocket[] = [];
    const keys = Array.from({ length: ROOM.MAX_PLAYERS }, (_value, i) => `${"A".repeat(42)}${i}`);
    await inOrder(
      Array.from({ length: ROOM.MAX_PLAYERS }, (_value, i) => i),
      async (i) => {
        const ws = await connect(made.ctx, made.room, T0 + i);
        sockets.push(ws);
        await hello(made.room, ws, keys[i] ?? "", `P${i}`, T0 + i);
      },
    );
    const leader = sockets[0];
    if (leader === undefined) throw new Error("no leader");
    const playRound = async (round: number, atMs: number): Promise<void> => {
      vi.setSystemTime(atMs);
      await made.room.webSocketMessage(leader, JSON.stringify({ type: "start" }));
      const view = field(leader.lastMessage(), "view");
      const seed = field(view, "seed");
      const startsAtMs = field(view, "roundStartsAtMs");
      const hillId = field(view, "hillId");
      if (typeof seed !== "number" || typeof startsAtMs !== "number" || typeof hillId !== "string") {
        throw new TypeError(`the round did not start: ${JSON.stringify(leader.lastMessage())}`);
      }
      await inOrder(
        Array.from({ length: ROOM.MAX_PLAYERS }, (_value, i) => i),
        async (i) => {
          const { inputs, logic } = pilotJump(hillId, seed, i + 1);
          vi.setSystemTime(startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
          const jumper = sockets[i] ?? leader;
          const sentBefore = jumper.sent.length;
          await made.room.webSocketMessage(
            jumper,
            JSON.stringify({ type: "jump", round, inputs: encodeInputs(inputs) }),
          );
          if (jumper.sent.length === sentBefore) throw new Error(`jump ${i} round ${round} sent nothing`);
        },
      );
    };
    await playRound(1, T0 + 1000);
    await playRound(2, T0 + 2000);
    const finished = field(leader.lastMessage(), "view");
    expect(field(finished, "phase")).toBe("finished");
    vi.setSystemTime(T0 + 3000);
    await made.room.webSocketMessage(leader, JSON.stringify({ type: "rematch" }));
    expect(field(field(leader.lastMessage(), "view"), "phase")).toBe("lobby");
    // One more contest after the rematch still fits the leader's grant, measured just below.
    await playRound(1, T0 + 4000);
    await playRound(2, T0 + 5000);
    const leaderSession = readSession(leader.deserializeAttachment());
    if (leaderSession === null) throw new TypeError("the leader has no session");
    const leaderUsed = ROOM.CONNECTION_ROWS - leaderSession.rowsLeft;
    expect(leaderUsed).toBeGreaterThan(0);
    expect(leaderUsed).toBeLessThanOrEqual(ROOM.CONNECTION_ROWS);
    expect(ROOM.CONNECTION_ROWS - leaderUsed).toBeLessThanOrEqual(8);
    expect(totalRows(made.ctx) + totalRows(allowance.ctx) - before).toBeLessThanOrEqual(grantedRows(allowance));
    for (const ws of sockets) {
      expect(ws.closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.renew)).toBe(false);
    }
    expect(allowance.grants).toHaveLength(1 + ROOM.MAX_PLAYERS);
  });

  it("keeps all objects of rooms under 60,000 rows when networks join, talk and leave all day", async () => {
    const allowance = testAllowance();
    const networks = Array.from({ length: 5 }, (_value, i) => `198.51.100.${i + 1}`);
    const rooms = networks.map((_network, i) => {
      const ctx = createFakeDurableObjectState(["34679A", "CDEFGH", "JKMNPQ", "RTUVWX", "YACDEF"][i] ?? "GHJKMN");
      return { ctx, room: newRoom(ctx, allowance) };
    });
    const created = await Promise.all(rooms.map(({ room }) => room.create(HILL, T0)));
    expect(created).toEqual(rooms.map(() => true));
    const day = Math.floor(T0 / 86_400_000);
    const midnight = day * 86_400_000;
    vi.setSystemTime(midnight + 60_000);
    const roundStart = midnight + 60_000;
    const refusals: { status: number; body: unknown }[] = [];
    await inOrder(
      networks.map((network, index) => ({ network, index })),
      async ({ network, index }) => {
        const world = rooms[index];
        if (world === undefined) return;
        await joinUntilFull(world, network, index, roundStart, refusals);
      },
    );
    expect(refusals).toEqual(networks.map(() => ({ status: 503, body: { error: "dayFull" } })));
    const total = totalRows(allowance.ctx) + rooms.reduce((sum, { ctx }) => sum + totalRows(ctx), 0);
    expect(total).toBeLessThan(60_000);
    expect(allowance.ctx.database.prepare("SELECT COUNT(*) AS n FROM allowance_network").get()).toMatchObject({
      n: networks.length,
    });
  });

  it("keeps leave, ready and jump sent just before a close, also after a slow hello hash", async () => {
    const leaveRoom = await joinFirst();
    const leaver = await connect(leaveRoom.ctx, leaveRoom.room, T0 + 10);
    await hello(leaveRoom.room, leaver, KEY2, "Ola", T0 + 10);
    vi.setSystemTime(T0 + 20);
    const leaving = leaveRoom.room.webSocketMessage(leaver, JSON.stringify({ type: "leave" }));
    const closing = leaveRoom.room.webSocketClose(leaver, 1000, "bye");
    await Promise.all([leaving, closing]);
    expect(stored(leaveRoom.ctx)).toMatchObject({ players: [{ name: "Ala" }] });

    const readyRoom = await joinFirst();
    const readying = await connect(readyRoom.ctx, readyRoom.room, T0 + 10);
    await hello(readyRoom.room, readying, KEY2, "Ola", T0 + 10);
    vi.setSystemTime(T0 + 20);
    const ready = readyRoom.room.webSocketMessage(readying, JSON.stringify({ type: "ready", ready: true }));
    const closeAfterReady = readyRoom.room.webSocketClose(readying, 1000, "bye");
    await Promise.all([ready, closeAfterReady]);
    expect(stored(readyRoom.ctx)).toMatchObject({
      players: [{ name: "Ala" }, { name: "Ola", ready: true, connected: false }],
    });

    const { ctx, room, ws: host } = await joinFirst();
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    vi.setSystemTime(T0 + 1000);
    await room.webSocketMessage(host, JSON.stringify({ type: "start" }));
    const view = field(host.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    if (typeof seed !== "number" || typeof startsAtMs !== "number") throw new TypeError("the round did not start");
    const { inputs, logic } = pilotJump(HILL, seed, 1);
    const jumpAt = startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1;
    vi.setSystemTime(jumpAt);
    const jumping = room.webSocketMessage(
      host,
      JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }),
    );
    const closeAfterJump = room.webSocketClose(host, 1000, "bye");
    await Promise.all([jumping, closeAfterJump]);
    expect(stored(ctx)).toMatchObject({
      players: [{ name: "Ala", connected: false, jumps: [{ inputs: encodeInputs(inputs) }, null] }, { name: "Ola" }],
    });

    const slowed = await joinFirst();
    const second = await connect(slowed.ctx, slowed.room, T0 + 10);
    const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
    const gate = deferred();
    const digest = vi
      .spyOn(crypto.subtle, "digest")
      .mockImplementation((algorithm, data) => gate.promise.then(() => originalDigest(algorithm, data)));
    try {
      vi.setSystemTime(T0 + 20);
      const helloPromise = slowed.room.webSocketMessage(second, helloText(KEY2, "Ola"));
      const readyPromise = slowed.room.webSocketMessage(second, JSON.stringify({ type: "ready", ready: true }));
      const closePromise = slowed.room.webSocketClose(second, 1000, "bye");
      gate.resolve();
      await Promise.all([helloPromise, readyPromise, closePromise]);
    } finally {
      digest.mockRestore();
    }
    expect(stored(slowed.ctx)).toMatchObject({
      players: [{ name: "Ala" }, { name: "Ola", ready: true, connected: false }],
    });
  });

  it("closes a connection whose rows are used up with 4010 only after the round, counting the jump", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    vi.setSystemTime(T0 + 1000);
    await room.webSocketMessage(host, JSON.stringify({ type: "start" }));
    const view = field(host.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    if (typeof seed !== "number" || typeof startsAtMs !== "number") throw new TypeError("the round did not start");
    const session = readSession(host.deserializeAttachment());
    if (session === null) throw new TypeError("the host connection has no session");
    host.serializeAttachment({ ...session, rowsLeft: 0 });

    const { inputs, logic } = pilotJump(HILL, seed, 1);
    const jumpAt = startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1;
    vi.setSystemTime(jumpAt);
    const rowsBefore = totalRows(ctx);
    await room.webSocketMessage(host, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
    // After rowsLeft is used up inside a round, the jump still costs at most two rows (one state, one alarm).
    expect(totalRows(ctx) - rowsBefore).toBeLessThanOrEqual(2);
    expect(host.closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.renew)).toBe(false);
    expect(stored(ctx)).toMatchObject({
      phase: "round",
      players: [{ name: "Ala", jumps: [{ inputs: encodeInputs(inputs) }, null] }, { name: "Ola" }],
    });

    const guestJump = pilotJump(HILL, seed, 2);
    const guestAt = startsAtMs + (guestJump.logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1;
    vi.setSystemTime(Math.max(guestAt, jumpAt + 1));
    await room.webSocketMessage(
      guest,
      JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(guestJump.inputs) }),
    );
    expect(host.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(ROOM_CLOSE_CODES.renew).toBe(4010);
    expect(stored(ctx)).toMatchObject({
      phase: "between",
      players: [{ name: "Ala", connected: false, jumps: [{ inputs: encodeInputs(inputs) }, null] }, { name: "Ola" }],
    });
  });

  it("keeps what another player did while the alarm of a used-up connection was being set", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    const session = readSession(host.deserializeAttachment());
    if (session === null) throw new TypeError("the host connection has no session");
    host.serializeAttachment({ ...session, rowsLeft: 1 });
    const gate = deferred();
    vi.spyOn(ctx.storage, "getAlarm").mockImplementation(() => gate.promise.then(() => ctx.alarmMs));

    const settings = room.webSocketMessage(host, JSON.stringify({ type: "settings", hillId: "own-16" }));
    const ready = room.webSocketMessage(guest, JSON.stringify({ type: "ready", ready: true }));
    gate.resolve();
    await Promise.all([settings, ready]);

    expect(host.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(stored(ctx)).toMatchObject({
      hillId: "own-16",
      players: [
        { name: "Ala", connected: false },
        { name: "Ola", ready: true },
      ],
    });
  });

  it("does not let closing sockets that never answer lock the room", async () => {
    const { ctx, room } = await openRoom();
    await inOrder(
      Array.from({ length: ROOM.MAX_PLAYERS }, (_value, i) => i),
      async (i) => {
        const ws = await connect(ctx, room, T0 + i);
        vi.setSystemTime(T0 + i + 1);
        await room.webSocketMessage(ws, "not JSON");
        expect(ws.readyState).toBe(ws.CLOSING);
      },
    );
    expect(ctx.getWebSockets()).toHaveLength(ROOM.MAX_PLAYERS);
    const accepted = await connect(ctx, room, T0 + 20);
    expect(accepted.readyState).toBe(accepted.OPEN);
  });
});
