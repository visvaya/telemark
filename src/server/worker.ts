import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { challengeHill } from "../challenge/jump-check";
import type { Replay } from "../challenge/protocol";
import { createRoom, nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import { coversRound, isLow, withTopUp } from "../multiplayer/room-meter";
import type { ServerMessage } from "../multiplayer/room-protocol";
import { deleteRetryMs, ROOM, readRoomCode, utcDayOf } from "../multiplayer/room-rules";
import { createAllowanceStore, hmacNetwork, ROOM_ALLOWANCE_NAME, type AllowanceStore } from "./allowance-store";
import { answerChallenge, type RemoteDay } from "./challenge-api";
import {
  createDayStore,
  type DayStore,
  type IssueOutcome,
  type JumpToRecord,
  type RecordOutcome,
  type UseOutcome,
} from "./day-store";
import { dayEnds, endDay } from "./day-end";
import { HEADERS, hashPlayerKey, refusal } from "./http";
import { answerRooms, ROOM_NETWORK_HEADER, type RemoteAllowance, type RemoteRoom, type RoomLimit } from "./room-api";
import { createRoomStorage, type RoomStorage } from "./room-storage";
import {
  HELLO_DEADLINE_MS,
  PING_RESPONSE,
  PING_TEXT,
  ROOM_CLOSE_CODES,
  canAcceptConnection,
  closeSession,
  openSession,
  phaseOfSession,
  readArrival,
  readSession,
  type Arrival,
  type ConnectionState,
  type SocketState,
} from "./room-session";
import {
  connectionOf,
  createTurn,
  endConnection,
  endConnectionTurn,
  isSocketOpen,
  onAlarmTurn,
  onCloseTurn,
  onMessageTurn,
  reconcileTurn,
  takeClose,
  turnConnection,
  withClose,
  type Turn,
  type TurnConnection,
  type TurnHost,
} from "./room-turn";

interface RateLimit {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

interface AllowanceNamespace {
  getByName: (name: string) => RemoteAllowance;
}

interface Env {
  CHALLENGE_DAYS: { getByName: (day: string) => RemoteDay };
  ROOMS: { getByName: (code: string) => RemoteRoom };
  ROOM_ALLOWANCE: AllowanceNamespace;
  API_LIMIT: RateLimit;
  START_LIMIT: RateLimit;
  ROOM_LIMIT: RateLimit;
  JOIN_LIMIT: RateLimit;
}

interface RoomEnv {
  ROOM_ALLOWANCE: AllowanceNamespace;
}

/** Writes a server failure to its log; with `placesOnly`, only its name and stack places, never what a message held. */
function logFailure(error: unknown, placesOnly = false): void {
  const detail = placesOnly
    ? [
        "multiplayer room: handling failed",
        error instanceof Error ? error.name : typeof error,
        error instanceof Error
          ? (error.stack ?? "")
              .split("\n")
              .filter((line) => line.trimStart().startsWith("at "))
              .join("\n")
          : "",
      ]
    : [error];
  // oxlint-disable-next-line no-console -- the log of the server is its console
  console.error(...detail);
}

/** One day of the challenge with its database. A class because the host keeps state only in instances of one. */
export class ChallengeDay extends DurableObject {
  readonly #store: DayStore;
  readonly #startMs: number;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { id, storage } = this.ctx;
    const startMs = dayStartMs(id.name ?? "");
    if (startMs === null) throw new Error("a day of the challenge is named after its date");
    this.#startMs = startMs;
    this.#store = createDayStore({
      sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
      atomically: (change) => storage.transactionSync(change),
      startMs,
      randomSeed: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
    });
  }

  async issue(player: string, attempt: string, revision: number, nowMs: number): Promise<IssueOutcome> {
    // Set before anything is stored, so no day can be left without its end.
    const { storage } = this.ctx;
    if ((await storage.getAlarm()) === null) await storage.setAlarm(dayEnds(this.#startMs).lastJumpMs);
    return this.#store.issue(player, attempt, revision, nowMs);
  }

  use(player: string, attempt: string, nowMs: number): UseOutcome {
    return this.#store.use(player, attempt, nowMs);
  }

  record(jump: JumpToRecord, nowMs: number): RecordOutcome {
    return this.#store.record(jump, nowMs);
  }

  rename(player: string, name: string): boolean {
    return this.#store.rename(player, name);
  }

  table(player: string | null): ReturnType<DayStore["table"]> {
    return this.#store.table(player);
  }

  replay(id: number, nowMs: number): Replay | null {
    return this.#store.replay(id, nowMs);
  }

  forget(player: string, nowMs: number): void {
    this.#store.forget(player, nowMs);
  }

  /** Rings after the last jump of the day, and again when the day's time to be kept is over. */
  async alarm(): Promise<void> {
    const { storage } = this.ctx;
    await endDay(this.#startMs, {
      nowMs: Date.now(),
      dropEmptyAttempts: () => {
        this.#store.dropEmptyAttempts();
      },
      deleteAll: () => storage.deleteAll(),
      setAlarm: (atMs) => storage.setAlarm(atMs),
      report: (error) => logFailure(error),
    });
  }
}

const randomUint32 = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

/** A fresh 32-byte key for one allowance day, as hex; the host gives the draw. */
const randomAllowanceKey = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** One allowance object for all rooms: grants rows per network and UTC day, and keeps each network as an HMAC. */
export class RoomAllowance extends DurableObject {
  readonly #store: AllowanceStore;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { storage } = this.ctx;
    this.#store = createAllowanceStore({
      sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
      atomically: (change) => storage.transactionSync(change),
      randomKey: randomAllowanceKey,
      hmac: hmacNetwork,
    });
  }

  async grant(network: string, rows: number, nowMs: number): Promise<boolean> {
    const { outcome, createdDay } = await this.#store.grantWithDay(network, rows, nowMs);
    if (outcome !== "granted") return false;
    if (createdDay) await this.ctx.storage.setAlarm(this.#store.dayEndAlarmMs(this.#store.dayOf(nowMs)));
    return true;
  }

  /** Deletes the day's key and every network's rows; a failed deletion sets a later retry alarm and throws. */
  async alarm(): Promise<void> {
    const nowMs = Date.now();
    const row = this.#store.dayRow();
    if (row === null) return;
    if (row.day >= this.#store.dayOf(nowMs)) {
      await this.ctx.storage.setAlarm(this.#store.dayEndAlarmMs(row.day));
      return;
    }
    try {
      this.#store.clear();
    } catch (error) {
      let failures = row.retries + 1;
      try {
        failures = this.#store.noteRetry();
      } catch {}
      await this.ctx.storage.setAlarm(nowMs + deleteRetryMs(failures));
      throw error;
    }
  }
}

/** One room of players jumping together, its state in the object's SQLite and its connections in hibernation. */
export class MultiplayerRoom extends DurableObject {
  readonly #code: string;
  readonly #storage: RoomStorage;
  readonly #allowance: RemoteAllowance;
  readonly #queues = new WeakMap<WebSocket, Promise<void>>();
  #missingFailures = 0;
  readonly #turnHost: TurnHost = {
    newSeed: randomUint32,
    lastPingMs: (ws) => this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
  };

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env: RoomEnv) {
    super(ctx, env);
    const { id, storage } = ctx;
    const code = readRoomCode(id.name ?? "");
    if (code === null || code !== id.name) throw new Error("a room is named after its code");
    this.#code = code;
    this.#allowance = env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME);
    this.#storage = createRoomStorage(storage);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PING_RESPONSE));
  }

  /** Makes the room here with its making grant, unless one lives here already. */
  async create(hillId: string, nowMs: number): Promise<boolean> {
    const room = createRoom(this.#code, hillId, nowMs);
    const day = utcDayOf(nowMs);
    const initial: RoomState = {
      ...room,
      meter: { granted: ROOM.MAKE_ROOM_ROWS, spent: 0, day },
    };
    const alarmAt = nextWakeMs(initial);
    if (alarmAt === null) throw new Error("a new room has no idle alarm");
    return this.#storage.create(initial, ROOM.MAKE_ROOM_ROWS, day, alarmAt);
  }

  /** Takes a WebSocket upgrade of a living room, topping the room up before accepting the socket if it is low. */
  async fetch(request: Request): Promise<Response> {
    let state = this.#storage.read();
    if (state === null || state.ended) return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    if (!canAcceptConnection(this.#socketStates())) return refusal("tooMany");
    const network = request.headers.get(ROOM_NETWORK_HEADER);
    if (network === null || network === "") return refusal("failed");
    const nowMs = Date.now();
    const today = utcDayOf(nowMs);
    const left = state.meter.granted - state.meter.spent;
    const topUp = state.meter.day !== today || left < ROOM.LOW_ROWS;
    let rows = 0;
    if (topUp) {
      try {
        if (!(await this.#allowance.grant(network, ROOM.TOP_UP_ROWS, nowMs))) return refusal("dayFull");
      } catch {
        return refusal("failed");
      }
      rows = ROOM.TOP_UP_ROWS;
      // The grant awaited another object: read state, meter and sockets again.
      state = this.#storage.read();
      if (state === null || state.ended) return refusal("notFound");
      if (!canAcceptConnection(this.#socketStates())) return refusal("tooMany");
    }
    const nextState = withTopUp(state, rows, nowMs);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const acceptedAtMs = Date.now();
    const session = openSession(acceptedAtMs);
    const alarmAt = this.#alarmTime(nextState, acceptedAtMs, this.#connections(), session);
    const committed = this.#storage.commit(state, nextState, alarmAt, false);
    if (committed.hardStop) {
      await this.#endRoom(
        createTurn(acceptedAtMs, this.#connections(), { ...state, ended: true }),
        state,
        acceptedAtMs,
      );
      return refusal("notFound");
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(session);
    if (committed.alarm !== null) await committed.alarm;
    return new Response(null, { status: 101, headers: HEADERS, webSocket: client });
  }

  #socketStates(): SocketState[] {
    return this.ctx.getWebSockets().map((ws) => ({
      open: isSocketOpen(ws),
      session: readSession(ws.deserializeAttachment()),
    }));
  }

  #isOpen(ws: WebSocket): boolean {
    return isSocketOpen(ws);
  }

  #enqueue(ws: WebSocket, task: () => Promise<void>): Promise<void> {
    const previous = this.#queues.get(ws);
    const next = previous === undefined ? task() : previous.then(task, task);
    const track = (): void => {
      if (this.#queues.get(ws) === tracked) this.#queues.delete(ws);
    };
    const tracked = next.then(track, track);
    this.#queues.set(ws, tracked);
    return next;
  }

  #queued(ws: WebSocket, run: () => Promise<void>): Promise<void> {
    return this.#enqueue(ws, async () => {
      try {
        await run();
      } catch (error) {
        logFailure(error, true);
      }
    });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const parsed = readArrival(message);
    return this.#queued(ws, async () => {
      if (!this.#isOpen(ws)) return;
      const arrival: Arrival =
        parsed.kind === "hello"
          ? { kind: "hello", hello: parsed.hello, player: await hashPlayerKey(parsed.hello.key) }
          : parsed;
      await this.#handle({ kind: "message", ws, arrival });
    });
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    return this.#queued(ws, () => this.#handle({ kind: "close", ws, code, reason }));
  }

  webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    logFailure(error, true);
    return this.#queued(ws, () => this.#handle({ kind: "error", ws }));
  }

  /** Rings at nextWakeMs: deadlines, holds, the idle end and the round's loss checks. */
  async alarm(): Promise<void> {
    try {
      await this.#handle({ kind: "alarm" });
    } catch (error) {
      logFailure(error, true);
      throw error;
    }
  }

  #connections(extra?: WebSocket): TurnConnection[] {
    const sockets = this.ctx.getWebSockets();
    const all = extra !== undefined && !sockets.includes(extra) ? [...sockets, extra] : sockets;
    return all.map((ws) => turnConnection(ws, readSession(ws.deserializeAttachment()), isSocketOpen(ws)));
  }

  #closeRaw(ws: WebSocket): void {
    const session = readSession(ws.deserializeAttachment());
    try {
      if (session !== null) ws.serializeAttachment(closeSession(session));
    } catch {}
    try {
      ws.close(ROOM_CLOSE_CODES.renew, "renew");
    } catch {}
  }

  #renewRaw(turn: Turn, ws: WebSocket, nowMs: number): void {
    const conn = connectionOf(turn, ws);
    const player = conn?.session?.player ?? null;
    if (conn !== null && conn.open && !conn.ended && player !== null) {
      this.#send(conn, {
        type: "room",
        view: viewFor(turn.state, player, nowMs, (id) => this.#viewPhase(turn, id)),
      });
    }
    this.#closeRaw(ws);
  }

  /** Handles one event. Its alarms are awaited only at the end, so no other event comes between reading and writing. */
  async #handle(op: Operation): Promise<void> {
    const alarms: Promise<void>[] = [];
    try {
      await this.#handleNow(op, alarms);
    } finally {
      await Promise.all(alarms);
    }
  }

  async #handleNow(op: Operation, alarms: Promise<void>[]): Promise<void> {
    const nowMs = Date.now();
    const conns = this.#connections("ws" in op ? op.ws : undefined);
    const before = this.#storage.read();
    if (before === null) {
      await this.#handleMissing(conns, op, nowMs);
      return;
    }
    const reconciled = reconcileTurn(createTurn(nowMs, conns, before), this.#turnHost);
    let turn = reconciled;
    let handledWs: WebSocket | null = null;
    const today = utcDayOf(nowMs);
    const oldOutsideRound = before.meter.day < today && before.phase !== "round";
    if (op.kind === "message") {
      const conn = connectionOf(turn, op.ws);
      if (conn === null || !conn.open || conn.ended) return;
      if (oldOutsideRound && op.arrival.kind !== "hello") {
        this.#renewRaw(turn, op.ws, nowMs);
        return;
      }
      handledWs = op.ws;
      const result = onMessageTurn(turn, op.ws, op.arrival, this.#turnHost);
      turn = result.turn;
      if (result.roundStarted && (oldOutsideRound || !coversRound(turn.state))) {
        this.#renewRaw(reconciled, op.ws, nowMs);
        return;
      }
    } else if (op.kind === "close") {
      turn = onCloseTurn(turn, op.ws, op.code, op.reason, this.#turnHost);
    } else if (op.kind === "error") {
      turn = endConnectionTurn(turn, op.ws, this.#turnHost, { code: 1011 });
    } else {
      turn = onAlarmTurn(turn, this.#turnHost);
    }
    if (turn.state.ended) {
      await this.#endRoom(turn, turn.stored, nowMs);
      return;
    }
    const first = this.#finishTurn(turn, op.kind === "alarm", alarms);
    if (first.hardStop) {
      await this.#endRoom(this.#endedTurn(first.turn), first.turn.stored, nowMs);
      return;
    }
    turn = first.turn;
    if (handledWs !== null && turn.state.phase !== "round" && isLow(turn.state, today)) {
      const conn = connectionOf(turn, handledWs);
      if (conn !== null && conn.open && !conn.ended && conn.session !== null) {
        if (before.meter.day < today) {
          this.#closeRaw(handledWs);
        } else {
          turn = endConnectionTurn(turn, handledWs, this.#turnHost, {
            code: ROOM_CLOSE_CODES.renew,
            reason: "renew",
          });
          const second = this.#finishTurn(turn, false, alarms);
          if (second.hardStop) {
            await this.#endRoom(this.#endedTurn(second.turn), second.turn.stored, nowMs);
            return;
          }
          turn = second.turn;
        }
      }
    }
  }

  #endedTurn(turn: Turn): Turn {
    return turn.state.ended ? turn : { ...turn, state: { ...turn.state, ended: true } };
  }

  async #handleMissing(conns: TurnConnection[], op: Operation, nowMs: number): Promise<void> {
    const updated = conns.map((conn) => {
      if (!conn.open || conn.ended) return conn;
      const ended = endConnection(conn).conn;
      return withClose(ended, { code: ROOM_CLOSE_CODES.ended, reason: "ended" });
    });
    this.#flushAttachments(updated);
    for (const conn of updated) {
      const taken = takeClose(conn);
      if (taken.close === null) continue;
      try {
        if (taken.close.code === null) conn.ws.close();
        else if (taken.close.reason === undefined) conn.ws.close(taken.close.code);
        else conn.ws.close(taken.close.code, taken.close.reason);
      } catch {}
    }
    if (op.kind === "alarm") {
      const alarm = await this.#storage.getAlarm();
      if (alarm !== null) {
        try {
          await this.#storage.removeAll();
          this.#missingFailures = 0;
        } catch (error) {
          this.#missingFailures += 1;
          try {
            await this.#storage.retryAlarm(nowMs + deleteRetryMs(this.#missingFailures));
          } catch {}
          throw error;
        }
      }
    }
  }

  #viewPhase(turn: Turn, playerId: string): "gate" | "flying" | null {
    for (const conn of turn.conns) {
      if (conn.session?.player !== playerId) continue;
      const phase = phaseOfSession(conn.session, turn.state.round);
      if (phase !== null) return phase;
    }
    return null;
  }

  #send(conn: TurnConnection, message: ServerMessage): boolean {
    try {
      conn.ws.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  #broadcast(turn: Turn, failed: WebSocket[]): void {
    for (const conn of turn.conns) {
      const player = conn.session?.player ?? null;
      if (conn.ended || !conn.open || player === null) continue;
      const message: ServerMessage = {
        type: "room",
        view: viewFor(turn.state, player, turn.nowMs, (id) => this.#viewPhase(turn, id)),
      };
      if (!this.#send(conn, message)) failed.push(conn.ws);
    }
  }

  #flushAttachments(conns: readonly TurnConnection[]): void {
    for (const conn of conns) {
      if (!conn.changed || conn.session === null) continue;
      try {
        conn.ws.serializeAttachment(conn.session);
      } catch {}
    }
  }

  #flushCloses(turn: Turn): Turn {
    const conns: TurnConnection[] = [];
    let changed = false;
    for (const conn of turn.conns) {
      const taken = takeClose(conn);
      if (taken.close !== null) {
        changed = true;
        try {
          if (taken.close.code === null) conn.ws.close();
          else if (taken.close.reason === undefined) conn.ws.close(taken.close.code);
          else conn.ws.close(taken.close.code, taken.close.reason);
        } catch {}
      }
      conns.push(taken.conn);
    }
    return changed ? { ...turn, conns } : turn;
  }

  /** Stores and sends what the turn changed, all of it without an await before the write. */
  #finishTurn(turn: Turn, forceAlarm: boolean, alarms: Promise<void>[]): { turn: Turn; hardStop: boolean } {
    const alarmAt = this.#alarmTime(turn.state, turn.nowMs, turn.conns);
    const committed = this.#storage.commit(turn.stored, turn.state, alarmAt, forceAlarm);
    if (committed.hardStop) return { turn, hardStop: true };
    let next: Turn = { ...turn, state: committed.stored, stored: committed.stored };
    this.#flushAttachments(next.conns);
    const failed: WebSocket[] = [];
    for (const { conn, message } of next.sends) {
      const current = connectionOf(next, conn.ws);
      if (!this.#send(conn, message) && current !== null && !current.ended) failed.push(conn.ws);
    }
    if (next.broadcast || committed.changed) this.#broadcast(next, failed);
    next = this.#flushCloses({ ...next, sends: [], broadcast: false });
    if (committed.alarm !== null) alarms.push(committed.alarm);
    return this.#endFailedSends(next, failed, alarms);
  }

  #endFailedSends(turn: Turn, failed: WebSocket[], alarms: Promise<void>[]): { turn: Turn; hardStop: boolean } {
    if (failed.length === 0) return { turn, hardStop: false };
    const previousStored = turn.stored;
    let next = turn;
    for (const ws of failed) next = endConnectionTurn(next, ws, this.#turnHost, { code: 1011 });
    next = this.#flushCloses(next);
    this.#flushAttachments(next.conns);
    if (next.state === previousStored) return { turn: next, hardStop: false };
    const alarmAt = this.#alarmTime(next.state, next.nowMs, next.conns);
    const committed = this.#storage.commit(previousStored, next.state, alarmAt, false);
    if (committed.hardStop) return { turn: next, hardStop: true };
    next = { ...next, state: committed.stored, stored: committed.stored };
    this.#flushAttachments(next.conns);
    const nextFailed: WebSocket[] = [];
    if (committed.changed) this.#broadcast(next, nextFailed);
    if (committed.alarm !== null) alarms.push(committed.alarm);
    return this.#endFailedSends(next, nextFailed, alarms);
  }

  async #endRoom(turn: Turn, stored: RoomState, nowMs: number): Promise<void> {
    const ended = this.#endedTurn(turn);
    const failed: WebSocket[] = [];
    this.#broadcast(ended, failed);
    let next = ended;
    for (const original of ended.conns) {
      const conn = connectionOf(next, original.ws);
      if (conn !== null && !conn.ended && conn.open) {
        next = endConnectionTurn(next, conn.ws, this.#turnHost, {
          code: ROOM_CLOSE_CODES.ended,
          reason: "ended",
        });
      }
    }
    next = this.#flushCloses(next);
    this.#flushAttachments(next.conns);
    try {
      await this.#storage.removeAll();
      this.#missingFailures = 0;
    } catch (error) {
      try {
        await this.#storage.recordDeleteFailure(stored, nowMs);
      } catch {}
      throw error;
    }
  }

  #alarmTime(
    state: RoomState,
    nowMs: number,
    conns: readonly TurnConnection[],
    extra: ConnectionState | null = null,
  ): number | null {
    if (state.ended) return null;
    let wake = nextWakeMs(state);
    if (wake === null) return null;
    for (const conn of conns) {
      if (conn.ended || !isSocketOpen(conn.ws) || conn.session === null) continue;
      if (conn.session.player === null) wake = Math.min(wake, conn.session.openedAtMs + HELLO_DEADLINE_MS + 1);
    }
    if (extra?.player === null) wake = Math.min(wake, extra.openedAtMs + HELLO_DEADLINE_MS + 1);
    return wake <= nowMs ? nowMs + 1 : wake;
  }
}

type Operation =
  | { kind: "message"; ws: WebSocket; arrival: Arrival }
  | { kind: "close"; ws: WebSocket; code: number; reason: string }
  | { kind: "error"; ws: WebSocket }
  | { kind: "alarm" };

// The host calls the default export.
// oxlint-disable-next-line import/no-default-export
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const response =
        (await answerChallenge(request, {
          dayStore: (day) => env.CHALLENGE_DAYS.getByName(day),
          nowMs: () => Date.now(),
          firstDay: CHALLENGE.FIRST_DAY,
          withinLimit: async (limit, network) => {
            const limiter = limit === "start" ? env.START_LIMIT : env.API_LIMIT;
            return (await limiter.limit({ key: network })).success;
          },
        })) ??
        (await answerRooms(request, {
          room: (code) => env.ROOMS.getByName(code),
          allowance: env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME),
          nowMs: () => Date.now(),
          random: (below) => randomUint32() % below,
          isHill: (hillId) => challengeHill(hillId) !== null,
          withinLimit: async (limit: RoomLimit, network: string) => {
            const limiter = limit === "make" ? env.ROOM_LIMIT : env.JOIN_LIMIT;
            return (await limiter.limit({ key: network })).success;
          },
        }));
      return response ?? new Response(null, { status: 404, headers: HEADERS });
    } catch (error) {
      // For whoever follows the server's log: the player gets an answer the game can explain, without the details.
      logFailure(error);
      return refusal("failed");
    }
  },
};
