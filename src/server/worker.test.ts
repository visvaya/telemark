import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { encodeInputs } from "../storage/input-codec";
import {
  DurableObject,
  createFakeDurableObjectState,
  createFakeWebSocket,
  installCloudflareGlobals,
  type FakeDurableObjectState,
  type FakeWebSocket,
  withUpgradeResponse,
} from "./test-support/cloudflare-workers";
import { ROOM_CLOSE_CODES } from "./room-session";
import type { RemoteDay } from "./challenge-api";
import type { RemoteRoom } from "./room-api";
import worker, { MultiplayerRoom, RoomBudget } from "./worker";

const T0 = 1_700_000_000_000;
const CODE = "ACDEFG";
const KEY1 = "A".repeat(43);
const KEY2 = "B".repeat(43);
const HILL = "own-15";

const hashOf = (key: string): string => createHash("sha256").update(key).digest("hex");

const stored = (ctx: FakeDurableObjectState): unknown => {
  const row = ctx.database.prepare("SELECT content FROM room WHERE id = 1").get();
  const content = row === undefined ? undefined : field(row, "content");
  return typeof content === "string" ? (JSON.parse(content) as unknown) : null;
};

const changes = (ctx: FakeDurableObjectState): string[] =>
  ctx.statements.filter((query) => !query.startsWith("SELECT"));

function newRoom(ctx: FakeDurableObjectState): MultiplayerRoom {
  return new MultiplayerRoom(ctx, {});
}

async function openRoom(): Promise<{ ctx: FakeDurableObjectState; room: MultiplayerRoom }> {
  const ctx = createFakeDurableObjectState(CODE);
  const room = newRoom(ctx);
  expect(await room.create(HILL, T0)).toBe(true);
  return { ctx, room };
}

async function connect(ctx: FakeDurableObjectState, room: MultiplayerRoom, atMs = Date.now()): Promise<FakeWebSocket> {
  vi.setSystemTime(atMs);
  const response = await withUpgradeResponse(() =>
    room.fetch(new Request(`https://game.example/api/rooms/${CODE}`, { headers: { Upgrade: "websocket" } })),
  );
  expect(response.status).toBe(101);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  const ws = ctx.lastSocket();
  return ws;
}

const helloText = (key: string, name: string) =>
  JSON.stringify({ type: "hello", key, name, revision: CHALLENGE_REVISION, protocol: ROOM.PROTOCOL });

async function hello(
  room: MultiplayerRoom,
  ws: FakeWebSocket,
  key: string,
  name: string,
  atMs = Date.now(),
): Promise<void> {
  vi.setSystemTime(atMs);
  await room.webSocketMessage(
    ws,
    JSON.stringify({ type: "hello", key, name, revision: CHALLENGE_REVISION, protocol: ROOM.PROTOCOL }),
  );
}

async function sendReadyChanges(
  room: MultiplayerRoom,
  ws: FakeWebSocket,
  times: readonly number[],
  ready: boolean,
  index = 0,
): Promise<void> {
  if (index >= times.length) return;
  const next = !ready;
  const at = times[index];
  if (at === undefined) return;
  vi.setSystemTime(at);
  await room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: next }));
  await sendReadyChanges(room, ws, times, next, index + 1);
}

async function joinPlayers(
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

async function replacePlayer(
  ctx: FakeDurableObjectState,
  room: MultiplayerRoom,
  key: string,
  count: number,
  index = 0,
): Promise<void> {
  if (index >= count) return;
  const ws = await connect(ctx, room, T0 + 100 + index);
  await hello(room, ws, key, "P0", T0 + 100 + index);
  await replacePlayer(ctx, room, key, count, index + 1);
}

async function joinFirst(): Promise<{ ctx: FakeDurableObjectState; room: MultiplayerRoom; ws: FakeWebSocket }> {
  const { ctx, room } = await openRoom();
  const ws = await connect(ctx, room, T0);
  await hello(room, ws, KEY1, "Ala", T0);
  return { ctx, room, ws };
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

const rateLimit = (success = true, keys: string[] = []) => ({
  limit: (options: { key: string }) => {
    keys.push(options.key);
    return Promise.resolve({ success });
  },
});

const unusedDay = (): RemoteDay => {
  throw new Error("the challenge is not used here");
};
const unusedRoom = (): RemoteRoom => {
  throw new Error("the room is not used here");
};

describe("a room in the host's runtime", () => {
  it("keeps the room in one SQLite row, refuses a second room and sets its idle alarm", async () => {
    const ctx = createFakeDurableObjectState(CODE);
    const room = newRoom(ctx);
    expect(ctx.autoResponse).toEqual({ request: "ping", response: "pong" });
    expect(await room.create(HILL, T0)).toBe(true);
    expect(await room.create(HILL, T0 + 1)).toBe(false);
    expect(stored(ctx)).toMatchObject({ code: CODE, hillId: HILL, phase: "lobby", ended: false });
    expect(ctx.alarmMs).toBe(T0 + ROOM.IDLE_ROOM_MS);
  });

  it("refuses a code with no living room by reading only, and an upgrade that is not a WebSocket", async () => {
    const ctx = createFakeDurableObjectState("YYYYYY");
    const room = newRoom(ctx);
    const missing = await room.fetch(
      new Request("https://game.example/api/rooms/YYYYYY", { headers: { Upgrade: "websocket" } }),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "notFound" });
    expect(ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
    expect(changes(ctx)).toEqual([]);

    const { ctx: live, room: living } = await openRoom();
    const plain = await living.fetch(new Request(`https://game.example/api/rooms/${CODE}`));
    expect(plain.status).toBe(400);
    expect(await plain.json()).toEqual({ error: "badRequest" });
    expect(live.sockets).toEqual([]);
  });

  it("joins a player with hello, hashes the key at once and sends each connection its own view", async () => {
    const { ctx, room, ws: first } = await joinFirst();
    expect(first.lastMessage()).toMatchObject({
      type: "room",
      view: {
        code: CODE,
        players: [{ name: "Ala", host: true, ready: false, own: true }],
      },
    });
    expect(first.sent.join(" ")).not.toContain(KEY1);
    expect(first.deserializeAttachment()).toMatchObject({ player: hashOf(KEY1) });
    expect(stored(ctx)).toMatchObject({ hostId: hashOf(KEY1), players: [{ id: hashOf(KEY1), name: "Ala" }] });
    expect(changes(ctx).some((query) => query.startsWith("UPDATE"))).toBe(true);

    const second = await connect(ctx, room, T0 + 10);
    await hello(room, second, KEY2, "Ola", T0 + 10);
    expect(first.lastMessage()).toMatchObject({
      type: "room",
      view: {
        players: [
          { name: "Ala", host: true, own: true },
          { name: "Ola", own: false },
        ],
      },
    });
    expect(second.lastMessage()).toMatchObject({
      type: "room",
      view: {
        players: [
          { name: "Ala", host: true, own: false },
          { name: "Ola", own: true },
        ],
      },
    });
  });

  it("replaces an earlier connection of the same player with a close code of its own", async () => {
    const { ctx, room, ws: first } = await joinFirst();
    const second = await connect(ctx, room, T0 + 1000);
    await hello(room, second, KEY1, "Ala", T0 + 1000);
    expect(first.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.replaced);
    expect(first.deserializeAttachment()).toMatchObject({ player: null });
    expect(stored(ctx)).toMatchObject({
      hostId: hashOf(KEY1),
      players: [{ id: hashOf(KEY1), name: "Ala", connected: true }],
    });
    await room.webSocketClose(first, ROOM_CLOSE_CODES.replaced, "replaced");
    expect(stored(ctx)).toMatchObject({ players: [{ name: "Ala", connected: true }] });
    expect(second.lastMessage()).toMatchObject({ type: "room", view: { players: [{ own: true }] } });
  });

  it("closes a connection whose first message is not hello, or whose hello is refused", async () => {
    const { ctx, room } = await openRoom();
    ctx.statements.length = 0;
    const quiet = await connect(ctx, room, T0);
    vi.setSystemTime(T0 + 1);
    await room.webSocketMessage(quiet, JSON.stringify({ type: "start" }));
    expect(quiet.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.noHello);
    expect(changes(ctx)).toEqual([]);

    const rude = await connect(ctx, room, T0 + 2);
    await hello(room, rude, KEY1, "kurwa", T0 + 3);
    expect(rude.messages().at(-1)).toMatchObject({ type: "refused", reason: "badName" });
    expect(rude.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.refused);
    expect(stored(ctx)).toMatchObject({ players: [] });
  });

  it("refuses a message with a reason and keeps the connection and the state as they were", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const other = await connect(ctx, room, T0 + 10);
    await hello(room, other, KEY2, "Ola", T0 + 10);
    ctx.statements.length = 0;
    vi.setSystemTime(T0 + 20);
    await room.webSocketMessage(other, JSON.stringify({ type: "start" }));
    expect(other.messages().at(-1)).toMatchObject({ type: "refused", reason: "notHost" });
    expect(other.closeCalls).toEqual([]);
    expect(host.closeCalls).toEqual([]);
    expect(changes(ctx)).toEqual([]);
  });

  it("writes nothing when the event leaves the room as it was", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 100);
    await room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(stored(ctx)).toMatchObject({ players: [{ ready: true }] });
    ctx.statements.length = 0;
    vi.setSystemTime(T0 + 100);
    await room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(changes(ctx)).toEqual([]);
  });

  it("closes a connection that sends a message outside the protocol", async () => {
    const { room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 100);
    await room.webSocketMessage(ws, "not JSON");
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.badMessage);
  });

  it("closes the leaver's connection and hands the room to the next player", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const other = await connect(ctx, room, T0 + 10);
    await hello(room, other, KEY2, "Ola", T0 + 10);
    vi.setSystemTime(T0 + 20);
    await room.webSocketMessage(host, JSON.stringify({ type: "leave" }));
    expect(host.closeCalls.at(-1)?.code).toBe(1000);
    expect(stored(ctx)).toMatchObject({ hostId: hashOf(KEY2), players: [{ id: hashOf(KEY2) }] });
    expect(other.lastMessage()).toMatchObject({
      type: "room",
      view: { hostId: "p2", players: [{ name: "Ola", host: true, own: true }] },
    });
    await room.webSocketClose(host, 1000, "left");
    expect(stored(ctx)).toMatchObject({ hostId: hashOf(KEY2), players: [{ id: hashOf(KEY2) }] });
  });

  it("ends only the connection whose send failed, keeping the state change", async () => {
    const { ctx, room, ws: first } = await joinFirst();
    const second = await connect(ctx, room, T0 + 10);
    await hello(room, second, KEY2, "Ola", T0 + 10);
    first.failSend = true;
    vi.setSystemTime(T0 + 100);
    await room.webSocketMessage(first, JSON.stringify({ type: "ready", ready: true }));
    expect(stored(ctx)).toMatchObject({
      players: [
        { name: "Ala", ready: true, connected: false },
        { name: "Ola", connected: true },
      ],
    });
    expect(first.closeCalls.at(-1)?.code).toBe(1011);
    expect(second.lastMessage()).toMatchObject({
      type: "room",
      view: { players: [{ name: "Ala", ready: true, connected: false }, { name: "Ola" }] },
    });
  });

  it("starts a round, refuses a jump sent too soon and takes the jump the game computes", async () => {
    const { ctx, room, ws } = await joinFirst();
    const startAt = T0 + 1000;
    vi.setSystemTime(startAt);
    await room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    const view = field(ws.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    expect(typeof seed).toBe("number");
    expect(typeof startsAtMs).toBe("number");
    if (typeof seed !== "number" || typeof startsAtMs !== "number") throw new TypeError("the round did not start");

    const { inputs, logic } = pilotJump(HILL, seed, 1);
    const encoded = encodeInputs(inputs);
    await room.webSocketMessage(ws, JSON.stringify({ type: "jump", round: 1, inputs: encoded }));
    expect(ws.lastMessage()).toMatchObject({ type: "refused", reason: "tooFast" });
    expect(ws.closeCalls).toEqual([]);
    expect(stored(ctx)).toMatchObject({ phase: "round", players: [{ jumps: [null, null] }] });

    const frameMs = (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000;
    vi.setSystemTime(startsAtMs + frameMs + 1);
    await room.webSocketMessage(ws, JSON.stringify({ type: "jump", round: 1, inputs: encoded }));
    expect(ws.lastMessage()).toMatchObject({
      type: "room",
      view: {
        phase: "between",
        players: [
          {
            scores: [
              {
                distanceM: logic.distanceM,
                points: logic.points,
                fell: logic.fallType !== 0,
              },
              null,
            ],
          },
        ],
      },
    });
  });

  it("disconnects a player on close and ignores closes that were already handled", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 200);
    await room.webSocketClose(ws, 1000, "bye");
    expect(stored(ctx)).toMatchObject({ players: [{ name: "Ala", connected: false }] });
    expect(ws.closeCalls.at(-1)?.code).toBe(1000);

    const fresh = await connect(ctx, room, T0 + 300);
    await room.webSocketClose(fresh, 1000, "bye");
    expect(stored(ctx)).toMatchObject({ players: [{ name: "Ala", connected: false }] });
  });

  it("closes a connection whose room is gone", async () => {
    const ctx = createFakeDurableObjectState(CODE);
    const room = newRoom(ctx);
    const ws = createFakeWebSocket();
    ws.serializeAttachment({ player: null, openedAtMs: T0, messages: [] });
    vi.setSystemTime(T0 + 1);
    await room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.ended);
  });
});

describe("the alarm and round heartbeat", () => {
  it("counts a connection silent for more than 25 s of a round as lost, then ends the round after its 15 s hold", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const guest = await connect(ctx, room, T0);
    await hello(room, guest, KEY2, "Ola", T0);
    vi.setSystemTime(T0 + 1000);
    await room.webSocketMessage(host, JSON.stringify({ type: "start" }));
    expect(ctx.alarmMs).toBe(T0 + 10_001);
    const seed = field(field(host.lastMessage(), "view"), "seed");
    if (typeof seed !== "number") throw new TypeError("the round has no seed");
    const { inputs, logic } = pilotJump(HILL, seed, 1);
    const jumpAtMs = T0 + 1000 + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1;
    vi.setSystemTime(jumpAtMs);
    await room.webSocketMessage(host, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
    expect(stored(ctx)).toMatchObject({ phase: "round" });
    ctx.ping(host, T0 + 20_000);

    vi.setSystemTime(T0 + 26_000);
    await room.alarm();
    expect(guest.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.lost);
    expect(stored(ctx)).toMatchObject({
      phase: "round",
      players: [
        { name: "Ala", connected: true },
        { name: "Ola", connected: false, holdUntilMs: T0 + 25_000 + ROOM.ROUND_DISCONNECT_MS },
      ],
    });
    expect(host.lastMessage()).toMatchObject({
      type: "room",
      view: { round: 1, players: [{ connected: true }, { connected: false }] },
    });
    expect(ctx.alarmMs).toBe(T0 + 25_000 + ROOM.ROUND_DISCONNECT_MS);

    vi.setSystemTime(T0 + 25_000 + ROOM.ROUND_DISCONNECT_MS);
    await room.alarm();
    expect(stored(ctx)).toMatchObject({
      phase: "between",
      players: [
        { name: "Ala", connected: true },
        { name: "Ola", connected: false },
      ],
    });
    expect(ctx.alarmMs).toBe(T0 + ROOM.IDLE_ROOM_MS);
  });

  it("wakes again 25 s into a round without writing when nothing changed", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 1000);
    await room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    ctx.ping(ws, T0 + 20_000);
    ctx.statements.length = 0;
    vi.setSystemTime(T0 + 26_000);
    await room.alarm();
    expect(ctx.alarmMs).toBe(T0 + 20_000 + 25_001);
    expect(changes(ctx)).toEqual([]);
  });

  it("closes connections that never said hello and deletes the room when it ends", async () => {
    const { ctx, room, ws } = await joinFirst();
    const silent = await connect(ctx, room, T0);
    vi.setSystemTime(T0 + ROOM.IDLE_ROOM_MS);
    await room.alarm();
    expect(silent.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.noHello);
    expect(ws.lastMessage()).toMatchObject({ type: "room", view: { ended: true } });
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.ended);
    expect(ctx.deleted).toBe(1);
    expect(ctx.alarmMs).toBeNull();
    expect(ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
  });
});

describe("the corrected room server", () => {
  it("keeps both hellos and a settings sent at once", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const second = await connect(ctx, room, T0 + 1);
    const third = await connect(ctx, room, T0 + 2);
    vi.setSystemTime(T0 + 30);
    await Promise.all([
      room.webSocketMessage(second, helloText(KEY2, "Ola")),
      room.webSocketMessage(third, helloText("C".repeat(43), "Ewa")),
      room.webSocketMessage(host, JSON.stringify({ type: "settings", hillId: "own-16" })),
    ]);
    expect(stored(ctx)).toMatchObject({
      hillId: "own-16",
      players: [{ name: "Ala" }, { name: "Ola" }, { name: "Ewa" }],
    });
  });

  it("keeps the good connection when another connection's hello is refused", async () => {
    const { ctx, room, ws: first } = await joinFirst();
    const second = await connect(ctx, room, T0 + 10);
    await hello(room, second, KEY1, "kurwa", T0 + 10);
    expect(second.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.refused);
    expect(second.deserializeAttachment()).toMatchObject({ player: null });
    expect(stored(ctx)).toMatchObject({ players: [{ name: "Ala", connected: true }] });
    vi.setSystemTime(T0 + 20);
    await room.webSocketMessage(first, JSON.stringify({ type: "ready", ready: true }));
    expect(stored(ctx)).toMatchObject({ players: [{ name: "Ala", ready: true, connected: true }] });
  });

  it("disconnects a leader whose client sent close code 4001, and accepts a close error", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const other = await connect(ctx, room, T0 + 10);
    await hello(room, other, KEY2, "Ola", T0 + 10);
    vi.setSystemTime(T0 + 20);
    await room.webSocketClose(host, ROOM_CLOSE_CODES.replaced, "replaced");
    expect(host.deserializeAttachment()).toMatchObject({ player: null });
    expect(stored(ctx)).toMatchObject({ players: [{ name: "Ala", connected: false }, { connected: true }] });
    await room.webSocketMessage(other, JSON.stringify({ type: "ready", ready: true }));
    expect(stored(ctx)).toMatchObject({ players: [{ connected: false }, { ready: true }] });

    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    vi.setSystemTime(T0 + 30);
    await room.webSocketError(other, new Error("the connection broke"));
    expect(other.deserializeAttachment()).toMatchObject({ player: null });
    expect(stored(ctx)).toMatchObject({ players: [{ connected: false }, { connected: false }] });
    spy.mockRestore();
  });

  it("ignores messages of a closing connection and disconnects a player the server closed", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 100);
    await room.webSocketMessage(ws, "not JSON");
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.badMessage);
    expect(ws.readyState).toBe(ws.CLOSING);
    expect(ctx.getWebSockets()).toContain(ws);
    expect(ws.deserializeAttachment()).toMatchObject({ player: null });
    expect(stored(ctx)).toMatchObject({ players: [{ connected: false }] });
    expect(() => {
      ws.send("x");
    }).toThrow("not open");
    const sent = ws.sent.length;
    ctx.statements.length = 0;
    vi.setSystemTime(T0 + 200);
    await room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(ws.sent).toHaveLength(sent);
    expect(changes(ctx)).toEqual([]);
    ws.answerClose();
    expect(ctx.getWebSockets()).not.toContain(ws);
  });

  it("disconnects players without an open socket after a restart, but not ones with a socket", async () => {
    const { ctx, ws } = await joinFirst();
    ctx.restart(true);
    const withSockets = new MultiplayerRoom(ctx, {});
    vi.setSystemTime(T0 + 1000);
    await withSockets.alarm();
    expect(stored(ctx)).toMatchObject({ players: [{ connected: true }] });
    expect(ws.readyState).toBe(ws.OPEN);

    ctx.restart(false);
    const withoutSockets = new MultiplayerRoom(ctx, {});
    vi.setSystemTime(T0 + 2000);
    await withoutSockets.alarm();
    expect(stored(ctx)).toMatchObject({ players: [{ connected: false }] });
  });

  it("refuses an unknown hill for settings, through challengeHill", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 10);
    await room.webSocketMessage(ws, JSON.stringify({ type: "settings", hillId: "x".repeat(64) }));
    expect(ws.lastMessage()).toMatchObject({ type: "refused", reason: "badHill" });
    expect(stored(ctx)).toMatchObject({ hillId: HILL });
    await room.webSocketMessage(ws, JSON.stringify({ type: "settings", hillId: "own-16" }));
    expect(stored(ctx)).toMatchObject({ hillId: "own-16" });
  });

  it("keeps phases in the attachment and writes nothing for them", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 1000);
    await room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    ctx.statements.length = 0;
    const alarms = ctx.setAlarms.length;
    vi.setSystemTime(T0 + 2000);
    await room.webSocketMessage(ws, JSON.stringify({ type: "phase", phase: "flying", round: 1 }));
    expect(changes(ctx)).toEqual([]);
    expect(ctx.setAlarms.length).toBe(alarms);
    expect(ws.deserializeAttachment()).toMatchObject({ phase: "flying", phaseRound: 1 });
    expect(ws.lastMessage()).toMatchObject({
      type: "room",
      view: { players: [{ own: true, phase: "flying" }] },
    });
    await room.webSocketMessage(ws, JSON.stringify({ type: "phase", phase: "gate", round: 1 }));
    expect(ws.lastMessage()).toMatchObject({ type: "refused", reason: "phaseBackwards" });
  });

  it("does not move the alarm later, and sets it again when it rings too early", async () => {
    const { ctx, room } = await joinFirst();
    expect(ctx.alarmMs).toBe(T0 + 10_001);
    const alarms = ctx.setAlarms.length;
    ctx.statements.length = 0;
    vi.setSystemTime(T0 + 10_001);
    await room.alarm();
    expect(ctx.alarmMs).toBe(T0 + ROOM.IDLE_ROOM_MS);
    expect(ctx.setAlarms.length).toBe(alarms + 1);
    expect(changes(ctx)).toEqual([]);
  });

  it("closes a connection that changes the lobby more than 30 times in a minute", async () => {
    const { ctx, room, ws } = await joinFirst();
    const times = [
      ...Array.from({ length: 15 }, (_value, i) => T0 + 100 + i),
      ...Array.from({ length: 15 }, (_value, i) => T0 + 10_115 + i),
    ];
    await sendReadyChanges(room, ws, times, false);
    expect(ws.closeCalls).toEqual([]);
    expect(stored(ctx)).toMatchObject({ players: [{ ready: false, connected: true }] });
    vi.setSystemTime(T0 + 10_130);
    await room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.lobby);
    expect(stored(ctx)).toMatchObject({ players: [{ ready: false, connected: false }] });
  });

  it("refuses more connections than sockets, and more than four that have not said hello", async () => {
    const pendingRoom = await openRoom();
    await Promise.all(Array.from({ length: 4 }, (_value, i) => connect(pendingRoom.ctx, pendingRoom.room, T0 + i)));
    const refused = await pendingRoom.room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, { headers: { Upgrade: "websocket" } }),
    );
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "tooMany" });
    const first = pendingRoom.ctx.sockets[0];
    if (first === undefined) throw new Error("no first connection");
    await hello(pendingRoom.room, first, KEY1, "Ala", T0 + 10);
    const accepted = await connect(pendingRoom.ctx, pendingRoom.room, T0 + 20);
    expect(accepted.readyState).toBe(accepted.OPEN);

    const full = await openRoom();
    await joinPlayers(full.ctx, full.room, ROOM.MAX_PLAYERS);
    const firstKey = `${"A".repeat(42)}0`;
    await replacePlayer(full.ctx, full.room, firstKey, ROOM.MAX_SOCKETS - ROOM.MAX_PLAYERS);
    expect(full.ctx.getWebSockets()).toHaveLength(ROOM.MAX_SOCKETS);
    const tooMany = await full.room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, { headers: { Upgrade: "websocket" } }),
    );
    expect(tooMany.status).toBe(429);
  });

  it("wakes for the earliest hello deadline and closes the silent connection", async () => {
    const { ctx, room } = await openRoom();
    const silent = await connect(ctx, room, T0);
    expect(ctx.alarmMs).toBe(T0 + 10_001);
    vi.setSystemTime(T0 + 10_000);
    await room.alarm();
    expect(silent.closeCalls).toEqual([]);
    vi.setSystemTime(T0 + 10_001);
    await room.alarm();
    expect(silent.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.noHello);
  });

  it("holds a silent loss no longer than 40 s after the last ping and wakes in time", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const guest = await connect(ctx, room, T0);
    await hello(room, guest, KEY2, "Ola", T0);
    vi.setSystemTime(T0 + 2000);
    await room.webSocketMessage(host, JSON.stringify({ type: "start" }));
    ctx.ping(host, T0 + 10_000);
    ctx.ping(guest, T0 + 10_000);
    vi.setSystemTime(T0 + 10_001);
    await room.alarm();
    expect(ctx.alarmMs).toBe(T0 + 10_000 + 25_001);
    vi.setSystemTime(T0 + 10_000 + 25_001);
    await room.alarm();
    expect(guest.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.lost);
    expect(stored(ctx)).toMatchObject({
      phase: "round",
      players: [
        { name: "Ala", connected: false, holdUntilMs: T0 + 10_000 + 40_000 },
        { name: "Ola", connected: false, holdUntilMs: T0 + 10_000 + 40_000 },
      ],
    });
    expect(ctx.alarmMs).toBe(T0 + 10_000 + 40_000);
    vi.setSystemTime(T0 + 10_000 + 40_000);
    await room.alarm();
    expect(stored(ctx)).toMatchObject({ phase: "between" });
  });

  it("deletes the room without writing the ended state and retries after a failed deletion", async () => {
    const { ctx, room } = await joinFirst();
    vi.setSystemTime(T0 + ROOM.IDLE_ROOM_MS);
    ctx.statements.length = 0;
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const deleteFail = vi.spyOn(ctx.storage, "deleteAll").mockRejectedValueOnce(new Error("no storage"));
    await room.alarm();
    expect(ctx.deleted).toBe(0);
    expect(stored(ctx)).not.toBeNull();
    expect(changes(ctx).filter((query) => !query.startsWith("SELECT"))).toEqual([]);
    expect(spy).toHaveBeenCalled();
    await room.alarm();
    expect(ctx.deleted).toBe(1);
    expect(ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
    deleteFail.mockRestore();
    spy.mockRestore();
  });

  it("deletes an unreadable room row and frees its code", async () => {
    const { ctx } = await openRoom();
    ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run("{not room");
    const fresh = new MultiplayerRoom(ctx, {});
    const missing = await fresh.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, { headers: { Upgrade: "websocket" } }),
    );
    expect(missing.status).toBe(404);
    expect(ctx.database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 0 });
    expect(await fresh.create(HILL, T0 + 10)).toBe(true);
    expect(stored(ctx)).toMatchObject({ code: CODE, hillId: HILL });
  });
});

describe("the network row budget", () => {
  it("takes 5000 rows a day and starts again on the next day", () => {
    const ctx = createFakeDurableObjectState("network");
    const budget = new RoomBudget(ctx, {});
    const day = 1_700_000_000_000;
    const takes = ROOM.MAX_NETWORK_ROWS_PER_DAY / 2;
    for (let i = 0; i < takes; i++) expect(budget.take(2, day)).toBe(true);
    expect(budget.take(2, day)).toBe(false);
    expect(budget.take(2, day + 86_400_000)).toBe(true);
  });
});

describe("the Worker entry", () => {
  it("makes a room under its own network limit and answers other paths with an uncached 404", async () => {
    const rooms = new Map<string, { room: MultiplayerRoom; ctx: FakeDurableObjectState }>();
    const keys: string[] = [];
    const env = {
      CHALLENGE_DAYS: { getByName: unusedDay },
      ROOMS: {
        getByName: (code: string) => {
          let known = rooms.get(code);
          if (known === undefined) {
            const ctx = createFakeDurableObjectState(code);
            known = { room: newRoom(ctx), ctx };
            rooms.set(code, known);
          }
          return {
            create: (hillId: string, nowMs: number) => known.room.create(hillId, nowMs),
            fetch: (request: Request) => Promise.resolve(known.room.fetch(request)),
          };
        },
      },
      API_LIMIT: rateLimit(),
      START_LIMIT: rateLimit(),
      ROOM_LIMIT: rateLimit(true, keys),
      JOIN_LIMIT: rateLimit(),
    };
    const made = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.7" },
      }),
      env,
    );
    expect(made.status).toBe(200);
    const body = (await made.json()) as unknown;
    expect(field(body, "code")).toMatch(/^[34679ACDEFGHJKMNPQRTUVWXY]{6}$/);
    expect(made.headers.get("Cache-Control")).toBe("no-store");
    expect(keys).toEqual(["203.0.113.7"]);
    expect(rooms.size).toBe(1);

    const missing = await worker.fetch(new Request("https://game.example/nope"), env);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store");
  });

  it("answers too many requests as tooMany and a failure as failed, without details", async () => {
    const env = {
      CHALLENGE_DAYS: { getByName: unusedDay },
      ROOMS: { getByName: unusedRoom },
      API_LIMIT: rateLimit(),
      START_LIMIT: rateLimit(),
      ROOM_LIMIT: rateLimit(false),
      JOIN_LIMIT: rateLimit(false),
    };
    const limited = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.8" },
      }),
      env,
    );
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: "tooMany" });

    const errorSpy = vi.mocked(console.error).mockImplementation(() => undefined);
    const failing = {
      ...env,
      ROOM_LIMIT: rateLimit(true),
      ROOMS: { getByName: unusedRoom },
    };
    const broken = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY1}`, "CF-Connecting-IP": "203.0.113.9" },
      }),
      failing,
    );
    expect(broken.status).toBe(500);
    expect(await broken.json()).toEqual({ error: "failed" });
    expect(broken.headers.get("Cache-Control")).toBe("no-store");
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("the test host", () => {
  it("gives the Worker the stand-in Durable Object class", () => {
    expect(typeof DurableObject).toBe("function");
  });
});
