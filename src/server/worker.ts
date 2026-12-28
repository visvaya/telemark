import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { challengeHill } from "../challenge/jump-check";
import type { Replay } from "../challenge/protocol";
import { createRoom, nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import type { ServerMessage } from "../multiplayer/room-protocol";
import { ROOM, readRoomCode } from "../multiplayer/room-rules";
import {
  allowanceRetryMs,
  createAllowanceStore,
  hmacNetwork,
  ROOM_ALLOWANCE_NAME,
  type AllowanceStore,
} from "./allowance-store";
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
import { createRoomStore, type RoomStore } from "./room-store";
import {
  HELLO_DEADLINE_MS,
  PING_RESPONSE,
  PING_TEXT,
  ROOM_CLOSE_CODES,
  canAcceptConnection,
  lostAtMs,
  openSession,
  phaseOfSession,
  readArrival,
  readSession,
  spendRows,
  type Arrival,
  type SocketState,
} from "./room-session";
import {
  closeExhaustedTurn,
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
  withConnection,
  withSession,
  withStored,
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

const DELETE_RETRY_MS = 60_000;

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

  /** Deletes the day's key and every network's rows; a failed deletion sets a retry alarm and throws. */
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
      await this.ctx.storage.setAlarm(nowMs + allowanceRetryMs);
      throw error;
    }
  }
}

/** One room of players jumping together, its state in the object's SQLite and its connections in hibernation. */
export class MultiplayerRoom extends DurableObject {
  readonly #code: string;
  readonly #store: RoomStore;
  readonly #allowance: RemoteAllowance;
  readonly #queues = new WeakMap<WebSocket, Promise<void>>();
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
    this.#store = createRoomStore({
      sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
      atomically: (change) => storage.transactionSync(change),
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PING_RESPONSE));
  }

  /** Makes the room here unless one lives here already. */
  async create(hillId: string, nowMs: number): Promise<boolean> {
    const room = createRoom(this.#code, hillId, nowMs);
    if (!this.#store.create(room)) return false;
    await this.#settleAlarm(room, nowMs, this.#connections(), false);
    return true;
  }

  /** Takes a WebSocket upgrade of a living room, taking its rows once before accepting the socket. */
  async fetch(request: Request): Promise<Response> {
    if (this.#store.read() === null) return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    if (!canAcceptConnection(this.#socketStates())) return refusal("tooMany");
    const network = request.headers.get(ROOM_NETWORK_HEADER);
    if (network === null || network === "") return refusal("failed");
    const refusedGrant = await this.#takeGrant(network, ROOM.CONNECTION_ROWS + ROOM.CONNECTION_END_ROWS);
    if (refusedGrant !== null) return refusedGrant;
    // The grant awaited another object: the room may have gone or filled meanwhile.
    const state = this.#store.read();
    if (state === null) return refusal("notFound");
    if (!canAcceptConnection(this.#socketStates())) return refusal("tooMany");
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const nowMs = Date.now();
    server.serializeAttachment(openSession(nowMs, ROOM.CONNECTION_ROWS));
    const response = new Response(null, { status: 101, headers: HEADERS, webSocket: client });
    await this.#settleAlarm(state, nowMs, this.#connections(), false);
    return response;
  }

  async #takeGrant(network: string, rows: number): Promise<Response | null> {
    try {
      const outcome = await this.#allowance.grant(network, rows, Date.now());
      return outcome ? null : refusal("dayFull");
    } catch {
      return refusal("failed");
    }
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

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const parsed = readArrival(message);
    return this.#enqueue(ws, async () => {
      try {
        if (!this.#isOpen(ws)) return;
        const arrival: Arrival =
          parsed.kind === "hello"
            ? { kind: "hello", hello: parsed.hello, player: await hashPlayerKey(parsed.hello.key) }
            : parsed;
        await this.#handle({ kind: "message", ws, arrival });
      } catch (error) {
        this.#report(error);
      }
    });
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    return this.#enqueue(ws, async () => {
      try {
        await this.#handle({ kind: "close", ws, code, reason });
      } catch (error) {
        this.#report(error);
      }
    });
  }

  webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    this.#report(error);
    return this.#enqueue(ws, async () => {
      try {
        await this.#handle({ kind: "error", ws });
      } catch (handlerError) {
        this.#report(handlerError);
      }
    });
  }

  /** Rings at nextWakeMs, every hello deadline and every silent connection's loss time. */
  async alarm(): Promise<void> {
    try {
      await this.#handle({ kind: "alarm" });
    } catch (error) {
      this.#report(error);
      throw error;
    }
  }

  #connections(extra?: WebSocket): TurnConnection[] {
    const sockets = this.ctx.getWebSockets();
    const all = extra !== undefined && !sockets.includes(extra) ? [...sockets, extra] : sockets;
    return all.map((ws) => turnConnection(ws, readSession(ws.deserializeAttachment()), isSocketOpen(ws)));
  }

  async #handle(op: Operation): Promise<void> {
    const nowMs = Date.now();
    const conns = this.#connections("ws" in op ? op.ws : undefined);
    const before = this.#store.read();
    if (before === null) {
      await this.#handleMissing(conns, op);
      return;
    }
    let turn = reconcileTurn(createTurn(nowMs, conns, before), this.#turnHost);
    let roundStarted = false;
    let chargedWs: WebSocket | null = null;
    if (op.kind === "message") {
      const conn = connectionOf(turn, op.ws);
      if (conn === null || !conn.open || conn.ended) return;
      chargedWs = op.ws;
      const result = onMessageTurn(turn, op.ws, op.arrival, this.#turnHost);
      turn = result.turn;
      roundStarted = result.roundStarted;
    } else if (op.kind === "close") {
      turn = onCloseTurn(turn, op.ws, op.code, op.reason, this.#turnHost);
    } else if (op.kind === "error") {
      turn = endConnectionTurn(turn, op.ws, this.#turnHost, { code: 1011 });
    } else {
      turn = onAlarmTurn(turn, this.#turnHost);
    }
    if (turn.state.ended) {
      await this.#endRoom(turn);
      return;
    }
    // Nothing is awaited from reading the room to here and on to the alarm, so no other event comes in between.
    const first = this.#finish(turn);
    turn = first.turn;
    if (chargedWs !== null) turn = this.#charge(turn, chargedWs, first.writes + (roundStarted ? ROOM.ROUND_ALARMS : 0));
    turn = this.#finish(closeExhaustedTurn(turn, this.#turnHost)).turn;
    const alarmSet = await this.#settleAlarm(turn.state, nowMs, turn.conns, op.kind === "alarm");
    if (alarmSet && chargedWs !== null && !roundStarted) this.#chargeAlarm(chargedWs);
  }

  #charge(turn: Turn, ws: WebSocket, rows: number): Turn {
    const conn = connectionOf(turn, ws);
    if (rows === 0 || !conn?.session) return turn;
    return withConnection(turn, withSession(conn, spendRows(conn.session, rows)));
  }

  /** Charges the alarm just set, on the connection as it is now: other events may have run while it was set. */
  #chargeAlarm(ws: WebSocket): void {
    const session = readSession(ws.deserializeAttachment());
    if (session !== null && isSocketOpen(ws)) ws.serializeAttachment(spendRows(session, 1));
  }

  async #handleMissing(conns: TurnConnection[], op: Operation): Promise<void> {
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
      } catch {
        // The connection was already closed.
      }
    }
    if (op.kind === "alarm") {
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm !== null) {
        try {
          await this.ctx.storage.deleteAll();
        } catch (error) {
          await this.ctx.storage.setAlarm(Date.now() + DELETE_RETRY_MS);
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
      } catch {
        // The connection is gone; its attachment no longer matters.
      }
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
        } catch {
          // The connection was already closed.
        }
      }
      conns.push(taken.conn);
    }
    return changed ? { ...turn, conns } : turn;
  }

  /** Stores and sends what the turn changed, all of it without an await. */
  #finish(turn: Turn): { turn: Turn; writes: number } {
    let writes = 0;
    if (turn.state !== turn.stored && this.#store.write(turn.stored, turn.state)) writes += 1;
    let next = withStored(turn, turn.state);
    this.#flushAttachments(next.conns);
    const failed: WebSocket[] = [];
    for (const { conn, message } of next.sends) {
      const current = connectionOf(next, conn.ws);
      if (!this.#send(conn, message) && current !== null && !current.ended) failed.push(conn.ws);
    }
    if (next.broadcast || writes > 0) this.#broadcast(next, failed);
    next = this.#flushCloses({ ...next, sends: [], broadcast: false });
    const endFailed = this.#endFailedSends(next, failed);
    next = endFailed.turn;
    return { turn: next, writes: writes + endFailed.writes };
  }

  #endFailedSends(turn: Turn, failed: WebSocket[]): { turn: Turn; writes: number } {
    let pending = failed;
    let next = turn;
    let writes = 0;
    while (pending.length > 0) {
      const previous = next.state;
      for (const ws of pending) next = endConnectionTurn(next, ws, this.#turnHost, { code: 1011 });
      next = this.#flushCloses(next);
      this.#flushAttachments(next.conns);
      if (next.state === previous) return { turn: next, writes };
      if (!this.#store.write(previous, next.state)) return { turn: next, writes };
      writes += 1;
      next = withStored(next, next.state);
      this.#flushAttachments(next.conns);
      const nextFailed: WebSocket[] = [];
      this.#broadcast(next, nextFailed);
      pending = nextFailed;
    }
    return { turn: next, writes };
  }

  async #endRoom(turn: Turn): Promise<void> {
    const failed: WebSocket[] = [];
    this.#broadcast(turn, failed);
    let next = turn;
    for (const original of turn.conns) {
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
      await this.ctx.storage.deleteAll();
    } catch (error) {
      await this.ctx.storage.setAlarm(turn.nowMs + DELETE_RETRY_MS);
      throw error;
    }
  }

  #alarmTime(state: RoomState, nowMs: number, conns: readonly TurnConnection[]): number | null {
    if (state.ended) return null;
    let wake = nextWakeMs(state);
    if (wake === null) return null;
    for (const conn of conns) {
      if (conn.ended || !isSocketOpen(conn.ws) || conn.session === null) continue;
      if (conn.session.player === null) {
        wake = Math.min(wake, conn.session.openedAtMs + HELLO_DEADLINE_MS + 1);
        continue;
      }
      if (state.phase !== "round") continue;
      wake = Math.min(wake, lostAtMs(this.#turnHost.lastPingMs(conn.ws), conn.session.openedAtMs) + 1);
    }
    return wake <= nowMs ? nowMs + 1 : wake;
  }

  async #settleAlarm(
    state: RoomState,
    nowMs: number,
    conns: readonly TurnConnection[],
    force: boolean,
  ): Promise<boolean> {
    const atMs = this.#alarmTime(state, nowMs, conns);
    if (atMs === null) return false;
    const current = await this.ctx.storage.getAlarm();
    if (!force && current !== null && atMs >= current) return false;
    await this.ctx.storage.setAlarm(atMs);
    return true;
  }

  /** Reports a failure without the content of any message: name and stack places only. */
  #report(error: unknown): void {
    logFailure(error, true);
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
