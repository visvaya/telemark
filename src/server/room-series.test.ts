import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { OWN_HILLS } from "../game/hill-choice";
import { ROOM } from "../multiplayer/room-rules";
import { encodeInputs } from "../storage/input-codec";
import { RoomList } from "./room-list-object";
import { ROOM_CLOSE_CODES } from "./room-session";
import { installCloudflareGlobals, type FakeWebSocket } from "./test-support/cloudflare-workers";
import {
  T0,
  connect,
  grantedRows,
  hello,
  makeRoomByApi,
  meterOf,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";

const DAY_MS = 86_400_000;
const LIST = OWN_HILLS.map((one) => one.id);
const PING_MS = 10_000;

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

async function sequence(count: number, action: (index: number) => Promise<void> | void, index = 0): Promise<void> {
  if (index >= count) return;
  await action(index);
  await sequence(count, action, index + 1);
}

const renewed = (ws: FakeWebSocket): boolean => ws.closeCalls.some((call) => call.code === ROOM_CLOSE_CODES.renew);

/**
 * An open room of `count` players, all on one network, whose game joins again whenever the room says `renew`. With
 * `computers`, computer jumpers of the middle level take every other place. The last person's jump lands about
 * `landedByMs` after a start. Every start has to be taken at the first press or on time, unless `retries` allows
 * more.
 */
async function roomOf(
  count: number,
  hillIds: readonly string[],
  startMs: number,
  { doubleCup = false, computers = false, landedByMs = 80_000, retries = 0 } = {},
) {
  const schedule = doubleCup ? [...hillIds, ...hillIds] : hillIds;
  const allowance = testAllowance();
  vi.setSystemTime(startMs);
  const made = await makeRoomByApi(allowance, startMs, { access: "open", places: ROOM.MAX_PLAYERS });
  const keys = Array.from({ length: count }, (_value, i) => `${"A".repeat(41)}${String(i).padStart(2, "0")}`);
  const sockets: FakeWebSocket[] = [];
  let now = startMs;
  let pingedAt = startMs;
  let renewals = 0;

  const state = (): Record<string, unknown> => {
    const stored = storedRecord(made.ctx);
    if (stored === null) throw new Error("the room is gone");
    return stored;
  };
  const socketOf = (i: number): FakeWebSocket => {
    const ws = sockets[i];
    if (ws === undefined) throw new Error("no socket");
    return ws;
  };
  const join = async (i: number): Promise<void> => {
    const ws = await connect(made.ctx, made.room, now);
    await hello(made.room, ws, keys[i] ?? "", `P${i}`, now);
    sockets[i] = ws;
  };
  /** Joins again every player the room asked to renew, as the game does on its own. */
  const rejoin = (): Promise<void> =>
    sequence(count, async (i) => {
      const old = socketOf(i);
      if (!renewed(old)) return;
      // The client's answer to the close, after which the socket is gone.
      old.close();
      renewals += 1;
      now += 100;
      await join(i);
    });

  /** Moves the time on, ringing the room's alarms and pinging every player as their games do. */
  const pass = async (toMs: number): Promise<void> => {
    const alarmAt = made.ctx.alarmMs ?? Number.POSITIVE_INFINITY;
    const next = Math.max(now, Math.min(toMs, pingedAt + PING_MS, alarmAt));
    now = next;
    vi.setSystemTime(now);
    if (now >= pingedAt + PING_MS) {
      pingedAt = now;
      for (const ws of sockets) if (ws.readyState === ws.OPEN) made.ctx.ping(ws, now);
    }
    if (alarmAt <= now) {
      await made.room.alarm();
      await rejoin();
    }
    if (now < toMs) await pass(toMs);
  };

  const send = async (i: number, message: Record<string, unknown>): Promise<void> => {
    vi.setSystemTime(now);
    await made.room.webSocketMessage(socketOf(i), JSON.stringify(message));
    await rejoin();
  };
  const leader = (): number => {
    const host = [state()["players"]].flat().find((player) => field(player, "id") === state()["hostId"]);
    return Number(String(field(host, "name")).slice(1));
  };

  await sequence(count, async (i) => {
    now += 10;
    await join(i);
  });
  await send(leader(), { type: "settings", hillIds, doubleCup });
  if (computers) await send(leader(), { type: "computers", level: 2 });

  /** The leader presses start, again after a renewal swallowed the press. */
  const pressStart = async (attempt = 0): Promise<void> => {
    if (state()["phase"] === "round") return;
    if (attempt > retries) throw new Error("the round did not start");
    now += 500;
    await send(leader(), { type: "start" });
    await pressStart(attempt + 1);
  };
  /** Waits for the automatic start, which a refused one sets again once the leader is back. */
  const awaitStart = async (attempt = 0): Promise<void> => {
    if (state()["phase"] === "round") return;
    if (attempt > retries) throw new Error("the round did not start by itself");
    await pass(Number(state()["nextRoundAtMs"]));
    await awaitStart(attempt + 1);
  };

  /** Rings the alarms until the jumpers left when the people are done have jumped. */
  const ringRest = async (): Promise<void> => {
    if (state()["phase"] !== "round") return;
    await pass(made.ctx.alarmMs ?? now + 1);
    await ringRest();
  };

  /** One whole round. */
  const playRound = async (round: number, byItself: boolean): Promise<void> => {
    if (byItself) await awaitStart();
    else await pressStart();
    expect(state()).toMatchObject({ phase: "round", round });
    const seed = Number(state()["roundSeed"]);
    const startsAtMs = Number(state()["roundStartedAtMs"]);
    const hillId = schedule[Math.ceil(round / ROOM.ROUND_COUNT) - 1] ?? "";
    await sequence(count, async (i) => {
      const { inputs, logic } = pilotJump(hillId, seed, i + 1);
      const flownMs = (logic.frame / ROOM.FRAMES_PER_SECOND) * 1000 + 1;
      await pass(startsAtMs + Math.max(flownMs, (landedByMs * (i + 1)) / count));
      await send(i, { type: "jump", round, inputs: encodeInputs(inputs) });
    });
    await ringRest();
  };

  /** Every round of the competition; each second one starts by itself. */
  const playAll = async (round = 1): Promise<void> => {
    if (round > schedule.length * ROOM.ROUND_COUNT) return;
    await playRound(round, round % 2 === 0 || round % 6 === 3);
    await playAll(round + 1);
  };

  return {
    ...made,
    allowance,
    state,
    playRound,
    playAll,
    pass,
    now: () => now,
    renewals: () => renewals,
    sockets,
  };
}

type Played = Awaited<ReturnType<typeof roomOf>>;

/** What a finished competition has to show: every hill scored for every jumper, and no room cut short. */
function expectWhole(played: Played, count: number, hills = LIST.length): void {
  const state = played.state();
  expect(state).toMatchObject({ phase: "finished", round: hills * ROOM.ROUND_COUNT });
  const jumpers = [state["players"], state["computers"]].flat();
  const places = jumpers.map((jumper) => [field(jumper, "hillPlaces")].flat());
  expect(places.map((one) => one.length)).toEqual(Array.from({ length: count }, () => hills));
  expect(places.flat()).not.toContain(null);
  expect(played.allowance.grants.every((grant) => grant.outcome === "granted")).toBe(true);
  expect(played.ctx.deleted).toBe(0);
  const ended = played.sockets.flatMap((ws) => ws.closeCalls).filter((call) => call.code === ROOM_CLOSE_CODES.ended);
  expect(ended).toEqual([]);
  const meter = meterOf(played.ctx);
  expect(played.ctx.rowsWritten).toBeLessThanOrEqual(meter.spent);
  expect(meter.spent).toBeLessThanOrEqual(meter.granted);
}

describe("a competition on every built-in hill", () => {
  // A double series takes about four hours: from the start of a day it is counted against that day's rows alone.
  const dayStartMs = Math.floor(T0 / DAY_MS) * DAY_MS;

  it.each([
    [2, false, T0],
    [8, false, T0],
    [16, false, T0],
    [2, true, dayStartMs],
    [16, true, dayStartMs],
  ])(
    "is jumped to its end by %i players, doubled: %s, and several fit in a day of rows",
    async (count, doubleCup, startMs) => {
      const played = await roomOf(count, LIST, startMs, { doubleCup });
      await played.playAll();
      expectWhole(played, count, doubleCup ? LIST.length * 2 : LIST.length);
      const networkGrants = grantedRows(played.allowance);
      // The room ends idle and gives the unspent rows of its grant back to the day's total.
      await played.pass(played.now() + ROOM.IDLE_ROOM_MS + 1_000);
      await Promise.all(played.ctx.background.splice(0));
      expect(played.ctx.deleted).toBe(1);
      const dayRow = played.allowance.ctx.database.prepare("SELECT total FROM allowance_day WHERE id = 1").get();
      const dayTotal = Number(field(dayRow, "total"));
      const fitInDay = Math.floor(ROOM.MAX_ROWS_PER_DAY / dayTotal);
      const fitOnNetwork = Math.floor(ROOM.MAX_NETWORK_ROWS_PER_DAY / networkGrants);
      expect(fitInDay).toBeGreaterThanOrEqual(1);
      expect(fitOnNetwork).toBeGreaterThanOrEqual(1);
    },
    120_000,
  );

  it("is jumped to its end across midnight, renewing the grant of the day before", async () => {
    const midnight = (Math.floor(T0 / DAY_MS) + 1) * DAY_MS;
    // The first start of the new day renews the grant instead of starting the round.
    const played = await roomOf(16, LIST, midnight - 50 * 60_000, { retries: 1 });
    await played.playAll();
    expectWhole(played, 16);
    expect(played.now()).toBeGreaterThan(midnight);
    expect(meterOf(played.ctx).day).toBe(midnight / DAY_MS);
  }, 60_000);
});

describe("a competition with computer jumpers in the free places", () => {
  it.each([1, 5, LIST.length])(
    "is jumped to its end by two people and fourteen computer jumpers on %i hills",
    async (hills) => {
      const played = await roomOf(2, LIST.slice(0, hills), T0, { computers: true });
      await played.playAll();
      expectWhole(played, ROOM.MAX_PLAYERS, hills);
      const networkGrants = grantedRows(played.allowance);
      expect(Math.floor(ROOM.MAX_NETWORK_ROWS_PER_DAY / networkGrants)).toBeGreaterThanOrEqual(1);
    },
    120_000,
  );

  // People are done early, so the last computer jumpers jump after them and their jumps end the rounds.
  it.each([2, 4])(
    "starts every round at the first press or on time after %i people, done early, and computer jumpers",
    async (count) => {
      const hills = 7;
      const early = { computers: true, landedByMs: 20_000 };
      const played = await roomOf(count, LIST.slice(0, hills), T0, early);
      await played.playAll();
      expectWhole(played, ROOM.MAX_PLAYERS, hills);
      expect(played.renewals()).toBeGreaterThan(0);
    },
    120_000,
  );
});

describe("between the hills of a room", () => {
  it("starts the next hill by itself and shows it in the list", async () => {
    const played = await roomOf(2, LIST.slice(0, 2), T0);
    await played.playRound(1, false);
    await played.playRound(2, true);
    expect(played.state()).toMatchObject({ phase: "between", round: 2 });
    const rows = () => played.list.object.rooms(played.now());
    expect(await rows()).toMatchObject([{ hillId: LIST[0], hillCount: 2 }]);
    await played.pass(Number(played.state()["nextRoundAtMs"]));
    await Promise.all(played.ctx.background.splice(0));
    expect(played.state()).toMatchObject({ phase: "round", round: 3 });
    expect(await rows()).toMatchObject([{ hillId: LIST[1], hillCount: 2, state: "playing" }]);
  });

  it("reads a listed row stored without a number of hills as one hill, keeping its claim", async () => {
    const played = await roomOf(2, LIST.slice(0, 1), T0);
    await Promise.all(played.ctx.background.splice(0));
    const { database } = played.allowance.list.ctx;
    const row = database.prepare("SELECT content FROM list_meta WHERE id = 1").get();
    const old = String(field(row, "content")).replace('"hillCount":1,', "");
    expect(old).not.toContain("hillCount");
    database.prepare("UPDATE list_meta SET content = ? WHERE id = 1").run(old);
    // A new object, as after a wake: the running one keeps what it has read.
    const woken = new RoomList(played.allowance.list.ctx, played.env);
    expect(await woken.rooms(played.now())).toMatchObject([{ hillCount: 1 }]);
    expect(await woken.resolveCode(played.code)).toBe(played.id);
  });
});
