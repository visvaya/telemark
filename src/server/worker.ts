import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { challengeHill } from "../challenge/jump-check";
import type { Replay } from "../challenge/protocol";
import { createRoom, nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import { coversRound, isLow, planListCharges, planWrite, withTopUp } from "../multiplayer/room-meter";
import type { ServerMessage } from "../multiplayer/room-protocol";
import { deleteRetryMs, evenBelow, isRoomId, ROOM, utcDayOf } from "../multiplayer/room-rules";
import { createAllowanceStore, hmacNetwork, ROOM_ALLOWANCE_NAME, type AllowanceStore } from "./allowance-store";
import { answerChallenge } from "./challenge-api";
import {
  createDayStore,
  type DayStore,
  type IssueOutcome,
  type JumpToRecord,
  type RecordOutcome,
  type UseOutcome,
} from "./day-store";
import { dayEnds, endDay } from "./day-end";
import { allowanceNetworkOf, HEADERS, hashPlayerKey, refusal } from "./http";
import {
  answerRooms,
  ROOM_NETWORK_HEADER,
  type CreateRoomRequest,
  type RemoteAllowance,
  type RoomLimit,
} from "./room-api";
import { ROOM_LIST_NAME, type RemoteRoomList } from "./room-list-types";
import {
  handleListMessage,
  syncListNow,
  type ListFlags,
  type ListHost,
  type ListTurnContext,
  type RoomOperation,
} from "./room-list-actions";
import { failureDetail } from "./failure-detail";
import type { Env, RoomEnv } from "./worker-env";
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

export { RoomList } from "./room-list-object";
/** Writes a server failure to its log, without any content of the message that failed. */
function logFailure(error: unknown, placesOnly = false): void {
  // oxlint-disable-next-line no-console -- the log of the server is its console
  console.error(...failureDetail(error, placesOnly));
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

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** A fresh 32-byte key for one allowance day, as hex; the host gives the draw. */
const randomAllowanceKey = (): string => hexOf(crypto.getRandomValues(new Uint8Array(32)));

/** A fresh random room id: 16 bytes as lowercase hex. */
const randomRoomId = (): string => hexOf(crypto.getRandomValues(new Uint8Array(16)));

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
    const { outcome, createdDay } = await this.#store.grant(network, rows, nowMs);
    if (outcome !== "granted") return false;
    if (createdDay) await this.ctx.storage.setAlarm(this.#store.dayEndAlarmMs(this.#store.dayOf(nowMs)));
    return true;
  }

  /** Gives unspent rows of a day's grant back to the day's total, not to any network's own count. */
  returnRows(rows: number, day: number, nowMs: number): Promise<void> {
    this.#store.returnRows(rows, day, nowMs);
    return Promise.resolve();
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
  readonly #id: string;
  readonly #storage: RoomStorage;
  readonly #allowance: RemoteAllowance;
  readonly #list: RemoteRoomList;
  readonly #queues = new WeakMap<WebSocket, Promise<void>>();
  #listQueue: Promise<unknown> = Promise.resolve();
  #codeQueue: Promise<unknown> = Promise.resolve();
  #missingFailures = 0;
  readonly #listFlags: ListFlags = { reportedRevision: null, listPending: false, rowMayExist: false };
  readonly #listHost: ListHost;
  readonly #turnHost: TurnHost = {
    newSeed: randomUint32,
    lastPingMs: (ws) => this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
  };

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env: RoomEnv) {
    super(ctx, env);
    const { id, storage } = ctx;
    const name = id.name ?? "";
    if (name === "") throw new Error("a room needs its random id");
    this.#id = name;
    this.#allowance = env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME);
    this.#list = env.ROOM_LIST.getByName(ROOM_LIST_NAME);
    this.#storage = createRoomStorage(storage);
    this.#listHost = {
      id: this.#id,
      list: this.#list,
      flags: this.#listFlags,
      logFailure: (error) => logFailure(error, true),
      readState: () => this.#storage.read(),
      connections: (extra) => this.#connections(extra),
      missing: (conns, op, nowMs) => this.#handleMissing(conns, op, nowMs),
      turnNow: (op, context, tasks) => this.#turnNow(op, context, tasks),
      listOp: (task) => this.#listOp(task),
      codeOp: (task) => this.#codeOp(task),
      queueSync: (renew) => this.#queueListSync(renew),
      random: (below) => evenBelow(randomUint32, below),
      now: () => Date.now(),
    };
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PING_RESPONSE));
  }

  /** Makes the room here with its making grant, unless one lives here already. */
  async create(request: CreateRoomRequest): Promise<boolean> {
    const networkKey = hexOf(crypto.getRandomValues(new Uint8Array(32)));
    const room = createRoom(request.code, request.hillId, request.nowMs, {
      id: request.id,
      access: request.access,
      name: request.name,
      places: request.places,
      networkKey,
    });
    const day = utcDayOf(request.nowMs);
    const initial: RoomState = {
      ...room,
      meter: { granted: ROOM.MAKE_ROOM_ROWS, spent: 0, day },
    };
    const alarmAt = nextWakeMs(initial);
    if (alarmAt === null) throw new Error("a new room has no idle alarm");
    return this.#storage.create(initial, ROOM.MAKE_ROOM_ROWS, day, alarmAt, ROOM.LIST_CLAIM_ROWS);
  }

  /** Takes a WebSocket upgrade of a living room, topping the room up before accepting the socket if it is low. */
  async fetch(request: Request): Promise<Response> {
    let pathName: string | null = null;
    try {
      pathName = decodeURIComponent(new URL(request.url).pathname.split("/").at(-1) ?? "");
    } catch {}
    const initial = this.#storage.read();
    if (initial === null || initial.ended) return refusal("notFound");
    if (pathName !== null && isRoomId(pathName) && initial.access !== "open") return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    if (!canAcceptConnection(this.#socketStates(), initial.places)) return refusal("tooMany");
    const network = request.headers.get(ROOM_NETWORK_HEADER);
    if (network === null || network === "") return refusal("failed");
    const networkHash = await hmacNetwork(initial.networkKey, network);
    const fresh = () => {
      const state = this.#storage.read();
      if (state === null || state.ended) return { refusal: refusal("notFound") } as const;
      if (pathName !== null && isRoomId(pathName) && state.access !== "open")
        return { refusal: refusal("notFound") } as const;
      if (!canAcceptConnection(this.#socketStates(), state.places)) return { refusal: refusal("tooMany") } as const;
      return { state } as const;
    };
    const first = fresh();
    if ("refusal" in first) return first.refusal;
    let state = first.state;
    let nowMs = Date.now();
    const today = utcDayOf(nowMs);
    const left = state.meter.granted - state.meter.spent;
    const topUp = state.meter.day !== today || left < ROOM.LOW_ROWS;
    let rows = 0;
    if (topUp) {
      try {
        if (!(await this.#allowance.grant(allowanceNetworkOf(network), ROOM.TOP_UP_ROWS, nowMs)))
          return refusal("dayFull");
      } catch {
        return refusal("failed");
      }
      rows = ROOM.TOP_UP_ROWS;
      // The grant awaited another object: read state, meter and sockets again.
      const again = fresh();
      if ("refusal" in again) return again.refusal;
      state = again.state;
      nowMs = Date.now();
    }
    const nextState = withTopUp(state, rows, nowMs);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const acceptedAtMs = Date.now();
    const session = openSession(acceptedAtMs, networkHash);
    const alarmAt = this.#alarmTime(nextState, acceptedAtMs, this.#connections(), session);
    const committed = this.#storage.commit(state, nextState, alarmAt, false, acceptedAtMs);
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

  /** Ends the room when no player other than its owner is connected; the owner's connections close as ended. */
  async endIfEmpty(owner: string, nowMs: number): Promise<boolean> {
    const state = this.#storage.read();
    if (state === null || state.ended) return true;
    if (state.players.some((player) => player.id !== owner && player.connected)) return false;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(ROOM_CLOSE_CODES.ended, "ended");
      } catch {}
    }
    await this.#releaseList(state, nowMs);
    await this.#storage.removeAll();
    await this.#returnUnspent(state.meter, nowMs);
    return true;
  }

  /** True while the object still holds a living room. */
  hasRoom(): Promise<boolean> {
    const state = this.#storage.read();
    return Promise.resolve(state !== null && !state.ended);
  }

  #socketStates(): SocketState[] {
    return this.ctx.getWebSockets().map((ws) => ({
      open: isSocketOpen(ws),
      session: readSession(ws.deserializeAttachment()),
    }));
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
      if (!isSocketOpen(ws)) return;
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

  /** Runs one list operation after all earlier ones of this room, so no older report can overwrite a newer one. */
  #listOp<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#listQueue.then(task, task);
    this.#listQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** Serializes code claims of this room, which do not touch the listed row. */
  #codeOp<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#codeQueue.then(task, task);
    this.#codeQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** Tells the list a room is gone, retiring its code for a day; a failure is logged and left to the row's time. */
  async #releaseList(state: RoomState, nowMs: number): Promise<void> {
    try {
      await this.#listOp(() => this.#list.releaseRoom(state.id, state.code, nowMs));
      this.#listFlags.reportedRevision = null;
      this.#listFlags.listPending = false;
      this.#listFlags.rowMayExist = false;
    } catch (error) {
      this.#listFlags.listPending = true;
      logFailure(error, true);
    }
  }

  /** Gives the day the unspent rows of a room whose grant is of today, after its deletion. */
  async #returnUnspent(meter: RoomState["meter"], nowMs: number): Promise<void> {
    if (meter.day !== utcDayOf(nowMs)) return;
    const unspent = meter.granted - meter.spent - ROOM.DELETE_ROWS;
    if (unspent < ROOM.RETURN_MIN_ROWS) return;
    try {
      await this.#allowance.returnRows(unspent, meter.day, nowMs);
    } catch (error) {
      logFailure(error, true);
    }
  }

  #queueListSync(renew: boolean): Promise<void> {
    return this.#listOp(() => syncListNow(this.#listHost, renew));
  }

  /** Handles one event. Its alarms and list work are awaited only at the end. */
  async #handle(op: Operation): Promise<void> {
    const tasks: Promise<void>[] = [];
    try {
      if (
        op.kind === "message" &&
        op.arrival.kind === "message" &&
        (op.arrival.message.type === "newCode" || op.arrival.message.type === "access")
      ) {
        await handleListMessage(this.#listHost, op, tasks);
      } else {
        await this.#turnNow(op, {}, tasks);
      }
    } finally {
      await Promise.all(tasks);
    }
  }

  /** Runs the ordinary synchronous turn: read state, decide, commit, send, with no await in between. */
  async #turnNow(op: Operation, context: ListTurnContext, tasks: Promise<void>[]): Promise<void> {
    const applied = this.#applyTurn(op, context, tasks);
    if (applied.kind === "missing") {
      await this.#handleMissing(applied.conns, op, applied.nowMs);
      return;
    }
    if (applied.kind === "ended") {
      await this.#endRoom(applied.turn, applied.stored, applied.nowMs);
      return;
    }
    if (applied.kind === "hardStop") {
      await this.#endRoom(this.#endedTurn(applied.turn), applied.turn.stored, applied.nowMs);
      return;
    }
    if (applied.report) tasks.push(this.#queueListSync(true));
    if (applied.hidden) tasks.push(this.#queueListSync(false));
  }

  #applyTurn(op: Operation, context: ListTurnContext, tasks: Promise<void>[]): AppliedTurn {
    const nowMs = Date.now();
    const conns = this.#connections("ws" in op ? op.ws : undefined);
    const before = this.#storage.read();
    if (before === null) return { kind: "missing", conns, nowMs };
    const reconciled = reconcileTurn(createTurn(nowMs, conns, before), this.#turnHost);
    let turn = reconciled;
    let handledWs: WebSocket | null = null;
    const today = utcDayOf(nowMs);
    const oldOutsideRound = before.meter.day < today && before.phase !== "round";
    if (op.kind === "message") {
      const conn = connectionOf(turn, op.ws);
      if (conn === null || !conn.open || conn.ended) return { kind: "done", report: false, hidden: false };
      const leaves = op.arrival.kind === "message" && op.arrival.message.type === "leave";
      if (oldOutsideRound && op.arrival.kind !== "hello" && !leaves) {
        this.#renewRaw(turn, op.ws, nowMs);
        return { kind: "done", report: false, hidden: false };
      }
      handledWs = op.ws;
      const result = onMessageTurn(turn, op.ws, op.arrival, this.#turnHost, context.options ?? {});
      turn = result.turn;
      if (result.roundStarted && (oldOutsideRound || !coversRound(turn.state))) {
        this.#renewRaw(reconciled, op.ws, nowMs);
        return { kind: "done", report: false, hidden: false };
      }
    } else if (op.kind === "close") {
      turn = onCloseTurn(turn, op.ws, op.code, op.reason, this.#turnHost);
    } else if (op.kind === "error") {
      turn = endConnectionTurn(turn, op.ws, this.#turnHost, { code: 1011 });
    } else {
      turn = onAlarmTurn(turn, this.#turnHost);
    }
    if (turn.state.ended) return { kind: "ended", turn, stored: turn.stored, nowMs };
    const first = this.#finishTurn(turn, op.kind === "alarm", context, tasks);
    if (first.hardStop) return { kind: "hardStop", turn: first.turn, nowMs };
    turn = first.turn;
    let report = first.report;
    let hidden = first.hidden;
    if (handledWs !== null && turn.state.phase !== "round" && isLow(turn.state, today)) {
      const renewed = this.#renewLow(turn, handledWs, before, today, tasks);
      if (renewed.hardStop) return { kind: "hardStop", turn: renewed.turn, nowMs };
      turn = renewed.turn;
      report = report || renewed.report;
      hidden = hidden || renewed.hidden;
    }
    if (turn.state.ended) return { kind: "ended", turn, stored: turn.stored, nowMs };
    return { kind: "done", report, hidden };
  }

  /** Closes a connection that just spent the last rows outside a round with `renew`, or renews its day. */
  #renewLow(turn: Turn, ws: WebSocket, before: RoomState, today: number, tasks: Promise<void>[]): TurnOutcome {
    const conn = connectionOf(turn, ws);
    if (conn === null || !conn.open || conn.ended || conn.session === null)
      return { turn, hardStop: false, report: false, hidden: false };
    if (before.meter.day < today) {
      this.#closeRaw(ws);
      return { turn, hardStop: false, report: false, hidden: false };
    }
    const next = endConnectionTurn(turn, ws, this.#turnHost, {
      code: ROOM_CLOSE_CODES.renew,
      reason: "renew",
    });
    return this.#finishTurn(next, false, {}, tasks);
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
    for (const conn of updated) this.#flushClose(conn);
    if (op.kind === "alarm") {
      const alarm = await this.#storage.getAlarm();
      if (alarm !== null) {
        try {
          await this.#listOp(() => this.#list.releaseRoom(this.#id, "", nowMs));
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

  /** Closes the socket when its turn asks for it, and returns the connection with nothing left to close. */
  #flushClose(original: TurnConnection): TurnConnection {
    const { conn, close } = takeClose(original);
    if (close === null) return conn;
    try {
      if (close.code === null) conn.ws.close();
      else if (close.reason === undefined) conn.ws.close(close.code);
      else conn.ws.close(close.code, close.reason);
    } catch {}
    return conn;
  }

  #flushCloses(turn: Turn): Turn {
    return { ...turn, conns: turn.conns.map((conn) => this.#flushClose(conn)) };
  }

  /** Stores and sends what the turn changed, all of it without an await before the write. */
  #finishTurn(turn: Turn, forceAlarm: boolean, context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    const alarmAt = this.#alarmTime(turn.state, turn.nowMs, turn.conns);
    const committed = this.#commitState(turn.stored, turn.state, alarmAt, forceAlarm, turn.nowMs, context, tasks);
    if (committed.hardStop) return { turn, hardStop: true, report: false, hidden: false };
    const next: Turn = { ...turn, state: committed.stored, stored: committed.stored };
    const sent = this.#sendTurn(next, committed, context, tasks);
    return {
      turn: sent.turn,
      hardStop: sent.hardStop,
      report: committed.report || sent.report,
      hidden: committed.hidden || sent.hidden,
    };
  }

  /** Commits one turn's state, charging the list work the change causes in the same write. */
  #commitState(
    previous: RoomState,
    next: RoomState,
    alarmAtMs: number | null,
    forceAlarm: boolean,
    nowMs: number,
    context: ListTurnContext,
    tasks: Promise<void>[],
  ): CommitOutcome {
    const base = planWrite(previous, next, alarmAtMs, forceAlarm, nowMs);
    if (base.kind === "hardStop" || base.kind === "none") {
      return {
        stored: previous,
        changed: false,
        alarm: null,
        hardStop: base.kind === "hardStop",
        report: false,
        hidden: false,
      };
    }
    const baseCost = base.state.meter.spent - next.meter.spent;
    const charges = planListCharges(
      previous,
      next,
      nowMs,
      baseCost,
      this.#listFlags.reportedRevision,
      this.#listFlags.listPending,
      context.reservedRevision,
    );
    let target = next;
    if (charges.report && target.listedReportedAtMs !== nowMs) target = { ...target, listedReportedAtMs: nowMs };
    if (charges.charge > 0)
      target = { ...target, meter: { ...target.meter, spent: target.meter.spent + charges.charge } };
    const committed = this.#storage.commit(previous, target, alarmAtMs, forceAlarm, nowMs);
    if (committed.alarm !== null) tasks.push(committed.alarm);
    return {
      stored: committed.stored,
      changed: committed.changed,
      alarm: committed.alarm,
      hardStop: committed.hardStop,
      report: committed.hardStop ? false : charges.report,
      hidden: committed.hardStop ? false : charges.hidden,
    };
  }

  #sendTurn(next: Turn, committed: CommitOutcome, context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    this.#flushAttachments(next.conns);
    const failed: WebSocket[] = [];
    for (const { conn, message } of next.sends) {
      const current = connectionOf(next, conn.ws);
      if (!this.#send(conn, message) && current !== null && !current.ended) failed.push(conn.ws);
    }
    if (next.broadcast || committed.changed) this.#broadcast(next, failed);
    const flushed = this.#flushCloses({ ...next, sends: [], broadcast: false });
    return this.#endFailedSends(flushed, failed, context, tasks);
  }

  #endFailedSends(turn: Turn, failed: WebSocket[], context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    if (failed.length === 0) return { turn, hardStop: false, report: false, hidden: false };
    const previousStored = turn.stored;
    let next = turn;
    for (const ws of failed) next = endConnectionTurn(next, ws, this.#turnHost, { code: 1011 });
    next = this.#flushCloses(next);
    this.#flushAttachments(next.conns);
    if (next.state === previousStored) return { turn: next, hardStop: false, report: false, hidden: false };
    const alarmAt = this.#alarmTime(next.state, next.nowMs, next.conns);
    const committed = this.#commitState(previousStored, next.state, alarmAt, false, next.nowMs, context, tasks);
    if (committed.hardStop) return { turn: next, hardStop: true, report: false, hidden: false };
    next = { ...next, state: committed.stored, stored: committed.stored };
    const sent = this.#endFailedSendsSent(next, committed, context, tasks);
    return {
      turn: sent.turn,
      hardStop: sent.hardStop,
      report: committed.report || sent.report,
      hidden: committed.hidden || sent.hidden,
    };
  }

  #endFailedSendsSent(
    next: Turn,
    committed: CommitOutcome,
    context: ListTurnContext,
    tasks: Promise<void>[],
  ): TurnOutcome {
    this.#flushAttachments(next.conns);
    const nextFailed: WebSocket[] = [];
    if (committed.changed) this.#broadcast(next, nextFailed);
    return this.#endFailedSends(next, nextFailed, context, tasks);
  }

  async #endRoom(turn: Turn, stored: RoomState, nowMs: number): Promise<void> {
    const ended = this.#endedTurn(turn);
    await this.#releaseList(stored, nowMs);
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
      } catch {
        // No rows are left to count the failure in: the latest wait of all, so the data still go one day.
        await this.#storage.retryAlarm(nowMs + deleteRetryMs(Infinity));
      }
      throw error;
    }
    await this.#returnUnspent(stored.meter, nowMs);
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

interface TurnOutcome {
  readonly turn: Turn;
  readonly hardStop: boolean;
  readonly report: boolean;
  readonly hidden: boolean;
}

interface CommitOutcome {
  readonly stored: RoomState;
  readonly changed: boolean;
  readonly alarm: Promise<void> | null;
  readonly hardStop: boolean;
  readonly report: boolean;
  readonly hidden: boolean;
}

type AppliedTurn =
  | { kind: "missing"; conns: TurnConnection[]; nowMs: number }
  | { kind: "ended"; turn: Turn; stored: RoomState; nowMs: number }
  | { kind: "hardStop"; turn: Turn; nowMs: number }
  | { kind: "done"; report: boolean; hidden: boolean };

type Operation = RoomOperation;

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
          room: (roomId) => env.ROOMS.getByName(roomId),
          list: env.ROOM_LIST.getByName(ROOM_LIST_NAME),
          allowance: env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME),
          nowMs: () => Date.now(),
          random: (below) => evenBelow(randomUint32, below),
          newId: randomRoomId,
          isHill: (hillId) => challengeHill(hillId) !== null,
          withinLimit: async (limit: RoomLimit, network: string) => {
            const limiter = limit === "make" ? env.ROOM_LIMIT : limit === "join" ? env.JOIN_LIMIT : env.LIST_LIMIT;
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
