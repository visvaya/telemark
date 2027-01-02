import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
} from "./test-support/cloudflare-workers";
import { ROOM_ALLOWANCE_NAME } from "./allowance-store";
import { ROOM_CLOSE_CODES, openSession } from "./room-session";
import type { RemoteDay } from "./challenge-api";
import { ROOM_NETWORK_HEADER, type RemoteRoom } from "./room-api";
import {
  CODE,
  HILL,
  KEY1,
  KEY2,
  T0,
  connect,
  hello,
  helloText,
  joinFirst,
  joinPlayers,
  newRoom,
  openRoom,
  stored,
  testAllowance,
  createRequest,
  testEnv,
} from "./test-support/room-world";
import worker, { MultiplayerRoom, RoomAllowance } from "./worker";

const hashOf = (key: string): string => createHash("sha256").update(key).digest("hex");

const changes = (ctx: FakeDurableObjectState): string[] =>
  ctx.statements.filter((query) => !query.startsWith("SELECT"));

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
    expect(await room.create(createRequest(ctx))).toEqual({ ok: true, code: CODE });
    expect(await room.create(createRequest(ctx, { nowMs: T0 + 1 }))).toEqual({ ok: false, reason: "failed" });
    expect(stored(ctx)).toMatchObject({ code: CODE, hillIds: [HILL], phase: "lobby", ended: false });
    expect(ctx.alarmMs).toBe(T0 + ROOM.IDLE_ROOM_MS);
  });

  it("makes a room with the computer jumpers asked for", async () => {
    const ctx = createFakeDurableObjectState(CODE);
    await newRoom(ctx).create(createRequest(ctx, { computerLevel: 2 }));
    expect(stored(ctx)).toMatchObject({ computerLevel: 2 });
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
    const plain = await living.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
        headers: { [ROOM_NETWORK_HEADER]: "203.0.113.1" },
      }),
    );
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
    const quiet = await connect(ctx, room, T0);
    ctx.statements.length = 0;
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
    ws.serializeAttachment(openSession(T0));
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
    const seed = field(field(host.lastMessage(), "view"), "seed");
    if (typeof seed !== "number") throw new TypeError("the round has no seed");
    const { inputs, logic } = pilotJump(HILL, seed, 1);
    const jumpAtMs = T0 + 1000 + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1;
    vi.setSystemTime(jumpAtMs);
    await room.webSocketMessage(host, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
    expect(stored(ctx)).toMatchObject({ phase: "round" });
    ctx.ping(host, T0 + 20_000);
    const ring = async (): Promise<void> => {
      if (ctx.alarmMs === null || ctx.alarmMs > T0 + 40_000) return;
      vi.setSystemTime(ctx.alarmMs);
      await room.alarm();
      return ring();
    };
    await ring();
    expect(guest.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.lost);
    expect(stored(ctx)).toMatchObject({
      phase: "between",
      players: [
        { name: "Ala", connected: true },
        { name: "Ola", connected: false },
      ],
    });
    expect(ctx.alarmMs).toBe(Number(field(stored(ctx), "nextRoundAtMs")));
  });

  it("checks lost connections at most once in 12 s, wherever pings fall", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 1000);
    await room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    expect(ctx.alarmMs).toBe(T0 + 10_001);
    vi.setSystemTime(T0 + 10_001);
    await room.alarm();
    expect(ctx.alarmMs).toBe(T0 + 13_000);
    ctx.ping(ws, T0 + 15_000);
    expect(ctx.alarmMs).toBe(T0 + 13_000);
    vi.setSystemTime(T0 + 13_000);
    await room.alarm();
    expect(ctx.alarmMs).toBe(T0 + 25_000);
    ctx.ping(ws, T0 + 15_000);
    expect(ctx.alarmMs).toBe(T0 + 25_000);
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
      room.webSocketMessage(host, JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false })),
    ]);
    expect(stored(ctx)).toMatchObject({ hillIds: ["own-16"] });
    const players = field(stored(ctx), "players");
    if (!Array.isArray(players)) throw new TypeError("no players");
    expect(players.map((player) => String(field(player, "name"))).toSorted((a, b) => a.localeCompare(b))).toEqual([
      "Ala",
      "Ewa",
      "Ola",
    ]);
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
    const withSockets = new MultiplayerRoom(ctx, testEnv());
    vi.setSystemTime(T0 + 1000);
    await withSockets.alarm();
    expect(stored(ctx)).toMatchObject({ players: [{ connected: true }] });
    expect(ws.readyState).toBe(ws.OPEN);

    ctx.restart(false);
    const withoutSockets = new MultiplayerRoom(ctx, testEnv());
    vi.setSystemTime(T0 + 2000);
    await withoutSockets.alarm();
    expect(stored(ctx)).toMatchObject({ players: [{ connected: false }] });
  });

  it("sends no view to a socket whose player is not in the room after a removal or ban", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const ghost = await connect(ctx, room, T0);
    ghost.serializeAttachment({ ...openSession(T0), player: "a-player-not-in-the-room" });
    vi.setSystemTime(T0 + 10);
    await room.webSocketMessage(host, JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false }));
    expect(ghost.sent).toEqual([]);
    expect(host.lastMessage()).toMatchObject({ type: "room", view: { hillId: "own-16" } });
  });

  it("refuses an unknown hill for settings, through challengeHill", async () => {
    const { ctx, room, ws } = await joinFirst();
    vi.setSystemTime(T0 + 10);
    await room.webSocketMessage(ws, JSON.stringify({ type: "settings", hillIds: ["x".repeat(64)], doubleCup: false }));
    expect(ws.lastMessage()).toMatchObject({ type: "refused", reason: "badHill" });
    expect(stored(ctx)).toMatchObject({ hillIds: [HILL] });
    await room.webSocketMessage(ws, JSON.stringify({ type: "settings", hillIds: ["own-16"], doubleCup: false }));
    expect(stored(ctx)).toMatchObject({ hillIds: ["own-16"] });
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

  it("forgets the phase of a round 1 that a rematch plays again", async () => {
    const { ctx, room, ws } = await joinFirst();
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    const send = (message: object, from = ws): Promise<void> => room.webSocketMessage(from, JSON.stringify(message));
    let now = T0 + 1000;
    const playRound = async (phase: "flying" | null): Promise<void> => {
      vi.setSystemTime(now);
      await send({ type: "start" });
      if (phase !== null) {
        await send({ type: "phase", phase, round: 1 });
        await send({ type: "phase", phase, round: 1 }, guest);
      }
      now += ROOM.ROUND_MS;
      vi.setSystemTime(now);
      ctx.ping(ws, now);
      ctx.ping(guest, now);
      await room.alarm();
      now += 1000;
    };
    await playRound("flying");
    await playRound(null);
    expect(stored(ctx)).toMatchObject({ phase: "finished" });
    vi.setSystemTime(now);
    await send({ type: "rematch" });
    await send({ type: "start" });
    await send({ type: "phase", phase: "gate", round: 1 });
    await send({ type: "phase", phase: "gate", round: 1 }, guest);
    const view = { round: 1, players: [{ phase: "gate" }, { phase: "gate" }] };
    expect(ws.lastMessage()).toMatchObject({ type: "room", view });
    expect(guest.lastMessage()).toMatchObject({ type: "room", view });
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
    expect(changes(ctx).filter((query) => query.startsWith("UPDATE"))).toHaveLength(1);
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
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(stored(ctx)).toMatchObject({ players: [{ ready: false, connected: false }] });
  });

  it("accepts 8 connections at once, refuses a ninth without hello, and refuses more than 32 open sockets", async () => {
    const pendingRoom = await openRoom();
    const pending = await Promise.all(
      Array.from({ length: ROOM.DEFAULT_PLACES }, (_value, i) => connect(pendingRoom.ctx, pendingRoom.room, T0 + i)),
    );
    expect(pending).toHaveLength(ROOM.DEFAULT_PLACES);
    const refused = await pendingRoom.room.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.1" },
      }),
    );
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "tooMany" });
    const first = pendingRoom.ctx.sockets[0];
    if (first === undefined) throw new Error("no first connection");
    await hello(pendingRoom.room, first, KEY1, "Ala", T0 + 10);
    const accepted = await connect(pendingRoom.ctx, pendingRoom.room, T0 + 20);
    expect(accepted.readyState).toBe(accepted.OPEN);

    const wideCtx = createFakeDurableObjectState(CODE);
    const wide = newRoom(wideCtx);
    expect(await wide.create(createRequest(wideCtx, { places: ROOM.MAX_PLAYERS }))).toEqual({ ok: true, code: CODE });
    await joinPlayers(wideCtx, wide, ROOM.MAX_PLAYERS);
    const openPending = async (index: number): Promise<void> => {
      if (index >= ROOM.MAX_PLAYERS) return;
      await connect(wideCtx, wide, T0 + 100 + index);
      return openPending(index + 1);
    };
    await openPending(0);
    expect(wideCtx.getWebSockets()).toHaveLength(ROOM.MAX_SOCKETS);
    const tooMany = await wide.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.1" },
      }),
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
    let lostAt = 0;
    const ring = async (): Promise<void> => {
      if (ctx.alarmMs === null || ctx.alarmMs > T0 + 10_000 + 40_000) return;
      lostAt = ctx.alarmMs;
      vi.setSystemTime(lostAt);
      await room.alarm();
      return ring();
    };
    await ring();
    expect(guest.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.lost);
    expect(stored(ctx)).toMatchObject({ phase: "between" });
    expect(lostAt).toBeLessThanOrEqual(T0 + 10_000 + 40_000);
    const state = stored(ctx);
    expect(ctx.alarmMs).toBe(
      Math.min(Number(field(state, "nextRoundAtMs")), Number(field(state, "leaderTakeoverAtMs"))),
    );
  });

  it("stores the ended state and retries a failed deletion", async () => {
    const { ctx, room } = await joinFirst();
    const endedAt = T0 + ROOM.IDLE_ROOM_MS;
    vi.setSystemTime(endedAt);
    ctx.statements.length = 0;
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const deleteFail = vi.spyOn(ctx.storage, "deleteAll").mockRejectedValueOnce(new Error("no storage"));
    await expect(room.alarm()).rejects.toThrow("no storage");
    expect(ctx.deleted).toBe(0);
    expect(stored(ctx)).toMatchObject({ ended: true, deleteFailures: 1 });
    expect(changes(ctx).filter((query) => query.startsWith("UPDATE"))).toHaveLength(2);
    expect(ctx.alarmMs).toBe(endedAt + 60_000);
    expect(spy).toHaveBeenCalled();
    vi.setSystemTime(ctx.alarmMs ?? endedAt);
    await room.alarm();
    expect(ctx.deleted).toBe(1);
    expect(ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
    expect(ctx.alarmMs).toBeNull();
    deleteFail.mockRestore();
    spy.mockRestore();
  });

  it("deletes what is left of an unreadable room and frees its code when its alarm rings", async () => {
    const allowance = testAllowance();
    const { ctx } = await openRoom(allowance);
    expect(await allowance.list.object.resolveCode(CODE)).toBe(ctx.id.name ?? "");
    ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run("{not room");
    // The host has no alarm set while it runs the handler of one.
    vi.spyOn(ctx.storage, "getAlarm").mockResolvedValue(null);
    await new MultiplayerRoom(ctx, allowance.env).alarm();
    expect(ctx.deleted).toBe(1);
    expect(await allowance.list.object.resolveCode(CODE)).toBeNull();
  });

  it("deletes an unreadable room row and frees its code", async () => {
    const { ctx } = await openRoom();
    ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run("{not room");
    const fresh = new MultiplayerRoom(ctx, testEnv());
    const missing = await fresh.fetch(
      new Request(`https://game.example/api/rooms/${CODE}`, { headers: { Upgrade: "websocket" } }),
    );
    expect(missing.status).toBe(404);
    expect(ctx.database.prepare("SELECT COUNT(*) AS n FROM room").get()).toEqual({ n: 0 });
    expect(await fresh.create(createRequest(ctx, { nowMs: T0 + 10 }))).toEqual({ ok: true, code: CODE });
    expect(stored(ctx)).toMatchObject({ code: CODE, hillIds: [HILL] });
  });
});

describe("the room allowance", () => {
  it("grants a network's rows until its day's limit and starts again on the next day", async () => {
    const ctx = createFakeDurableObjectState(ROOM_ALLOWANCE_NAME);
    const allowance = new RoomAllowance(ctx, {});
    const day = 1_700_000_000_000;
    const grants = ROOM.MAX_NETWORK_ROWS_PER_DAY / 1000;
    const outcomes = await Promise.all(Array.from({ length: grants }, () => allowance.grant("203.0.113.7", 1000, day)));
    expect(outcomes).toEqual(Array.from({ length: grants }, () => true));
    expect(await allowance.grant("203.0.113.7", 1, day)).toBe(false);
    expect(await allowance.grant("203.0.113.8", 1, day + 86_400_000)).toBe(true);
  });
});

describe("the Worker entry", () => {
  it("makes a room under its own network limit and answers other paths with an uncached 404", async () => {
    const rooms = new Map<string, { room: MultiplayerRoom; ctx: FakeDurableObjectState }>();
    const keys: string[] = [];
    const allowance = testAllowance();
    const env = {
      CHALLENGE_DAYS: { getByName: unusedDay },
      ROOMS: {
        getByName: (id: string) => {
          let known = rooms.get(id);
          if (known === undefined) {
            const ctx = createFakeDurableObjectState(id);
            known = { room: newRoom(ctx, allowance), ctx };
            rooms.set(id, known);
          }
          const made = known;
          return {
            create: (request: Parameters<MultiplayerRoom["create"]>[0]) => made.room.create(request),
            fetch: (request: Request) => Promise.resolve(made.room.fetch(request)),
            endIfEmpty: (owner: string, nowMs: number) => made.room.endIfEmpty(owner, nowMs),
          };
        },
      },
      ROOM_LIST: allowance.env.ROOM_LIST,
      ROOM_ALLOWANCE: allowance.env.ROOM_ALLOWANCE,
      API_LIMIT: rateLimit(),
      START_LIMIT: rateLimit(),
      ROOM_LIMIT: rateLimit(true, keys),
      JOIN_LIMIT: rateLimit(),
      LIST_LIMIT: rateLimit(),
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
    const allowance = testAllowance();
    const env = {
      CHALLENGE_DAYS: { getByName: unusedDay },
      ROOMS: { getByName: unusedRoom },
      ROOM_LIST: allowance.env.ROOM_LIST,
      ROOM_ALLOWANCE: allowance.env.ROOM_ALLOWANCE,
      API_LIMIT: rateLimit(),
      START_LIMIT: rateLimit(),
      ROOM_LIMIT: rateLimit(false),
      JOIN_LIMIT: rateLimit(false),
      LIST_LIMIT: rateLimit(false),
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
      ROOM_ALLOWANCE: allowance.env.ROOM_ALLOWANCE,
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
  it("hands the request's work to the execution context's waitUntil", async () => {
    const allowance = testAllowance();
    const env = {
      CHALLENGE_DAYS: { getByName: unusedDay },
      ROOMS: { getByName: unusedRoom },
      ROOM_LIST: allowance.env.ROOM_LIST,
      ROOM_ALLOWANCE: allowance.env.ROOM_ALLOWANCE,
      API_LIMIT: rateLimit(),
      START_LIMIT: rateLimit(),
      ROOM_LIMIT: rateLimit(),
      JOIN_LIMIT: rateLimit(),
      LIST_LIMIT: rateLimit(),
    };
    const waited: Promise<unknown>[] = [];
    const response = await worker.fetch(new Request("https://game.example/nope"), env, {
      waitUntil: (promise) => {
        waited.push(promise);
      },
    });
    expect(response.status).toBe(404);
    expect(waited).toHaveLength(1);
    expect(await waited[0]).toBe(response);
  });
});

describe("the test host", () => {
  it("gives the Worker the stand-in Durable Object class", () => {
    expect(typeof DurableObject).toBe("function");
  });
});
