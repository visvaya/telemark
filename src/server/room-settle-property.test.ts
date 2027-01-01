import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SettleAnswer, SettleWant } from "../multiplayer/room-list";
import { ROOM } from "../multiplayer/room-rules";
import { hillOfRound, scheduleOf } from "../multiplayer/room-schedule";
import { ROOM_NETWORK_HEADER } from "./room-api";
import { RoomList } from "./room-list-object";
import {
  installCloudflareGlobals,
  withUpgradeResponse,
  type FakeDurableObjectState,
  type FakeWebSocket,
} from "./test-support/cloudflare-workers";
import { isRecord, listMetaOf } from "./test-support/list-test-fixtures";
import {
  KEY1,
  T0,
  hello,
  makeRoomByApi,
  meterOf,
  storedRecord,
  testAllowance,
  type TestAllowance,
  type TestMeter,
} from "./test-support/room-world";
import { MultiplayerRoom } from "./worker";

/** Enough histories for a wrong row to show: one that kept an older access showed at seed 220. */
const SEEDS = 240;

type Fault = "none" | "before" | "after";
type Made = Awaited<ReturnType<typeof makeRoomByApi>>;
type Socket = { ws: FakeWebSocket; player: number };
type ListCtx = { database: { prepare: (query: string) => { get: () => unknown } } };

interface History {
  readonly seed: number;
  readonly rand: (below: number) => number;
  readonly allowance: TestAllowance;
  readonly made: Made;
  readonly ctx: FakeDurableObjectState;
  readonly room: MultiplayerRoom;
  readonly sockets: readonly Socket[];
  readonly now: number;
  readonly fault: Fault;
  readonly lastMeter: TestMeter;
  readonly bindList: (next: RoomList) => void;
  readonly restart: (keepSockets: boolean) => void;
  readonly addSocket: (ws: FakeWebSocket, player: number) => void;
  readonly forgetSocket: (ws: FakeWebSocket) => void;
  readonly resetSockets: () => void;
  readonly advance: (ms: number) => void;
  readonly setFault: (fault: Fault) => void;
  readonly noteMeter: (meter: TestMeter) => void;
  readonly watch: () => void;
}

function generator(seed: number): (below: number) => number {
  let state = seed >>> 0;
  return (below: number): number => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

const keys = [KEY1, ...Array.from({ length: 4 }, (_value, i) => `${"A".repeat(42)}${i}`)];
const ACCESS = ["hidden", "closed", "open"] as const;
const HILLS = ["own-15", "own-16", "own-3"];

const readState = (ctx: Parameters<typeof storedRecord>[0]): Record<string, unknown> | null => {
  try {
    return storedRecord(ctx);
  } catch {
    return null;
  }
};

const flushBackground = async (ctx: { background: Promise<unknown>[] }): Promise<void> => {
  if (ctx.background.length === 0) return;
  await Promise.allSettled(ctx.background.splice(0));
  return flushBackground(ctx);
};

const claimsOf = (listCtx: ListCtx, roomId: string): Record<string, unknown>[] => {
  try {
    const meta = listMetaOf(listCtx);
    const codes = meta["codes"];
    if (!Array.isArray(codes)) return [];
    const items: unknown[] = codes;
    return items.filter((claim): claim is Record<string, unknown> => isRecord(claim) && claim["roomId"] === roomId);
  } catch {
    return [];
  }
};

const rowsOf = (listCtx: ListCtx, roomId: string): Record<string, unknown>[] => {
  try {
    const meta = listMetaOf(listCtx);
    const listed = meta["listed"];
    if (!Array.isArray(listed)) return [];
    const items: unknown[] = listed;
    return items.filter((row): row is Record<string, unknown> => isRecord(row) && row["id"] === roomId);
  } catch {
    return [];
  }
};

const activeClaimsOf = (listCtx: ListCtx, roomId: string): Record<string, unknown>[] =>
  claimsOf(listCtx, roomId).filter((claim) => claim["retiredUntilMs"] === null);

async function createHistory(seed: number): Promise<History> {
  const allowance = testAllowance();
  const rand = generator(seed);
  const body = {
    access: ACCESS[seed % ACCESS.length] ?? "hidden",
    places: ROOM.MIN_PLACES + rand(ROOM.MAX_PLAYERS - ROOM.MIN_PLACES + 1),
  };
  const made = await makeRoomByApi(allowance, T0, body);
  let ctx = made.ctx;
  let room = made.room;
  let sockets: Socket[] = [];
  let now = T0;
  let fault: Fault = "none";
  let lastMeter = meterOf(ctx);
  const tracked: FakeWebSocket[] = [];
  const positions = new Map<FakeWebSocket, number>();
  const seenChat = new Map<FakeWebSocket, Set<string>>();
  const hostOf = (): string | null => {
    const state = readState(ctx);
    return typeof state?.["hostId"] === "string" ? state["hostId"] : null;
  };
  let lastHost = hostOf();
  let rawSettle: (want: SettleWant, nowMs: number) => Promise<SettleAnswer> = (want, nowMs) =>
    allowance.list.object.settle(want, nowMs);
  const remote = allowance.list.remote;
  const settle = async (want: SettleWant, nowMs: number): Promise<SettleAnswer> => {
    if (fault === "before") throw new Error("list down before write");
    const answer = await rawSettle(want, nowMs);
    if (fault === "after") throw new Error("lost answer after write");
    return answer;
  };
  const liveSocketList = (): Socket[] =>
    sockets.filter((one) => one.ws.readyState === one.ws.OPEN && ctx.getWebSockets().includes(one.ws));
  const bindList = (next: RoomList): void => {
    rawSettle = (want, nowMs) => next.settle(want, nowMs);
    remote.settle = (want, nowMs) => settle(want, nowMs);
    remote.resolveCode = (code) => next.resolveCode(code);
    remote.resolveOpen = (id, nowMs) => next.resolveOpen(id, nowMs);
    remote.ownedBy = (owner) => next.ownedBy(owner);
    remote.rooms = (nowMs) => next.rooms(nowMs);
  };
  const history: History = {
    seed,
    rand,
    allowance,
    made,
    get ctx() {
      return ctx;
    },
    get room() {
      return room;
    },
    get sockets() {
      return sockets;
    },
    get now() {
      return now;
    },
    get fault() {
      return fault;
    },
    get lastMeter() {
      return lastMeter;
    },
    bindList,
    restart: (keepSockets) => {
      ctx = ctx.restart(keepSockets);
      room = new MultiplayerRoom(ctx, allowance.env);
      made.rooms.set(made.id, { ctx, room });
    },
    addSocket: (ws, player) => {
      sockets = [...sockets, { ws, player }];
      if (!tracked.includes(ws)) tracked.push(ws);
    },
    forgetSocket: (ws) => {
      sockets = sockets.filter((one) => one.ws !== ws);
    },
    resetSockets: () => {
      sockets = liveSocketList();
    },
    advance: (ms) => {
      now += ms;
    },
    setFault: (next) => {
      fault = next;
    },
    noteMeter: (meter) => {
      lastMeter = meter;
    },
    watch: () => {
      const hostId = hostOf();
      const hostChanged = lastHost !== null && hostId !== null && lastHost !== hostId;
      let hostEvents = 0;
      for (const ws of tracked) {
        const messages = ws.messages();
        const from = positions.get(ws) ?? 0;
        const seen = seenChat.get(ws) ?? new Set<string>();
        let hostForSocket = 0;
        for (let i = from; i < messages.length; i++) {
          const message = messages[i];
          if (!isRecord(message)) continue;
          if (message["type"] === "chat") {
            const key = `${String(message["number"])}:${String(message["nowMs"])}`;
            if (seen.has(key)) throw new Error(`seed ${seed}: a connection got chat line ${key} twice`);
            seen.add(key);
          }
          if (message["type"] === "event" && message["kind"] === "host") {
            hostForSocket += 1;
            hostEvents += 1;
          }
        }
        positions.set(ws, messages.length);
        seenChat.set(ws, seen);
        if (hostForSocket > 1) {
          throw new Error(`seed ${seed}: a connection got ${hostForSocket} host events for one change`);
        }
      }
      if (hostEvents > 0 && !hostChanged) {
        throw new Error(`seed ${seed}: a connection got a host event without a change of leader`);
      }
      if (hostChanged && hostEvents === 0 && liveSocketList().length > 0) {
        throw new Error(`seed ${seed}: the leader changed and nobody was told`);
      }
      lastHost = hostId;
    },
  };
  bindList(allowance.list.object);
  return history;
}

function check(history: History): void {
  const state = readState(history.ctx);
  const written = history.allowance.list.ctx.rowsWritten + history.ctx.rowsWritten;
  if (state === null) {
    if (written > history.lastMeter.spent + ROOM.DELETE_ROWS) {
      throw new Error(`seed ${history.seed}: wrote ${written} rows of a meter spent ${history.lastMeter.spent}`);
    }
    return;
  }
  const meter = meterOf(history.ctx);
  history.noteMeter(meter);
  if (meter.spent > meter.granted || written > meter.spent + ROOM.DELETE_ROWS) {
    throw new Error(`seed ${history.seed}: wrote ${written}, meter spent ${meter.spent} of ${meter.granted}`);
  }
}

function liveSockets(history: History): readonly Socket[] {
  return history.sockets.filter(
    (one) => one.ws.readyState === one.ws.OPEN && history.ctx.getWebSockets().includes(one.ws),
  );
}

async function join(history: History, player: number): Promise<void> {
  const state = readState(history.ctx);
  if (state === null || state["ended"] === true) return;
  const code = String(state["code"]);
  const network = `203.0.113.${1 + history.rand(8)}`;
  const response = await withUpgradeResponse(() =>
    history.room.fetch(
      new Request(`https://game.example/api/rooms/${code}`, {
        headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: network },
      }),
    ),
  );
  if (response.status !== 101) return;
  const ws = history.ctx.lastSocket();
  history.addSocket(ws, player);
  await hello(history.room, ws, keys[player] ?? KEY1, `P${player}`, history.now);
}

/** Sends a random message; true when it was a chat line, which alone causes no settlement. */
async function sendMessage(history: History): Promise<boolean> {
  const present = liveSockets(history);
  if (present.length === 0) return false;
  const state = readState(history.ctx);
  const hostId = typeof state?.["hostId"] === "string" ? state["hostId"] : null;
  const leader = present.find((one) => {
    const attachment = one.ws.deserializeAttachment();
    return isRecord(attachment) && attachment["player"] === hostId;
  });
  const chosen =
    leader !== undefined && history.rand(3) !== 0 ? leader : (present[history.rand(present.length)] ?? present[0]);
  if (chosen === undefined) return false;
  const shortId = `p${1 + history.rand(16)}`;
  const choices: { readonly text: string; readonly chat: boolean }[] = [
    { text: JSON.stringify({ type: "ready", ready: history.rand(2) === 0 }), chat: false },
    {
      text: JSON.stringify({
        type: "settings",
        hillIds: HILLS.slice(history.rand(HILLS.length)),
        doubleCup: history.rand(2) === 0,
      }),
      chat: false,
    },
    { text: JSON.stringify({ type: "start" }), chat: false },
    { text: JSON.stringify({ type: "rematch" }), chat: false },
    {
      text: JSON.stringify({ type: "access", access: ACCESS[history.rand(ACCESS.length)] ?? "hidden" }),
      chat: false,
    },
    { text: JSON.stringify({ type: "newCode" }), chat: false },
    { text: JSON.stringify({ type: "leave" }), chat: false },
    {
      text: JSON.stringify({
        type: "places",
        places: ROOM.MIN_PLACES + history.rand(ROOM.MAX_PLAYERS - ROOM.MIN_PLACES + 1),
      }),
      chat: false,
    },
    { text: JSON.stringify({ type: "handOver", id: shortId }), chat: false },
    { text: JSON.stringify({ type: "chat", text: "hello there" }), chat: true },
    { text: JSON.stringify({ type: "chat", text: "kurwa example.com" }), chat: true },
    { text: JSON.stringify({ type: "chatOn", on: history.rand(2) === 0 }), chat: false },
    { text: JSON.stringify({ type: "silence", id: shortId }), chat: false },
    { text: JSON.stringify({ type: "unsilence", id: shortId }), chat: false },
  ];
  const choice = choices[history.rand(choices.length)];
  await history.room.webSocketMessage(chosen.ws, choice?.text ?? "{}");
  return choice?.chat === true;
}

async function ringDue(history: History, count = 0): Promise<void> {
  if (count >= 3 || history.ctx.alarmMs === null || history.ctx.alarmMs > history.now) return;
  vi.setSystemTime(history.ctx.alarmMs);
  try {
    await history.room.alarm();
  } catch (error) {
    if (history.fault === "none") throw error;
  }
  await flushBackground(history.ctx);
  history.watch();
  check(history);
  vi.setSystemTime(history.now);
  return ringDue(history, count + 1);
}

async function runOperation(history: History, kind: number): Promise<boolean> {
  if (kind <= 2) {
    await join(history, history.rand(keys.length));
    return false;
  }
  if (kind === 3) return sendMessage(history);
  if (kind === 4) {
    const chosen = liveSockets(history)[history.rand(Math.max(1, history.sockets.length))];
    if (chosen !== undefined) await history.room.webSocketMessage(chosen.ws, JSON.stringify({ type: "leave" }));
    return false;
  }
  if (kind === 5) {
    const chosen = liveSockets(history)[history.rand(Math.max(1, history.sockets.length))];
    if (chosen === undefined) return false;
    await history.room.webSocketClose(chosen.ws, 1000, "bye");
    chosen.ws.answerClose();
    history.forgetSocket(chosen.ws);
    return false;
  }
  if (kind === 6) {
    history.restart(history.rand(4) !== 0);
    if (history.rand(2) === 0) history.resetSockets();
    return false;
  }
  if (kind === 7) {
    history.bindList(new RoomList(history.allowance.list.ctx));
    return false;
  }
  if (kind === 8) {
    await ringDue(history);
    return false;
  }
  if (liveSockets(history).length > 0) await join(history, history.rand(keys.length));
  return false;
}

async function runSteps(history: History, step: number): Promise<void> {
  if (step >= 36) return;
  history.advance(1_000 + history.rand(20_000));
  vi.setSystemTime(history.now);
  history.setFault(history.rand(5) === 0 ? (history.rand(2) === 0 ? "before" : "after") : "none");
  await ringDue(history);
  const kind = history.rand(10);
  let onlyChat = false;
  try {
    onlyChat = await runOperation(history, kind);
  } catch (error) {
    if (history.fault === "none") throw error;
  }
  await flushBackground(history.ctx);
  history.watch();
  check(history);
  const isEvent = (kind <= 3 || kind === 9) && !onlyChat && liveSockets(history).length > 0;
  const state = readState(history.ctx);
  const isPaid = state === null || state["listedReportedRevision"] === state["listedRevision"];
  if (history.fault === "none" && isEvent && isPaid) expectListMatches(history);
  history.setFault("none");
  return runSteps(history, step + 1);
}

function expectedRowOf(state: Record<string, unknown>): Record<string, unknown> {
  const players = Array.isArray(state["players"]) ? state["players"] : [];
  const hostId = state["hostId"];
  const host = players.find((player): player is Record<string, unknown> => isRecord(player) && player["id"] === hostId);
  const series = { hillIds: [state["hillIds"]].flat().map(String), doubleCup: state["doubleCup"] === true };
  return {
    id: state["id"],
    access: state["access"],
    name: state["name"],
    hostName: isRecord(host) ? host["name"] : null,
    hillId: hillOfRound(series, Number(state["round"])),
    hillCount: scheduleOf(series).length,
    players: players.length,
    connected: players.filter((player) => isRecord(player) && player["connected"] === true).length,
    places: state["places"],
    state: state["phase"] === "lobby" || state["phase"] === "finished" ? "waiting" : "playing",
    createdAtMs: state["createdAtMs"],
    updatedAtMs: state["listedReportedAtMs"],
    revision: state["listedRevision"],
  };
}

const projectRow = (row: Record<string, unknown>) => ({
  id: row["id"],
  access: row["access"],
  name: row["name"],
  hostName: row["hostName"],
  hillId: row["hillId"],
  hillCount: row["hillCount"],
  players: row["players"],
  connected: row["connected"],
  places: row["places"],
  state: row["state"],
  createdAtMs: row["createdAtMs"],
  updatedAtMs: row["updatedAtMs"],
  revision: row["revision"],
});

function expectListMatches(history: History): void {
  const roomId = history.made.id;
  const state = readState(history.ctx);
  const gone = state === null || state["ended"] === true;
  const active = activeClaimsOf(history.allowance.list.ctx, roomId).map((claim) => ({
    code: claim["code"],
    owner: claim["owner"],
  }));
  const expectedActive = gone ? [] : [{ code: state["code"], owner: state["owner"] }];
  expect(active, `seed ${history.seed}`).toEqual(expectedActive);
  const rows = rowsOf(history.allowance.list.ctx, roomId).map(projectRow);
  const expectedRows =
    state === null || state["ended"] === true || state["access"] === "hidden" ? [] : [expectedRowOf(state)];
  // A row nobody has joined in time may be gone already, or wait for the next list operation to drop it.
  const joined = Array.isArray(state?.["players"]) && state["players"].length > 0;
  if (gone || joined) expect(rows, `seed ${history.seed}`).toEqual(expectedRows);
}

async function finishHistory(history: History): Promise<void> {
  history.setFault("none");
  let state = readState(history.ctx);
  if (state?.["ended"] === false) {
    const at = history.ctx.alarmMs === null ? history.now : Math.max(history.now, history.ctx.alarmMs);
    vi.setSystemTime(at);
    try {
      await history.room.alarm();
    } catch {
      // A failed deletion is retried by the alarm below.
    }
    await flushBackground(history.ctx);
    history.watch();
  }
  state = readState(history.ctx);
  if (state?.["ended"] === true) {
    vi.setSystemTime(history.ctx.alarmMs ?? history.now);
    await history.room.alarm();
    await flushBackground(history.ctx);
    history.watch();
  }
  check(history);
  expectListMatches(history);
}

async function endRoom(history: History, attempt = 0): Promise<void> {
  const state = readState(history.ctx);
  if (state === null) return;
  if (attempt >= 5) throw new Error(`seed ${history.seed}: the room did not end`);
  if (state["ended"] !== true) {
    const lastActivity = typeof state["lastActivityMs"] === "number" ? state["lastActivityMs"] : history.now;
    vi.setSystemTime(Math.max(lastActivity, history.now) + ROOM.IDLE_ROOM_MS + 1);
  } else {
    vi.setSystemTime(history.ctx.alarmMs ?? history.now);
  }
  await history.room.alarm();
  await flushBackground(history.ctx);
  history.watch();
  return endRoom(history, attempt + 1);
}

async function finishAndCheck(history: History): Promise<void> {
  await endRoom(history);
  check(history);
  const roomId = history.made.id;
  expect(readState(history.ctx)).toBeNull();
  expect(history.ctx.deleted).toBe(1);
  expect(rowsOf(history.allowance.list.ctx, roomId)).toEqual([]);
  expect(activeClaimsOf(history.allowance.list.ctx, roomId)).toEqual([]);
  expect(history.allowance.list.ctx.rowsWritten + history.ctx.rowsWritten).toBeLessThanOrEqual(
    history.lastMeter.spent + ROOM.DELETE_ROWS,
  );
}

async function runSeeds(seed: number): Promise<number> {
  if (seed > SEEDS) return 0;
  const history = await createHistory(seed);
  await runSteps(history, 0);
  await finishHistory(history);
  await finishAndCheck(history);
  return 1 + (await runSeeds(seed + 1));
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the list follows the room over random histories", () => {
  it("makes the list say exactly what the room stores after faults stop, and leaves nothing behind", async () => {
    const spy = vi.mocked(console.error).mockImplementation(() => undefined);
    try {
      expect(await runSeeds(1)).toBe(SEEDS);
    } finally {
      spy.mockRestore();
    }
  }, 120_000);
});
