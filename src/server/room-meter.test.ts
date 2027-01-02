import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { OWN_HILLS } from "../game/hill-choice";
import { ROOM, utcDayOf } from "../multiplayer/room-rules";
import { encodeInputs } from "../storage/input-codec";
import { ROOM_CLOSE_CODES } from "./room-session";
import { installCloudflareGlobals, type FakeWebSocket } from "./test-support/cloudflare-workers";
import {
  KEY1,
  KEY2,
  T0,
  connect,
  hello,
  makeRoomByApi,
  meterOf,
  openRoom,
  stored,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import { MultiplayerRoom } from "./worker";

function patchMeter(ctx: Parameters<typeof stored>[0], patch: Partial<ReturnType<typeof meterOf>>): void {
  const state = storedRecord(ctx);
  if (state === null) throw new Error("no room to patch");
  const meter = { ...meterOf(ctx), ...patch };
  ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify({ ...state, meter }));
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

async function joinAs(world: Awaited<ReturnType<typeof makeRoomByApi>>, key: string, name: string, atMs: number) {
  const ws = await connect(world.ctx, world.room, atMs);
  await hello(world.room, ws, key, name, atMs);
  return ws;
}

async function startAndJump(world: Awaited<ReturnType<typeof makeRoomByApi>>, leader: FakeWebSocket) {
  vi.setSystemTime(T0 + 100);
  await world.room.webSocketMessage(leader, JSON.stringify({ type: "start" }));
  const view = field(leader.lastMessage(), "view");
  const seed = field(view, "seed");
  const startsAtMs = field(view, "roundStartsAtMs");
  const hillId = field(view, "hillId");
  if (typeof seed !== "number" || typeof startsAtMs !== "number" || typeof hillId !== "string")
    throw new TypeError("no round");
  const { inputs, logic } = pilotJump(hillId, seed, 1);
  vi.setSystemTime(startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
  await world.room.webSocketMessage(leader, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
  const state = storedRecord(world.ctx);
  if (state === null) throw new Error("no room");
  expect(state["phase"]).toBe("between");
  return { state, nextRound: Number(state["nextRoundAtMs"]) };
}

const DAY_MS = 86_400_000;
/** As far apart as the chat lines that keep a room open can be with room to spare under its idle limit. */
const CHAT_EVERY_MS = 29 * 60_000;

describe("the meter of a room", () => {
  it("pays for a day of idle leaders in a break kept open by chat alone, and still ends when the chat does", async () => {
    const world = await makeRoomByApi();
    const { ctx, room, allowance } = world;
    const players = [
      { key: KEY1, name: "Ala" },
      { key: KEY2, name: "Ola" },
    ] as const;
    const sockets: [FakeWebSocket, FakeWebSocket] = [
      await joinAs(world, KEY1, "Ala", T0 + 10),
      await joinAs(world, KEY2, "Ola", T0 + 20),
    ];
    const send = (message: object): Promise<void> => room.webSocketMessage(sockets[0], JSON.stringify(message));
    let now = T0 + 30;
    let spoke = now;
    let renewals = 0;
    const state = () => storedRecord(ctx);
    const ringAt = async (atMs: number): Promise<void> => {
      now = atMs;
      vi.setSystemTime(now);
      // The games ping as they do in a round, or the room would take them for lost.
      for (const ws of sockets) ctx.ping(ws, now);
      await room.alarm();
    };
    /** Joins again a player the room asked to renew, as the game does on its own, and says whether it did. */
    const rejoin = async (who: 0 | 1): Promise<boolean> => {
      const old = sockets[who];
      if (!old.closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.renew)) return false;
      // The answer to the close is what stores the time of the last chat line.
      old.answerClose();
      await room.webSocketClose(old, ROOM_CLOSE_CODES.renew, "renew");
      now += 100;
      sockets[who] = await joinAs(world, players[who].key, players[who].name, now);
      renewals += 1;
      return true;
    };
    /** A line said over the end of the day only renews the connection, so it is said again. */
    const chat = async (): Promise<void> => {
      vi.setSystemTime(now);
      await send({ type: "chat", text: "still here" });
      const renewed = await rejoin(0);
      if (renewed) await send({ type: "chat", text: "still here" });
      spoke = now;
    };
    const playUntilBreak = async (): Promise<void> => {
      if (state()?.["phase"] === "between" && state()?.["nextRoundAtMs"] === null) return;
      await ringAt(Number(ctx.alarmMs));
      await playUntilBreak();
    };
    /** Rings and talks until \`untilMs\`, and counts how often the lead passed. */
    const idleUntil = async (untilMs: number, passes = 0): Promise<number> => {
      if (now >= untilMs) return passes;
      const host = state()?.["hostId"];
      if (Number(ctx.alarmMs) < spoke + CHAT_EVERY_MS) {
        await ringAt(Number(ctx.alarmMs));
        await rejoin(0);
        await rejoin(1);
      } else {
        now = spoke + CHAT_EVERY_MS;
        await chat();
      }
      return idleUntil(untilMs, passes + (state()?.["hostId"] === host ? 0 : 1));
    };
    const ringUntilDeleted = async (): Promise<void> => {
      if (ctx.deleted > 0) return;
      await ringAt(Number(ctx.alarmMs));
      await ringUntilDeleted();
    };

    vi.setSystemTime(now);
    await send({ type: "settings", hillIds: OWN_HILLS.slice(0, 2).map((hill) => hill.id), doubleCup: false });
    await send({ type: "start" });
    await playUntilBreak();
    const rowsBefore = ctx.rowsWritten;
    await chat();
    const passes = await idleUntil(now + DAY_MS);

    expect(state()).toMatchObject({ ended: false, phase: "between" });
    expect(ctx.deleted).toBe(0);
    // A pass is a row and an alarm, at most one in five minutes.
    expect(passes).toBeLessThanOrEqual(DAY_MS / ROOM.LEADER_IDLE_BREAK_MS);
    expect(passes).toBeGreaterThan(200);
    expect(renewals).toBeGreaterThan(0);
    // So 576 rows a day at most, and joining again at the end of a day adds under 100.
    expect(ctx.rowsWritten - rowsBefore).toBeLessThan(700);
    expect(meterOf(ctx).spent).toBeLessThanOrEqual(meterOf(ctx).granted);
    const granted = allowance.grants.reduce((sum, grant) => sum + grant.rows, 0);
    expect(granted).toBeLessThanOrEqual(ROOM.MAX_NETWORK_ROWS_PER_DAY / 5);

    await ringUntilDeleted();
    expect(now).toBeLessThanOrEqual(spoke + ROOM.IDLE_ROOM_MS);
  });

  it("counts its row and alarm in the meter and keeps it across a restart in the middle of a round", async () => {
    const world = await makeRoomByApi();
    const host = await joinAs(world, KEY1, "Ala", T0 + 10);
    const guest = await joinAs(world, KEY2, "Ola", T0 + 20);
    vi.setSystemTime(T0 + 1000);
    await world.room.webSocketMessage(host, JSON.stringify({ type: "start" }));
    const view = field(host.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    const hillId = field(view, "hillId");
    if (typeof seed !== "number" || typeof startsAtMs !== "number" || typeof hillId !== "string")
      throw new TypeError("no round");
    const first = pilotJump(hillId, seed, 1);
    vi.setSystemTime(startsAtMs + (first.logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
    await world.room.webSocketMessage(
      host,
      JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(first.inputs) }),
    );
    const before = meterOf(world.ctx);
    expect(before.spent).toBeGreaterThanOrEqual(world.ctx.rowsWritten);

    const restarted = world.ctx.restart(true);
    const room = new MultiplayerRoom(restarted, world.allowance.env);
    const second = pilotJump(hillId, seed, 2);
    vi.setSystemTime(startsAtMs + (second.logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1001);
    await room.webSocketMessage(guest, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(second.inputs) }));
    const after = meterOf(world.ctx);
    expect(after.granted).toBe(before.granted);
    expect(after.spent).toBe(before.spent + 1);
    expect(after.spent).toBeGreaterThanOrEqual(world.ctx.rowsWritten);
    expect(stored(world.ctx)).toMatchObject({ phase: "between" });
  });

  it("counts making and deleting a room and a silent join within their grants", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    expect(made.ctx.rowsWritten).toBe(4);
    expect(allowance.grants).toEqual([
      { network: "203.0.113.7", rows: ROOM.MAKE_ROOM_ROWS, nowMs: T0, outcome: "granted" },
    ]);
    vi.setSystemTime(T0 + 10);
    const before = made.ctx.rowsWritten;
    await connect(made.ctx, made.room, T0 + 10);
    expect(made.ctx.rowsWritten - before).toBe(2);
    expect(meterOf(made.ctx).spent).toBeGreaterThanOrEqual(made.ctx.rowsWritten);
    expect(meterOf(made.ctx).spent).toBeLessThanOrEqual(meterOf(made.ctx).granted);
    expect(allowance.grants.map((grant) => grant.rows)).toEqual([ROOM.MAKE_ROOM_ROWS, ROOM.TOP_UP_ROWS]);

    const stale = await makeRoomByApi(testAllowance(), T0);
    const deletedBefore = stale.ctx.rowsWritten;
    vi.setSystemTime(T0 + ROOM.IDLE_ROOM_MS);
    await stale.room.alarm();
    expect(stale.ctx.deleted).toBe(1);
    expect(stale.ctx.rowsWritten - deletedBefore).toBe(3);
    expect(stale.ctx.rowsWritten).toBeLessThanOrEqual(ROOM.MAKE_ROOM_ROWS);
  });

  it("keeps both grants when two joins at once both need a top-up", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    const original = allowance.object.grant.bind(allowance.object);
    let waiting = 0;
    const gate = Promise.withResolvers<void>();
    const grant = vi.spyOn(allowance.object, "grant").mockImplementation(async (network, rows, nowMs) => {
      waiting += 1;
      if (waiting === 2) gate.resolve();
      await gate.promise;
      return original(network, rows, nowMs);
    });
    await Promise.all([connect(made.ctx, made.room, T0 + 10), connect(made.ctx, made.room, T0 + 10)]);
    grant.mockRestore();
    expect(made.ctx.getWebSockets()).toHaveLength(2);
    expect(meterOf(made.ctx).granted).toBe(ROOM.MAKE_ROOM_ROWS + 2 * ROOM.TOP_UP_ROWS);
    expect(allowance.grants.filter((one) => one.rows === ROOM.TOP_UP_ROWS)).toHaveLength(2);
    expect(meterOf(made.ctx).spent).toBeGreaterThanOrEqual(made.ctx.rowsWritten);
    expect(meterOf(made.ctx).spent).toBeLessThanOrEqual(meterOf(made.ctx).granted);
  });

  it("renews a low connection with 4010 after answering it, only outside a round", async () => {
    const world = await makeRoomByApi();
    const ws = await joinAs(world, KEY1, "Ala", T0 + 10);
    patchMeter(world.ctx, { spent: meterOf(world.ctx).granted - 10 });
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(
      ws.messages().some((message) => {
        const view = field(message, "view");
        const players = field(view, "players");
        return (
          field(message, "type") === "room" &&
          Array.isArray(players) &&
          players.some((player) => field(player, "own") === true && field(player, "ready") === true)
        );
      }),
    ).toBe(true);
    expect(stored(world.ctx)).toMatchObject({
      players: [{ name: "Ala", ready: true, connected: false }],
    });
  });

  it("does not start a round that does not fit and closes the leader with 4010", async () => {
    const world = await makeRoomByApi();
    const ws = await joinAs(world, KEY1, "Ala", T0 + 10);
    patchMeter(world.ctx, { spent: meterOf(world.ctx).granted - 10 });
    const writes = world.ctx.rowsWritten;
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(stored(world.ctx)).toMatchObject({ phase: "lobby" });
    expect(world.ctx.rowsWritten).toBe(writes);

    const fits = await makeRoomByApi();
    const leader = await joinAs(fits, KEY1, "Ala", T0 + 10);
    patchMeter(fits.ctx, { spent: meterOf(fits.ctx).granted - (ROOM.ROUND_WORST_ROWS + ROOM.DELETE_ROWS) });
    vi.setSystemTime(T0 + 100);
    await fits.room.webSocketMessage(leader, JSON.stringify({ type: "start" }));
    expect(stored(fits.ctx)).toMatchObject({ phase: "round" });
    expect(leader.closeCalls).toEqual([]);
  });

  it("does not write from an earlier day's grant outside a round, closes with 4010, and a join tops up", async () => {
    const world = await makeRoomByApi();
    const ws = await joinAs(world, KEY1, "Ala", T0 + 10);
    const today = Math.floor((T0 + 10) / 86_400_000);
    patchMeter(world.ctx, { day: today - 1, granted: 1000, spent: 5 });
    const writes = world.ctx.rowsWritten;
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    expect(world.ctx.rowsWritten).toBe(writes);
    expect(stored(world.ctx)).toMatchObject({ players: [{ ready: false }] });

    ws.answerClose();
    const grants = world.allowance.grants.length;
    const back = await connect(world.ctx, world.room, T0 + 200);
    expect(world.allowance.grants.length).toBe(grants + 1);
    expect(world.allowance.grants.at(-1)?.rows).toBe(ROOM.TOP_UP_ROWS);
    expect(meterOf(world.ctx)).toMatchObject({ day: today, granted: 5 + ROOM.TOP_UP_ROWS });
    await hello(world.room, back, KEY1, "Ala", T0 + 201);
    expect(stored(world.ctx)).toMatchObject({
      hostId: field(stored(world.ctx), "hostId"),
      players: [{ name: "Ala", connected: true }],
    });
  });

  it("lets a player leave on an earlier day's grant", async () => {
    const world = await makeRoomByApi();
    const host = await joinAs(world, KEY1, "Ala", T0 + 10);
    await joinAs(world, KEY2, "Ola", T0 + 20);
    patchMeter(world.ctx, { day: meterOf(world.ctx).day - 1 });
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(host, JSON.stringify({ type: "leave" }));
    expect(field(stored(world.ctx), "players")).toMatchObject([{ name: "Ola" }]);
    expect(meterOf(world.ctx).spent).toBeGreaterThanOrEqual(world.ctx.rowsWritten);
  });

  it("sets an alarm again once it is a minute late, and only once", async () => {
    const world = await makeRoomByApi();
    const ws = await joinAs(world, KEY1, "Ala", T0 + 10);
    const alarmAt = Number(storedRecord(world.ctx)?.["alarmAtMs"]);
    const alarms = world.ctx.setAlarms.length;
    const ready = async (atMs: number, value: boolean): Promise<void> => {
      vi.setSystemTime(atMs);
      await world.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: value }));
    };
    await ready(alarmAt + 30_000, true);
    expect(world.ctx.setAlarms).toHaveLength(alarms);
    await ready(alarmAt + 61_000, false);
    await ready(alarmAt + 62_000, true);
    expect(world.ctx.setAlarms).toHaveLength(alarms + 1);
    expect(meterOf(world.ctx).spent).toBeGreaterThanOrEqual(world.ctx.rowsWritten);
  });

  it("lets an earlier day's grant finish a round already being played and delete the room", async () => {
    const world = await makeRoomByApi();
    const ws = await joinAs(world, KEY1, "Ala", T0 + 10);
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
    const view = field(ws.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    const hillId = field(view, "hillId");
    if (typeof seed !== "number" || typeof startsAtMs !== "number" || typeof hillId !== "string")
      throw new TypeError("no round");
    const today = Math.floor((T0 + 100) / 86_400_000);
    patchMeter(world.ctx, { day: today - 1 });
    const writes = world.ctx.rowsWritten;
    const { inputs, logic } = pilotJump(hillId, seed, 1);
    vi.setSystemTime(startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
    await world.room.webSocketMessage(ws, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
    expect(stored(world.ctx)).toMatchObject({
      phase: "between",
      players: [{ jumps: [{ inputs: encodeInputs(inputs) }, null] }],
    });
    expect(world.ctx.rowsWritten).toBeGreaterThan(writes);
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    vi.setSystemTime(T0 + ROOM.IDLE_ROOM_MS);
    await world.room.alarm();
    expect(world.ctx.deleted).toBe(1);
  });

  it("ends the room and deletes its data on a hard stop when the next write and deletion do not fit", async () => {
    const world = await makeRoomByApi();
    const ws = await joinAs(world, KEY1, "Ala", T0 + 10);
    patchMeter(world.ctx, { spent: meterOf(world.ctx).granted - ROOM.DELETE_ROWS });
    const writes = world.ctx.rowsWritten;
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: true }));
    expect(ws.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.ended);
    expect(world.ctx.deleted).toBe(1);
    expect(world.ctx.database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
    expect(world.ctx.rowsWritten - writes).toBe(3);
  });

  it("retries a deletion that keeps failing after 1 minute, then twice as late, up to 6 hours", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const ws = await connect(ctx, room, T0);
    await hello(room, ws, KEY1, "Ala", T0);
    const endedAt = T0 + ROOM.IDLE_ROOM_MS;
    vi.setSystemTime(endedAt);
    const failure = new Error("no storage");
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    const deleteAll = vi.spyOn(ctx.storage, "deleteAll").mockRejectedValue(failure);
    let now = endedAt;
    const waits: number[] = [];
    const attempt = async (count: number): Promise<void> => {
      if (count >= 10) return;
      vi.setSystemTime(now);
      await expect(room.alarm()).rejects.toThrow("no storage");
      const next = ctx.alarmMs ?? now;
      waits.push(next - now);
      now = next;
      return attempt(count + 1);
    };
    await attempt(0);
    expect(waits.slice(0, 3)).toEqual([60_000, 120_000, 240_000]);
    expect(Math.max(...waits)).toBe(6 * 60 * 60_000);
    deleteAll.mockRestore();
    vi.setSystemTime(now);
    await room.alarm();
    expect(ctx.deleted).toBe(1);
    spy.mockRestore();
  });

  it("keeps every write of the room object in the one storage module", () => {
    const file = readFileSync("src/server/worker.ts", "utf8");
    const start = file.indexOf("export class MultiplayerRoom");
    const end = file.indexOf("type Operation =");
    const room = file.slice(start, end);
    expect(room).not.toMatch(/\.sql\.exec|\.setAlarm\s*\(|\.deleteAll\s*\(|createRoomStore/);
  });
});

describe("a round ended by the leave of the last awaited player", () => {
  it("renews another player of a room that has few rows left", async () => {
    const world = await makeRoomByApi();
    const leader = await joinAs(world, KEY1, "Ala", T0 + 10);
    const guest = await joinAs(world, KEY2, "Ola", T0 + 20);
    vi.setSystemTime(T0 + 100);
    await world.room.webSocketMessage(leader, JSON.stringify({ type: "start" }));
    const view = field(leader.lastMessage(), "view");
    const seed = field(view, "seed");
    const startsAtMs = field(view, "roundStartsAtMs");
    const hillId = field(view, "hillId");
    if (typeof seed !== "number" || typeof startsAtMs !== "number" || typeof hillId !== "string")
      throw new TypeError("no round");
    const { inputs, logic } = pilotJump(hillId, seed, 1);
    vi.setSystemTime(startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
    await world.room.webSocketMessage(leader, JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }));
    expect(storedRecord(world.ctx)?.["phase"]).toBe("round");
    patchMeter(world.ctx, { spent: meterOf(world.ctx).granted - 90 });
    await world.room.webSocketMessage(guest, JSON.stringify({ type: "leave" }));
    expect(storedRecord(world.ctx)).toMatchObject({ phase: "between" });
    expect(leader.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
  });
});

describe("a round started by the alarm", () => {
  it("does not start without the rows, renews the leader, and starts 60 s after the leader leads again", async () => {
    const world = await makeRoomByApi();
    const leader = await joinAs(world, KEY1, "Ala", T0 + 10);
    const { state, nextRound } = await startAndJump(world, leader);
    const meter = meterOf(world.ctx);
    const low = {
      ...state,
      meter: { ...meter, granted: meter.spent + ROOM.ROUND_WORST_ROWS + ROOM.DELETE_ROWS - 1 },
    };
    world.ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(low));
    vi.setSystemTime(nextRound);
    await world.room.alarm();
    expect(storedRecord(world.ctx)).toMatchObject({ phase: "between", nextRoundAtMs: null });
    expect(leader.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    leader.answerClose();
    vi.setSystemTime(nextRound + 1_000);
    const back = await connect(world.ctx, world.room, nextRound + 1_000);
    await hello(world.room, back, KEY1, "Ala", nextRound + 1_000);
    expect(storedRecord(world.ctx)?.["nextRoundAtMs"]).toBe(nextRound + 1_000 + ROOM.NEXT_ROUND_MS);
    vi.setSystemTime(nextRound + 1_000 + ROOM.NEXT_ROUND_MS);
    await world.room.alarm();
    expect(storedRecord(world.ctx)).toMatchObject({ phase: "round", round: 2 });
  });
  it("does not start the automatic next round on an earlier day's grant and renews the leader", async () => {
    const world = await makeRoomByApi();
    const leader = await joinAs(world, KEY1, "Ala", T0 + 10);
    const { nextRound } = await startAndJump(world, leader);
    patchMeter(world.ctx, { day: utcDayOf(nextRound) - 1 });
    vi.setSystemTime(nextRound);
    await world.room.alarm();
    expect(storedRecord(world.ctx)).toMatchObject({ phase: "between", nextRoundAtMs: null });
    expect(leader.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
  });
});
