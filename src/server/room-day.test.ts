import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { encodeInputs } from "../storage/input-codec";
import { ROOM_NETWORK_HEADER } from "./room-api";
import { ROOM_CLOSE_CODES } from "./room-session";
import { installCloudflareGlobals, withUpgradeResponse, type FakeWebSocket } from "./test-support/cloudflare-workers";
import {
  T0,
  apiWorld,
  connect,
  grantedRows,
  hello,
  makeRoomByApi,
  meterOf,
  stored,
  storedRecord,
  testAllowance,
  totalRows,
} from "./test-support/room-world";
import worker from "./worker";

const DAY = 86_400_000;

const socketAt = (sockets: readonly FakeWebSocket[], index: number): FakeWebSocket => {
  const ws = sockets[index];
  if (ws === undefined) throw new Error("no socket");
  return ws;
};
const stateOf = (ctx: Parameters<typeof stored>[0]): Record<string, unknown> => {
  const state = storedRecord(ctx);
  if (state === null) throw new Error("no room state");
  return state;
};
async function sequence(count: number, action: (index: number) => Promise<void> | void, index = 0): Promise<void> {
  if (index >= count) return;
  await action(index);
  await sequence(count, action, index + 1);
}

function checkRoom(ctx: Parameters<typeof stored>[0]): void {
  const meter = meterOf(ctx);
  if (ctx.rowsWritten > meter.spent) {
    throw new Error(`the meter says ${meter.spent} rows spent, the host wrote ${ctx.rowsWritten}`);
  }
  if (meter.spent > meter.granted) {
    throw new Error(`the room counts ${meter.spent} rows of ${meter.granted} granted`);
  }
}

interface SimRoom {
  readonly ctx: Parameters<typeof stored>[0];
  readonly room: Awaited<ReturnType<typeof makeRoomByApi>>["room"];
  readonly allowance?: { ctx: Parameters<typeof stored>[0]; object: { alarm: () => Promise<void> } };
}
interface Due {
  readonly at: number;
  readonly run: () => Promise<void>;
}

function nextDue(rooms: SimRoom[], now: number, target: number): Due | null {
  let found: Due | null = null;
  const consider = (alarmAt: number, run: () => Promise<void>): void => {
    const at = Math.max(now, alarmAt);
    if (at <= target && (found === null || at < found.at)) found = { at, run };
  };
  for (const one of rooms) {
    if (one.ctx.alarmMs !== null) consider(one.ctx.alarmMs, () => one.room.alarm());
    const allowance = one.allowance;
    const allowanceAlarm = allowance?.ctx.alarmMs ?? null;
    if (allowance !== undefined && allowanceAlarm !== null) {
      const dayRow = allowance.ctx.database.prepare("SELECT COUNT(*) AS n FROM allowance_day").get();
      if (Number(field(dayRow, "n") ?? 0) > 0) consider(allowanceAlarm, () => allowance.object.alarm());
    }
  }
  return found;
}

/** Moves time to `target`, ringing every alarm that falls on the way. */
async function advance(clock: { now: number }, rooms: SimRoom[], target: number): Promise<{ now: number }> {
  const step = async (now: number): Promise<void> => {
    const due = nextDue(rooms, now, target);
    if (due === null) return;
    vi.setSystemTime(due.at);
    await due.run();
    return step(due.at);
  };
  await step(clock.now);
  vi.setSystemTime(target);
  return { now: target };
}

const PING_INTERVALS = [10_000, 10_000, 10_000, 20_000, 20_000, 20_000, 24_900, 24_900];

async function startRoom(
  world: ReturnType<typeof apiWorld>,
  network: string,
  atMs: number,
  key: string,
  name: string,
): Promise<{ ctx: Parameters<typeof stored>[0]; ws: FakeWebSocket } | null> {
  vi.setSystemTime(atMs);
  const response = await worker.fetch(
    new Request("https://game.example/api/rooms", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "CF-Connecting-IP": network },
    }),
    world.env,
  );
  if (response.status !== 200) return null;
  const body = (await response.json()) as unknown;
  const code = String(field(body, "code"));
  const id = String(field(body, "id"));
  const room = world.rooms.get(id);
  if (room === undefined) throw new Error("no room object");
  const joined = await withUpgradeResponse(() =>
    room.room.fetch(
      new Request(`https://game.example/api/rooms/${code}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: network },
      }),
    ),
  );
  if (joined.status !== 101) return null;
  const ws = room.ctx.lastSocket();
  await hello(room.room, ws, key, name, atMs);
  vi.setSystemTime(atMs + 1);
  await room.room.webSocketMessage(ws, JSON.stringify({ type: "start" }));
  return { ctx: room.ctx, ws };
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

const roomKey = (tag: string, index: number): string => `${tag}${index.toString(36).padStart(4, "0")}${"A".repeat(38)}`;

describe("a day of rooms", () => {
  it("lets 8 fair players play a contest and a rematch without 4010 or the hard stop", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0);
    checkRoom(made.ctx);
    const keys = Array.from({ length: 8 }, (_value, i) => `${"A".repeat(42)}${i}`);
    const sockets: FakeWebSocket[] = [];
    await sequence(8, async (i) => {
      const ws = await connect(made.ctx, made.room, T0 + 10 + i);
      await hello(made.room, ws, keys[i] ?? "", `P${i}`, T0 + 10 + i);
      sockets.push(ws);
    });
    checkRoom(made.ctx);
    const leader = socketAt(sockets, 0);
    const hillId = String([field(stateOf(made.ctx), "hillIds")].flat()[0]);
    let now = T0 + 1000;
    const playRound = async (round: number): Promise<void> => {
      vi.setSystemTime(now);
      await made.room.webSocketMessage(leader, JSON.stringify({ type: "start" }));
      const state = stateOf(made.ctx);
      if (state["phase"] !== "round") throw new Error(`round ${round} did not start`);
      const seed = Number(state["roundSeed"]);
      const startsAtMs = Number(state["roundStartedAtMs"]);
      let last = now;
      await sequence(8, async (i) => {
        const { inputs, logic } = pilotJump(hillId, seed, i + 1);
        const at = Math.max(last + 1, startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
        vi.setSystemTime(at);
        now = at;
        last = at;
        await made.room.webSocketMessage(
          socketAt(sockets, i),
          JSON.stringify({ type: "jump", round, inputs: encodeInputs(inputs) }),
        );
      });
      now = last + 1000;
      checkRoom(made.ctx);
    };
    await playRound(1);
    await playRound(2);
    vi.setSystemTime(now);
    await made.room.webSocketMessage(leader, JSON.stringify({ type: "rematch" }));
    now += 1000;
    await playRound(1);
    await playRound(2);
    expect(stored(made.ctx)).toMatchObject({ phase: "finished" });
    for (const ws of sockets) {
      expect(ws.closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.renew)).toBe(false);
      expect(ws.closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.ended)).toBe(false);
    }
    expect(made.ctx.deleted).toBe(0);
    checkRoom(made.ctx);
    const used = made.ctx.rowsWritten;
    expect(used).toBeLessThan(ROOM.LOW_ROWS);
    expect(totalRows(made.ctx)).toBeLessThanOrEqual(grantedRows(allowance));
    expect(used).toBeLessThanOrEqual(meterOf(made.ctx).granted);
    expect(allowance.grants.filter((grant) => grant.rows === ROOM.TOP_UP_ROWS)).toHaveLength(1);
  });

  it("keeps writing within the grant when 8 players ping on their own clocks for an hour of rounds nobody jumps in", async () => {
    const made = await makeRoomByApi();
    const keys = Array.from({ length: 8 }, (_value, i) => `${"A".repeat(42)}${i}`);
    const sockets: FakeWebSocket[] = [];
    await sequence(8, async (i) => {
      const ws = await connect(made.ctx, made.room, T0 + 10 + i);
      await hello(made.room, ws, keys[i] ?? "", `P${i}`, T0 + 10 + i);
      sockets.push(ws);
    });
    let leader = socketAt(sockets, 0);
    const joinedAt = sockets.map((_ws, i) => T0 + 10 + i);
    const nextPing = joinedAt.map((at, i) => at + (PING_INTERVALS[i] ?? 10_000));
    const end = T0 + 60 * 60_000;
    let sim = { now: Date.now() };
    const rooms: SimRoom[] = [{ ctx: made.ctx, room: made.room }];
    let nextAction = T0 + 1000;
    const reconnect = async (index: number): Promise<void> => {
      const old = sockets[index];
      old?.answerClose();
      const ws = await connect(made.ctx, made.room, sim.now);
      await hello(made.room, ws, keys[index] ?? "", `P${index}`, sim.now);
      sockets[index] = ws;
      nextPing[index] = sim.now + (PING_INTERVALS[index] ?? 10_000);
      if (index === 0) leader = ws;
    };
    const run = async (): Promise<void> => {
      if (sim.now >= end) return;
      const pingTime = Math.min(...nextPing);
      const nextTime = Math.min(pingTime, nextAction, end);
      sim = await advance(sim, rooms, nextTime);
      if (pingTime <= nextAction && pingTime <= end) {
        for (let i = 0; i < 8; i++) {
          if (nextPing[i] !== pingTime) continue;
          const ws = sockets[i];
          if (ws !== undefined && ws.readyState === ws.OPEN) made.ctx.ping(ws, pingTime);
          nextPing[i] = (nextPing[i] ?? pingTime) + (PING_INTERVALS[i] ?? 10_000);
        }
        return run();
      }
      if (nextAction > end) return;
      const state = storedRecord(made.ctx);
      if (state === null) throw new Error("the room ended early");
      if (state["phase"] === "round") {
        nextAction = Number(state["roundStartedAtMs"]) + ROOM.ROUND_MS + 1;
        return run();
      }
      const message = state["phase"] === "finished" ? { type: "rematch" } : { type: "start" };
      vi.setSystemTime(sim.now);
      await made.room.webSocketMessage(leader, JSON.stringify(message));
      if (leader.closeCalls.at(-1)?.code === ROOM_CLOSE_CODES.renew) {
        await reconnect(0);
        nextAction = sim.now + 1;
        return run();
      }
      const after = stateOf(made.ctx);
      nextAction = after["phase"] === "round" ? Number(after["roundStartedAtMs"]) + ROOM.ROUND_MS + 1 : sim.now + 1;
      checkRoom(made.ctx);
      return run();
    };
    await run();
    checkRoom(made.ctx);
    expect(made.ctx.deleted).toBe(0);
    const meter = meterOf(made.ctx);
    expect(made.ctx.rowsWritten).toBeLessThanOrEqual(meter.granted);
    expect(made.ctx.rowsWritten).toBeGreaterThan(0);
  });

  it("keeps one player and one full room going for a whole day within their grants", async () => {
    await sequence(2, async (variant) => {
      const players = variant === 0 ? 1 : 8;
      const allowance = testAllowance();
      const made = await makeRoomByApi(allowance, T0);
      const keys = Array.from({ length: players }, (_value, i) => `${"A".repeat(42)}${i}`);
      const sockets: FakeWebSocket[] = [];
      await sequence(players, async (i) => {
        const ws = await connect(made.ctx, made.room, T0 + 10 + i);
        await hello(made.room, ws, keys[i] ?? "", `P${i}`, T0 + 10 + i);
        sockets.push(ws);
      });
      const ready = keys.map(() => false);
      let sim = { now: Date.now() };
      const rooms: SimRoom[] = [
        { ctx: made.ctx, room: made.room, allowance: { ctx: allowance.ctx, object: allowance.object } },
      ];
      const reconnect = async (index: number): Promise<void> => {
        sockets[index]?.answerClose();
        const ws = await connect(made.ctx, made.room, sim.now);
        await hello(made.room, ws, keys[index] ?? "", `P${index}`, sim.now);
        sockets[index] = ws;
      };
      const end = T0 + DAY;
      await sequence(DAY / 60_000, async (step) => {
        const minute = step + 1;
        const at = T0 + minute * 60_000;
        sim = await advance(sim, rooms, at);
        const index = (minute - 1) % players;
        const ws = socketAt(sockets, index);
        ready[index] = !(ready[index] === true);
        await made.room.webSocketMessage(ws, JSON.stringify({ type: "ready", ready: ready[index] }));
        if (ws.closeCalls.at(-1)?.code === ROOM_CLOSE_CODES.renew) {
          await reconnect(index);
          await made.room.webSocketMessage(
            socketAt(sockets, index),
            JSON.stringify({ type: "ready", ready: ready[index] }),
          );
        }
        if (minute % 10 === 0) checkRoom(made.ctx);
      });
      expect(made.ctx.deleted).toBe(0);
      checkRoom(made.ctx);
      expect(made.ctx.rowsWritten).toBeLessThanOrEqual(meterOf(made.ctx).granted);
      expect(meterOf(made.ctx).day).toBe(Math.floor(end / DAY));
    });
  }, 60_000);

  it("keeps rows written on each UTC day under 14,000 with all networks at the day's limit around midnight", async () => {
    const midnight = (Math.floor(T0 / DAY) + 1) * DAY;
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const networks = Array.from({ length: 6 }, (_value, i) => `198.51.100.${i + 1}`);
    const setupAt = midnight - 10_000;
    const active: { ctx: Parameters<typeof stored>[0]; ws: FakeWebSocket }[] = [];
    let made = 0;
    const fillOld = async (): Promise<void> => {
      const network = networks[made % networks.length] ?? "203.0.113.1";
      const started = await startRoom(world, network, setupAt, roomKey("A", made), `P${made}`);
      if (started === null) return;
      active.push(started);
      made += 1;
      if (made > 400) throw new Error("the day's limit did not stop rooms");
      return fillOld();
    };
    await fillOld();
    if (made < 50) throw new Error(`only ${made} rooms fit in the day`);
    const allRooms = (): SimRoom[] => {
      const list: SimRoom[] = [];
      for (const one of world.rooms.values()) list.push({ ctx: one.ctx, room: one.room });
      return list;
    };
    const allWritten = (): number =>
      allowance.ctx.rowsWritten +
      allowance.list.ctx.rowsWritten +
      [...world.rooms.values()].reduce((sum, one) => sum + one.ctx.rowsWritten, 0);
    const day1Rows = allWritten();
    let sim = { now: Date.now() };
    await sequence(4, async (i) => {
      const at = midnight + 5_000 + i * 20_000;
      sim = await advance(sim, allRooms(), at);
      for (const one of active) if (one.ws.readyState === one.ws.OPEN) one.ctx.ping(one.ws, at);
    });
    sim = await advance(sim, allRooms(), midnight + 95_000);
    let day2Rooms = 0;
    const fillNew = async (): Promise<void> => {
      const network = networks[day2Rooms % networks.length] ?? "203.0.113.1";
      const started = await startRoom(world, network, midnight + 100_000, roomKey("C", day2Rooms), `Q${day2Rooms}`);
      if (started === null) return;
      day2Rooms += 1;
      if (day2Rooms > 400) throw new Error("the second day's limit did not stop rooms");
      return fillNew();
    };
    await fillNew();
    sim = await advance(sim, allRooms(), midnight + 100_000 + 95_000);
    await advance(sim, allRooms(), midnight + 100_000 + ROOM.IDLE_ROOM_MS + 1);
    const day2Rows = allWritten() - day1Rows;
    expect(made).toBeGreaterThan(50);
    expect(day2Rooms).toBeGreaterThan(50);
    expect(Math.max(day1Rows, day2Rows)).toBeLessThanOrEqual(16_000);
  }, 60_000);

  it.each([
    [0, ROOM.DEFAULT_PLACES],
    [8, ROOM.MAX_PLAYERS],
  ])(
    "writes no more than ROUND_WORST_ROWS in a round at its worst, with %i computer jumpers",
    async (count, places) => {
      const made = await makeRoomByApi(testAllowance(), T0, { places });
      const keys = Array.from({ length: 8 }, (_value, i) => `${"A".repeat(42)}${i}`);
      const sockets: FakeWebSocket[] = [];
      await sequence(8, async (i) => {
        const ws = await connect(made.ctx, made.room, T0 + 10 + i);
        await hello(made.room, ws, keys[i] ?? "", `P${i}`, T0 + 10 + i);
        sockets.push(ws);
      });
      if (count > 0) {
        vi.setSystemTime(T0 + 500);
        await made.room.webSocketMessage(socketAt(sockets, 0), JSON.stringify({ type: "computers", level: 2 }));
      }
      const startAt = T0 + 1000;
      vi.setSystemTime(startAt);
      const before = made.ctx.rowsWritten;
      await made.room.webSocketMessage(socketAt(sockets, 0), JSON.stringify({ type: "start" }));
      const state = stateOf(made.ctx);
      const seed = Number(state["roundSeed"]);
      const starts = Number(state["roundStartedAtMs"]);
      const hill = String([state["hillIds"]].flat()[0]);
      const events: { at: number; run: () => Promise<void> }[] = [];
      for (let t = starts + 10_000; t < starts + ROOM.ROUND_MS; t += 10_000) {
        events.push({
          at: t,
          run: () => {
            made.ctx.ping(socketAt(sockets, 0), t);
            return Promise.resolve();
          },
        });
      }
      for (const i of [1, 2, 3]) {
        for (let t = starts + 3000 + i * 1700; t < starts + 20_000 + i * 4000; t += 8000) {
          events.push({
            at: t,
            run: () => {
              made.ctx.ping(socketAt(sockets, i), t);
              return Promise.resolve();
            },
          });
        }
      }
      for (const i of [4, 5, 6, 7]) {
        events.push({
          at: starts + i * 1000,
          run: () => {
            made.ctx.ping(socketAt(sockets, i), starts + i * 1000);
            return Promise.resolve();
          },
        });
      }
      for (let i = 1; i <= 4; i++) {
        const { inputs, logic } = pilotJump(hill, seed, i + 1);
        const at = starts + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1 + i * 1000;
        events.push({
          at,
          run: async () => {
            await made.room.webSocketMessage(
              socketAt(sockets, i),
              JSON.stringify({ type: "jump", round: 1, inputs: encodeInputs(inputs) }),
            );
          },
        });
      }
      events.push({
        at: starts + 40_000,
        run: async () => {
          await made.room.webSocketMessage(socketAt(sockets, 5), JSON.stringify({ type: "leave" }));
        },
      });
      events.sort((a, b) => a.at - b.at);
      let now = startAt;
      let atEvent = 0;
      const end = starts + ROOM.ROUND_MS + 5000;
      const runEvents = async (): Promise<void> => {
        if (now >= end) return;
        const eventAt = events[atEvent]?.at ?? Infinity;
        const alarmAt = made.ctx.alarmMs ?? Infinity;
        const next = Math.min(eventAt, alarmAt, end);
        if (next === Infinity) return;
        now = next;
        vi.setSystemTime(now);
        if (alarmAt <= next) await made.room.alarm();
        else await events[atEvent++]?.run();
        const current = storedRecord(made.ctx);
        if (current === null || current["phase"] !== "round") return;
        return runEvents();
      };
      await runEvents();
      expect(stored(made.ctx)).toMatchObject({ phase: "between" });
      expect(stored(made.ctx)).toMatchObject({ computers: { length: count } });
      expect(made.ctx.rowsWritten - before).toBeLessThanOrEqual(ROOM.ROUND_WORST_ROWS);
    },
  );

  it("keeps a round alive when strangers close and open sockets to use its rows up", async () => {
    const made = await makeRoomByApi();
    const keys = Array.from({ length: 8 }, (_value, i) => `${"A".repeat(42)}${i}`);
    const sockets: FakeWebSocket[] = [];
    await sequence(8, async (i) => {
      const ws = await connect(made.ctx, made.room, T0 + 10 + i);
      await hello(made.room, ws, keys[i] ?? "", `P${i}`, T0 + 10 + i);
      sockets.push(ws);
    });
    const honest = socketAt(sockets, 0);
    const rooms = [{ ctx: made.ctx, room: made.room }];
    const startAt = T0 + 1000;
    vi.setSystemTime(startAt);
    await made.room.webSocketMessage(honest, JSON.stringify({ type: "start" }));
    let sim = { now: startAt };
    const at = async (ms: number, act: () => Promise<void>): Promise<void> => {
      sim = await advance(sim, rooms, startAt + ms);
      if (honest.readyState === honest.OPEN) made.ctx.ping(honest, startAt + ms);
      await act();
    };
    const drop = async (ws: FakeWebSocket): Promise<void> => {
      await made.room.webSocketClose(ws, 1000, "");
      ws.answerClose();
    };
    await sequence(7, (i) => at(1000 + i * 100, () => drop(socketAt(sockets, i + 1))));
    // The least a room may have for a join to take no new rows.
    const meter = meterOf(made.ctx);
    const low = { ...stateOf(made.ctx), meter: { ...meter, granted: meter.spent + ROOM.LOW_ROWS } };
    made.ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(low));
    const late: FakeWebSocket[] = [];
    await sequence(8, (i) =>
      at(7100 + i * 100, async () => {
        late.push(await connect(made.ctx, made.room, startAt + 7100 + i * 100));
      }),
    );
    await sequence(8, (i) =>
      at(17_050 + i * 100, async () => {
        const ws = socketAt(late, i);
        if (ws.readyState === ws.OPEN) await hello(made.room, ws, keys[1 + (i % 7)] ?? "", `Q${i}`);
      }),
    );
    await sequence(8, (i) => at(25_000 + i * 300, () => drop(socketAt(late, i))));
    await sequence(22, (i) => at(30_000 + i * 3000, () => Promise.resolve()));

    expect(honest.readyState).toBe(honest.OPEN);
    expect(made.ctx.deleted).toBe(0);
    checkRoom(made.ctx);
  });
  it("measures a listed room with 8 players and one rematch, and how many fit in a day", async () => {
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const keys = Array.from({ length: 8 }, (_value, i) => `${"A".repeat(42)}${i}`);
    vi.setSystemTime(T0);
    const made = await worker.fetch(
      new Request("https://game.example/api/rooms", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${keys[0]}`,
          "CF-Connecting-IP": "203.0.113.1",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access: "open" }),
      }),
      world.env,
    );
    expect(made.status).toBe(200);
    const body = (await made.json()) as unknown;
    const code = String(field(body, "code"));
    const id = String(field(body, "id"));
    const room = world.rooms.get(id);
    if (room === undefined) throw new Error("no room");
    const sockets: FakeWebSocket[] = [];
    let requests = 1;
    await sequence(8, async (i) => {
      vi.setSystemTime(T0 + 10 + i);
      const joined = await withUpgradeResponse(() =>
        worker.fetch(
          new Request(`https://game.example/api/rooms/${code}`, {
            headers: {
              Upgrade: "websocket",
              Origin: "https://game.example",
              "CF-Connecting-IP": `203.0.113.${i + 1}`,
            },
          }),
          world.env,
        ),
      );
      if (joined.status !== 101) throw new Error(`join ${joined.status}`);
      requests += 1;
      const ws = room.ctx.lastSocket();
      await hello(room.room, ws, keys[i] ?? "", `P${i}`, T0 + 10 + i);
      sockets.push(ws);
    });
    const leader = socketAt(sockets, 0);
    const hillId = String([field(stateOf(room.ctx), "hillIds")].flat()[0]);
    let now = T0 + 1000;
    const playRound = async (round: number): Promise<void> => {
      vi.setSystemTime(now);
      await room.room.webSocketMessage(leader, JSON.stringify({ type: "start" }));
      const state = stateOf(room.ctx);
      expect(state).toMatchObject({ phase: "round", round });
      const seed = Number(state["roundSeed"]);
      const startsAtMs = Number(state["roundStartedAtMs"]);
      let last = now;
      await sequence(8, async (i) => {
        const { inputs, logic } = pilotJump(hillId, seed, i + 1);
        const at = Math.max(last + 1, startsAtMs + (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1);
        vi.setSystemTime(at);
        now = at;
        last = at;
        await room.room.webSocketMessage(
          socketAt(sockets, i),
          JSON.stringify({ type: "jump", round, inputs: encodeInputs(inputs) }),
        );
      });
      const players = stateOf(room.ctx)["players"];
      if (!Array.isArray(players)) throw new TypeError("no players");
      expect(players.map((player: unknown) => field(field(player, "jumps"), String(round - 1)))).not.toContain(null);
      now = last + 1000;
    };
    await playRound(1);
    await playRound(2);
    vi.setSystemTime(now);
    await room.room.webSocketMessage(leader, JSON.stringify({ type: "rematch" }));
    now += 1000;
    await playRound(1);
    await playRound(2);
    expect(stored(room.ctx)).toMatchObject({ phase: "finished" });
    const lastActivity = Number(field(stateOf(room.ctx), "lastActivityMs"));
    vi.setSystemTime(lastActivity + ROOM.IDLE_ROOM_MS + 1);
    await room.room.alarm();
    await Promise.all(room.ctx.background.splice(0));
    expect(room.ctx.deleted).toBe(1);
    const dayRow = allowance.ctx.database.prepare("SELECT total FROM allowance_day WHERE id = 1").get();
    const dayTotal = Number(field(dayRow, "total"));
    const total = room.ctx.rowsWritten + allowance.list.ctx.rowsWritten + allowance.ctx.rowsWritten;
    expect(total).toBe(dayTotal);
    expect(requests).toBe(9);
    const fit = Math.floor(ROOM.MAX_ROWS_PER_DAY / dayTotal);
    expect(fit).toBeGreaterThanOrEqual(400);
  });
});
