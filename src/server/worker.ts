import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE, CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { challengeHill, checkJump, type JumpCheck } from "../challenge/jump-check";
import type { Replay } from "../challenge/protocol";
import { createRoom, decide, nextWakeMs, viewFor, type RoomDeps, type RoomState } from "../multiplayer/room";
import type { RefusedMessage, RoomMessage, ServerMessage } from "../multiplayer/room-protocol";
import { ROOM, readRoomCode } from "../multiplayer/room-rules";
import { decodeInputs } from "../storage/input-codec";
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
import { HEADERS, refusal } from "./http";
import { answerRooms, type RemoteRoom, type RoomLimit } from "./room-api";
import { isLobbyChange } from "./room-connections";
import { createRoomStore, type RoomStore } from "./room-store";
import {
  HELLO_DEADLINE_MS,
  PING_RESPONSE,
  PING_TEXT,
  ROOM_CLOSE_CODES,
  acceptArrival,
  canAcceptConnection,
  closeSession,
  isConnectionLost,
  lobbyChange,
  lostAtMs,
  openSession,
  phaseOfSession,
  readArrival,
  readSession,
  type Arrival,
  type ConnectionState,
  type SocketState,
} from "./room-session";

interface RateLimit {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

interface RemoteBudget {
  take: (rows: number, nowMs: number) => Promise<boolean>;
}

interface BudgetNamespace {
  getByName: (network: string) => RemoteBudget;
}

interface Env {
  CHALLENGE_DAYS: { getByName: (day: string) => RemoteDay };
  ROOMS: { getByName: (code: string) => RemoteRoom };
  ROOM_BUDGETS?: BudgetNamespace;
  API_LIMIT: RateLimit;
  START_LIMIT: RateLimit;
  ROOM_LIMIT: RateLimit;
  JOIN_LIMIT: RateLimit;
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

const checkRoomJump = (hillId: string, seed: number, inputs: string): JumpCheck => {
  const hill = challengeHill(hillId);
  return hill === null ? { ok: false, error: "badInputs" } : checkJump(hill, seed, inputs);
};

const roomDepsAt = (nowMs: number, newSeed: number): RoomDeps => ({
  nowMs,
  newSeed,
  revision: CHALLENGE_REVISION,
  checkJump: checkRoomJump,
  isHill: (hillId) => challengeHill(hillId) !== null,
  framesOf: (inputs) => decodeInputs(inputs)?.length ?? null,
});

const WS_OPEN = 1;

interface SocketClose {
  readonly code: number | null;
  readonly reason?: string;
}

interface TurnConnection {
  readonly ws: WebSocket;
  readonly open: boolean;
  session: ConnectionState | null;
  ended: boolean;
  changed: boolean;
  close: SocketClose | null;
  setSession: (session: ConnectionState) => void;
  /** Marks it ended and clears who it belonged to, returning that player. */
  end: () => string | null;
  setClose: (close: SocketClose) => void;
  takeClose: () => SocketClose | null;
  markFlushed: () => void;
}

function turnConnection(ws: WebSocket, session: ConnectionState | null, open: boolean): TurnConnection {
  const conn: TurnConnection = {
    ws,
    open,
    session,
    ended: false,
    changed: false,
    close: null,
    setSession(next) {
      conn.session = next;
      conn.changed = true;
    },
    end() {
      const player = conn.session?.player ?? null;
      conn.ended = true;
      if (conn.session !== null) {
        conn.session = closeSession(conn.session);
        conn.changed = true;
      }
      return player;
    },
    setClose(close) {
      conn.close = close;
    },
    takeClose() {
      const close = conn.close;
      conn.close = null;
      return close;
    },
    markFlushed() {
      conn.changed = false;
    },
  };
  return conn;
}

interface RoomTurn {
  readonly nowMs: number;
  readonly conns: TurnConnection[];
  readonly sends: { conn: TurnConnection; message: ServerMessage }[];
  state: RoomState;
  stored: RoomState;
  broadcast: boolean;
  setState: (state: RoomState, markBroadcast?: boolean) => void;
  setStored: (state: RoomState) => void;
  markBroadcast: () => void;
  addSend: (conn: TurnConnection, message: ServerMessage) => void;
  openPlayer: (conn: TurnConnection) => string | null;
  hasOpenSocket: (player: string) => boolean;
}

function createTurn(nowMs: number, conns: TurnConnection[], state: RoomState): RoomTurn {
  const turn: RoomTurn = {
    nowMs,
    conns,
    sends: [],
    state,
    stored: state,
    broadcast: false,
    setState(next, markBroadcast = true) {
      turn.state = next;
      if (markBroadcast) turn.broadcast = true;
    },
    setStored(next) {
      turn.stored = next;
    },
    markBroadcast() {
      turn.broadcast = true;
    },
    addSend(conn, message) {
      turn.sends.push({ conn, message });
    },
    openPlayer(conn) {
      const player = conn.session?.player ?? null;
      return !conn.ended && conn.open && player !== null ? player : null;
    },
    hasOpenSocket(player) {
      return turn.conns.some((conn) => turn.openPlayer(conn) === player);
    },
  };
  return turn;
}

type Operation =
  | { kind: "message"; ws: WebSocket; arrival: Arrival }
  | { kind: "close"; ws: WebSocket; code: number; reason: string }
  | { kind: "error"; ws: WebSocket }
  | { kind: "alarm" };

const validCloseCode = (code: number): boolean =>
  code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code);

const DAY_MS = 86_400_000;
const BUDGET_SCHEMA =
  "CREATE TABLE IF NOT EXISTS budget (id INTEGER PRIMARY KEY CHECK (id = 1), day INTEGER NOT NULL, rows INTEGER NOT NULL)";

/** Counts the room rows one network spends on a UTC day, so it cannot stop the host's whole day. */
export class RoomBudget extends DurableObject {
  readonly #sql: (query: string, ...params: (string | number)[]) => Record<string, unknown>[];

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { storage } = this.ctx;
    this.#sql = (query, ...params) => storage.sql.exec(query, ...params).toArray();
    this.#sql(BUDGET_SCHEMA);
  }

  /** Takes the rows from today's budget; false when they would pass the limit. */
  take(rows: number, nowMs: number): boolean {
    const day = Math.floor(nowMs / DAY_MS);
    const row = this.#sql("SELECT day, rows FROM budget WHERE id = 1")[0];
    const used = row === undefined ? 0 : Number(row["rows"]);
    const sameDay = row !== undefined && Number(row["day"]) === day;
    const already = sameDay ? used : 0;
    if (already + rows > ROOM.MAX_NETWORK_ROWS_PER_DAY) return false;
    if (row === undefined) {
      this.#sql("INSERT INTO budget (id, day, rows) VALUES (1, ?, ?)", day, rows);
    } else {
      this.#sql("UPDATE budget SET day = ?, rows = ? WHERE id = 1", day, already + rows);
    }
    return true;
  }
}

/** One room of players jumping together, its state in the object's SQLite and its connections in hibernation. */
export class MultiplayerRoom extends DurableObject {
  readonly #code: string;
  readonly #store: RoomStore;
  readonly #budgets: BudgetNamespace | undefined;

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env: { ROOM_BUDGETS?: BudgetNamespace } = {}) {
    super(ctx, env);
    const { id, storage } = ctx;
    const code = readRoomCode(id.name ?? "");
    if (code === null || code !== id.name) throw new Error("a room is named after its code");
    this.#code = code;
    this.#budgets = env.ROOM_BUDGETS;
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

  /** Takes a WebSocket upgrade of a living room; a code with no room is refused without writing anything. */
  async fetch(request: Request): Promise<Response> {
    const state = this.#store.read();
    if (state === null) return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    const sockets = this.ctx.getWebSockets();
    const states: SocketState[] = sockets.map((ws) => ({
      open: ws.readyState === WS_OPEN,
      session: readSession(ws.deserializeAttachment()),
    }));
    if (!canAcceptConnection(states)) return refusal("tooMany");
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const network = request.headers.get("x-telemark-network");
    this.ctx.acceptWebSocket(server, network === null ? [] : [network]);
    const nowMs = Date.now();
    server.serializeAttachment(openSession(nowMs));
    const response = new Response(null, { status: 101, headers: HEADERS, webSocket: client });
    await this.#settleAlarm(state, nowMs, this.#connections(), false);
    return response;
  }

  #isOpen(ws: WebSocket): boolean {
    return ws.readyState === WS_OPEN;
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.#isOpen(ws)) return;
    try {
      // Reading what arrived, including hashing a hello's key, is the only await before the write.
      const arrival = await readArrival(message);
      if (!this.#isOpen(ws)) return;
      if (!(await this.#takeBudget(ws))) {
        await this.#handle({ kind: "close", ws, code: ROOM_CLOSE_CODES.tooMany, reason: "too many rows" });
        return;
      }
      await this.#handle({ kind: "message", ws, arrival });
    } catch (error) {
      this.#report(error);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      await this.#handle({ kind: "close", ws, code, reason });
    } catch (error) {
      this.#report(error);
    }
  }

  async webSocketError(ws: WebSocket, error: unknown): Promise<void> {
    this.#report(error);
    try {
      await this.#handle({ kind: "error", ws });
    } catch (handlerError) {
      this.#report(handlerError);
    }
  }

  /** Rings at nextWakeMs, every hello deadline and every silent connection's loss time. */
  async alarm(): Promise<void> {
    try {
      await this.#handle({ kind: "alarm" });
    } catch (error) {
      this.#report(error);
    }
  }

  async #takeBudget(ws: WebSocket): Promise<boolean> {
    if (this.#budgets === undefined) return true;
    const network = this.ctx.getTags(ws)[0];
    if (network === undefined) return true;
    return this.#budgets.getByName(network).take(2, Date.now());
  }

  #connections(extra?: WebSocket): TurnConnection[] {
    const sockets = this.ctx.getWebSockets();
    const all = extra !== undefined && !sockets.includes(extra) ? [...sockets, extra] : sockets;
    return all.map((ws) => turnConnection(ws, readSession(ws.deserializeAttachment()), ws.readyState === WS_OPEN));
  }

  #connectionOf(turn: RoomTurn, ws: WebSocket): TurnConnection | null {
    return turn.conns.find((conn) => conn.ws === ws) ?? null;
  }

  #decide(turn: RoomTurn, event: Parameters<typeof decide>[1]): void {
    const result = decide(turn.state, event, roomDepsAt(turn.nowMs, randomUint32()));
    if (result.state !== turn.state) turn.setState(result.state);
  }

  #disconnectIfAlone(turn: RoomTurn, player: string, lostAt?: number): void {
    if (turn.hasOpenSocket(player)) return;
    this.#decide(
      turn,
      lostAt === undefined ? { type: "disconnect", player } : { type: "disconnect", player, lostAtMs: lostAt },
    );
  }

  #endConnection(turn: RoomTurn, conn: TurnConnection, close?: SocketClose, lostAt?: number): void {
    if (conn.ended) return;
    const player = conn.end();
    if (close !== undefined) conn.setClose(close);
    if (player !== null) this.#disconnectIfAlone(turn, player, lostAt);
  }

  #reconcile(turn: RoomTurn): void {
    const present = new Set(turn.conns.map((conn) => turn.openPlayer(conn)).filter((id): id is string => id !== null));
    for (const player of turn.state.players) {
      if (player.connected && !present.has(player.id)) this.#decide(turn, { type: "disconnect", player: player.id });
    }
  }

  #applyHello(
    turn: RoomTurn,
    conn: TurnConnection,
    outcome: Extract<ReturnType<typeof acceptArrival>, { kind: "event" }>,
  ): void {
    const event = outcome.event;
    if (event.type !== "hello") return;
    const result = decide(turn.state, event, roomDepsAt(turn.nowMs, randomUint32()));
    if (result.state !== turn.state) turn.setState(result.state, false);
    if (result.refused !== null) {
      conn.setSession({ ...outcome.state, player: null, hello: false });
      turn.addSend(conn, { type: "refused", reason: result.refused });
      this.#endConnection(turn, conn, { code: ROOM_CLOSE_CODES.refused, reason: "refused" });
      return;
    }
    conn.setSession(outcome.state);
    for (const other of turn.conns) {
      if (other === conn || other.ended || !other.open || other.session?.player !== event.player) continue;
      this.#endConnection(turn, other, { code: ROOM_CLOSE_CODES.replaced, reason: "replaced" });
    }
    turn.markBroadcast();
  }

  #applyJoined(
    turn: RoomTurn,
    conn: TurnConnection,
    outcome: Extract<ReturnType<typeof acceptArrival>, { kind: "event" }>,
  ): void {
    const event = outcome.event;
    if (event.type === "hello") return;
    const from = phaseOfSession(outcome.state, event.type === "phase" ? event.round : 0);
    const decided = event.type === "phase" ? { ...event, from: from ?? "gate" } : event;
    const result = decide(turn.state, decided, roomDepsAt(turn.nowMs, randomUint32()));
    let session = outcome.state;
    if (result.refused !== null) {
      conn.setSession(session);
      turn.addSend(conn, { type: "refused", reason: result.refused });
      if (result.state !== turn.state) turn.setState(result.state);
      return;
    }
    if (isLobbyChange(turn.state, event, result.state)) {
      const counted = lobbyChange(session, turn.nowMs);
      if (counted === null) {
        conn.setSession(session);
        this.#endConnection(turn, conn, { code: ROOM_CLOSE_CODES.lobby, reason: "lobby" });
        return;
      }
      session = counted;
    }
    if (event.type === "phase") {
      const previous = from ?? "gate";
      session = { ...session, phase: event.phase, phaseRound: event.round };
      if (event.phase !== previous) turn.markBroadcast();
    }
    conn.setSession(session);
    if (result.state !== turn.state) turn.setState(result.state);
    if (event.type === "leave") this.#endConnection(turn, conn, { code: 1000, reason: "left" });
  }

  #onMessage(turn: RoomTurn, conn: TurnConnection, arrival: Arrival): void {
    if (!conn.open || conn.ended || conn.session === null) {
      if (conn.open && !conn.ended) this.#endConnection(turn, conn, { code: ROOM_CLOSE_CODES.badMessage });
      return;
    }
    const outcome = acceptArrival(conn.session, arrival, turn.nowMs);
    if (outcome.kind === "close") {
      conn.setSession(outcome.state);
      this.#endConnection(turn, conn, { code: outcome.code });
      return;
    }
    if (outcome.event.type === "hello") this.#applyHello(turn, conn, outcome);
    else this.#applyJoined(turn, conn, outcome);
  }

  #onClose(turn: RoomTurn, conn: TurnConnection, code: number, reason: string): void {
    const reply: SocketClose = validCloseCode(code) ? { code, reason } : { code: null };
    if (!conn.ended) {
      this.#endConnection(turn, conn, reply);
      return;
    }
    if (conn.close === null) conn.setClose(reply);
  }

  #onAlarm(turn: RoomTurn): void {
    for (const conn of turn.conns) {
      if (!conn.open || conn.ended || conn.session === null) continue;
      if (conn.session.player === null) {
        if (turn.nowMs - conn.session.openedAtMs > HELLO_DEADLINE_MS) {
          this.#endConnection(turn, conn, { code: ROOM_CLOSE_CODES.noHello, reason: "no hello" });
        }
        continue;
      }
      if (turn.state.phase !== "round") continue;
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(conn.ws)?.getTime() ?? null;
      if (!isConnectionLost(lastPing, conn.session.openedAtMs, turn.nowMs)) continue;
      const lostAt = lostAtMs(lastPing, conn.session.openedAtMs);
      this.#endConnection(turn, conn, { code: ROOM_CLOSE_CODES.lost, reason: "lost" }, lostAt);
    }
    const result = decide(turn.state, { type: "tick" }, roomDepsAt(turn.nowMs, randomUint32()));
    if (result.state !== turn.state) turn.setState(result.state);
  }

  async #handle(op: Operation): Promise<void> {
    const nowMs = Date.now();
    const conns = this.#connections("ws" in op ? op.ws : undefined);
    const before = this.#store.read();
    if (before === null) {
      await this.#handleMissing(conns, op);
      return;
    }
    const turn = createTurn(nowMs, conns, before);
    this.#reconcile(turn);
    if (op.kind === "message") {
      const conn = this.#connectionOf(turn, op.ws);
      if (conn === null || !conn.open || conn.ended) return;
      this.#onMessage(turn, conn, op.arrival);
    } else if (op.kind === "close") {
      const conn = this.#connectionOf(turn, op.ws);
      if (conn !== null) this.#onClose(turn, conn, op.code, op.reason);
    } else if (op.kind === "error") {
      const conn = this.#connectionOf(turn, op.ws);
      if (conn !== null) this.#endConnection(turn, conn, { code: 1011 });
    } else {
      this.#onAlarm(turn);
    }
    await this.#finish(turn, op.kind === "alarm");
  }

  async #handleMissing(conns: TurnConnection[], op: Operation): Promise<void> {
    for (const conn of conns) {
      if (!conn.open || conn.ended) continue;
      conn.end();
      conn.setClose({ code: ROOM_CLOSE_CODES.ended, reason: "ended" });
    }
    this.#flushAttachments(conns);
    for (const conn of conns) this.#flushClose(conn);
    if (op.kind === "alarm") {
      const alarm = await this.ctx.storage.getAlarm();
      if (alarm !== null) await this.ctx.storage.deleteAll();
    }
  }

  #viewPhase(turn: RoomTurn, playerId: string): "gate" | "flying" | null {
    for (const conn of turn.conns) {
      if (conn.session?.player !== playerId) continue;
      const phase = phaseOfSession(conn.session, turn.state.round);
      if (phase !== null) return phase;
    }
    return null;
  }

  #viewMessage(turn: RoomTurn, player: string): RoomMessage {
    return {
      type: "room",
      view: viewFor(turn.state, player, turn.nowMs, (id) => this.#viewPhase(turn, id)),
    };
  }

  #send(conn: TurnConnection, message: ServerMessage): boolean {
    const wire: RoomMessage | RefusedMessage = message;
    try {
      conn.ws.send(JSON.stringify(wire));
      return true;
    } catch {
      return false;
    }
  }

  #broadcast(turn: RoomTurn, failed: TurnConnection[]): void {
    for (const conn of turn.conns) {
      const player = conn.session?.player ?? null;
      if (conn.ended || !conn.open || player === null) continue;
      if (!this.#send(conn, this.#viewMessage(turn, player))) failed.push(conn);
    }
  }

  #flushAttachments(conns: readonly TurnConnection[]): void {
    for (const conn of conns) {
      if (!conn.changed || conn.session === null) continue;
      try {
        conn.ws.serializeAttachment(conn.session);
        conn.markFlushed();
      } catch {
        // The connection is gone; its attachment no longer matters.
      }
    }
  }

  #flushClose(conn: TurnConnection): void {
    const close = conn.takeClose();
    if (close === null) return;
    try {
      if (close.code === null) conn.ws.close();
      else if (close.reason === undefined) conn.ws.close(close.code);
      else conn.ws.close(close.code, close.reason);
    } catch {
      // The connection was already closed.
    }
  }

  async #finish(turn: RoomTurn, forceAlarm: boolean): Promise<void> {
    if (turn.state.ended) {
      await this.#endRoom(turn);
      return;
    }
    const wrote = turn.state !== turn.stored && this.#store.write(turn.stored, turn.state);
    turn.setStored(turn.state);
    this.#flushAttachments(turn.conns);
    const failed: TurnConnection[] = [];
    for (const { conn, message } of turn.sends) {
      if (!this.#send(conn, message) && !conn.ended) failed.push(conn);
    }
    if (turn.broadcast || wrote) this.#broadcast(turn, failed);
    for (const conn of turn.conns) this.#flushClose(conn);
    this.#endFailedSends(turn, failed);
    await this.#settleAlarm(turn.state, turn.nowMs, turn.conns, forceAlarm);
  }

  #endFailedSends(turn: RoomTurn, failed: TurnConnection[]): void {
    let pending = failed;
    while (pending.length > 0) {
      const previous = turn.state;
      for (const conn of pending) {
        this.#endConnection(turn, conn, { code: 1011 });
        this.#flushClose(conn);
      }
      this.#flushAttachments(turn.conns);
      if (turn.state === previous) return;
      if (this.#store.write(previous, turn.state)) {
        turn.setStored(turn.state);
        this.#flushAttachments(turn.conns);
        const nextFailed: TurnConnection[] = [];
        this.#broadcast(turn, nextFailed);
        pending = nextFailed;
      } else {
        return;
      }
    }
  }

  async #endRoom(turn: RoomTurn): Promise<void> {
    const failed: TurnConnection[] = [];
    this.#broadcast(turn, failed);
    for (const conn of turn.conns) {
      if (!conn.ended && conn.open) this.#endConnection(turn, conn, { code: ROOM_CLOSE_CODES.ended, reason: "ended" });
      this.#flushClose(conn);
    }
    this.#flushAttachments(turn.conns);
    try {
      await this.ctx.storage.deleteAll();
    } catch (error) {
      this.#report(error);
    }
  }

  #alarmTime(state: RoomState, nowMs: number, conns: readonly TurnConnection[]): number | null {
    if (state.ended) return null;
    let wake = nextWakeMs(state);
    if (wake === null) return null;
    for (const conn of conns) {
      if (conn.ended || conn.ws.readyState !== WS_OPEN || conn.session === null) continue;
      if (conn.session.player === null) {
        wake = Math.min(wake, conn.session.openedAtMs + HELLO_DEADLINE_MS + 1);
        continue;
      }
      if (state.phase !== "round") continue;
      const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(conn.ws)?.getTime() ?? null;
      wake = Math.min(wake, lostAtMs(lastPing, conn.session.openedAtMs) + 1);
    }
    return wake <= nowMs ? nowMs + 1 : wake;
  }

  async #settleAlarm(state: RoomState, nowMs: number, conns: readonly TurnConnection[], force: boolean): Promise<void> {
    const atMs = this.#alarmTime(state, nowMs, conns);
    if (atMs === null) return;
    const current = await this.ctx.storage.getAlarm();
    if (force || current === null || atMs < current) await this.ctx.storage.setAlarm(atMs);
  }

  /** Reports a failure without the content of any message: name and stack places only. */
  #report(error: unknown): void {
    logFailure(error, true);
  }
}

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
