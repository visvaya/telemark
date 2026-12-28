import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { challengeHill } from "../challenge/jump-check";
import type { Replay } from "../challenge/protocol";
import { listedRowOf } from "../multiplayer/room-list";
import { createRoom, listedFieldsOf, nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import { coversRound, isLow, withTopUp } from "../multiplayer/room-meter";
import type { ServerMessage } from "../multiplayer/room-protocol";
import { deleteRetryMs, isRoomId, ROOM, readRoomCode, roomCode, utcDayOf } from "../multiplayer/room-rules";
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
  previewDecide,
  reconcileTurn,
  takeClose,
  turnConnection,
  withClose,
  type Turn,
  type TurnConnection,
  type TurnHost,
  type TurnOptions,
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
  #missingFailures = 0;
  #reportedRevision: number | null = null;
  #listSynced = false;
  #listPending = false;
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
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PING_RESPONSE));
  }

  /** Makes the room here with its making grant, unless one lives here already. */
  async create(request: CreateRoomRequest | string, nowMsArg?: number): Promise<boolean> {
    const req: CreateRoomRequest =
      typeof request === "string"
        ? {
            id: this.#id,
            code: readRoomCode(this.#id) ?? "ACDEFG",
            hillId: request,
            access: "hidden",
            name: null,
            places: ROOM.DEFAULT_PLACES,
            nowMs: nowMsArg ?? Date.now(),
          }
        : request;
    const networkKey = hexOf(crypto.getRandomValues(new Uint8Array(32)));
    const room = createRoom(req.code, req.hillId, req.nowMs, {
      id: req.id,
      access: req.access,
      name: req.name,
      places: req.places,
      networkKey,
    });
    const day = utcDayOf(req.nowMs);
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
    const last = new URL(request.url).pathname.split("/").at(-1) ?? "";
    let pathName: string | null = null;
    try {
      pathName = decodeURIComponent(last);
    } catch {}
    if (pathName !== null && isRoomId(pathName) && state.access !== "open") return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    if (!canAcceptConnection(this.#socketStates(), state.places)) return refusal("tooMany");
    const network = request.headers.get(ROOM_NETWORK_HEADER);
    if (network === null || network === "") return refusal("failed");
    const nowMs = Date.now();
    const today = utcDayOf(nowMs);
    const networkHash = await hmacNetwork(state.networkKey, network);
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
      state = this.#storage.read();
      if (state === null || state.ended) return refusal("notFound");
      if (!canAcceptConnection(this.#socketStates(), state.places)) return refusal("tooMany");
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

  /** Ends the room when nobody is in it yet; false leaves it alone because players are there. */
  async endIfEmpty(nowMs: number): Promise<boolean> {
    const state = this.#storage.read();
    if (state === null || state.ended) return true;
    if (state.players.length > 0) return false;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(ROOM_CLOSE_CODES.ended, "ended");
      } catch {}
    }
    await this.#releaseList(state, nowMs);
    await this.#storage.removeAll();
    return true;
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

  /** Tells the list a room is gone, retiring its code for a day; a failure is logged and left to the row's time. */
  async #releaseList(state: RoomState, nowMs: number): Promise<void> {
    try {
      await this.#list.releaseRoom(state.id, state.code, nowMs);
      this.#reportedRevision = null;
      this.#listPending = false;
      this.#listSynced = true;
    } catch (error) {
      this.#listPending = true;
      logFailure(error, true);
    }
  }

  /** Whether this state needs a list or removal report now. */
  #needsListSync(before: RoomState | null, after: RoomState, nowMs: number): boolean {
    if (after.ended) return false;
    if (after.access === "hidden") {
      return !this.#listSynced || this.#listPending || before?.access !== "hidden";
    }
    if (!this.#listSynced || this.#reportedRevision === null || this.#listPending) return true;
    if (this.#reportedRevision !== after.listedRevision) return true;
    return (
      before !== null && before.access !== "hidden" && before.listRenewAtMs !== null && nowMs >= before.listRenewAtMs
    );
  }

  /** Reports the listed state when it changed, is due for renewal, or an earlier report failed. */
  async #syncList(before: RoomState | null, after: RoomState, nowMs: number): Promise<void> {
    if (after.ended) return;
    try {
      if (after.access === "hidden") {
        try {
          await this.#list.removeListing(after.id, nowMs);
          this.#reportedRevision = null;
          this.#listPending = false;
          this.#listSynced = true;
        } catch (error) {
          this.#listPending = true;
          logFailure(error, true);
        }
        return;
      }
      const renewal =
        before !== null && before.access !== "hidden" && before.listRenewAtMs !== null && nowMs >= before.listRenewAtMs;
      const fields = listedFieldsOf(after);
      if (fields.access === "hidden") return;
      const row = listedRowOf({ ...fields, access: fields.access }, nowMs);
      if (row === null) return;
      const outcome = await this.#list.report({ row, renew: renewal }, nowMs);
      if (outcome === "listFull") {
        this.#listPending = true;
      } else {
        this.#reportedRevision = after.listedRevision;
        this.#listPending = false;
      }
      this.#listSynced = true;
    } catch (error) {
      this.#listPending = true;
      logFailure(error, true);
    }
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

  /** Claims a fresh code or reserves a list row before the turn applies a message that needs the list. */
  async #prepareTurn(
    turn: Turn,
    op: Extract<Operation, { kind: "message" }>,
  ): Promise<{ options: TurnOptions; reserved: boolean }> {
    const none = { options: {} as TurnOptions, reserved: false };
    if (op.arrival.kind !== "message") return none;
    const message = op.arrival.message;
    if (message.type !== "newCode" && message.type !== "access") return none;
    const conn = connectionOf(turn, op.ws);
    const player = conn?.session?.player ?? null;
    if (player === null || conn === null || !conn.open || conn.ended) return none;
    if (message.type === "newCode") {
      const preview = previewDecide(turn.state, { type: "newCode", player, code: "333333" }, turn.nowMs);
      if (preview.refused !== null) return none;
      const candidates = Array.from({ length: 5 }, () => roomCode((below) => randomUint32() % below));
      const code = await this.#list.replaceCode(turn.state.id, turn.state.code, candidates, turn.nowMs);
      return { options: { newCode: code }, reserved: false };
    }
    if (message.access === "hidden" || turn.state.access !== "hidden") return none;
    const preview = previewDecide(turn.state, { type: "access", player, access: message.access }, turn.nowMs);
    if (preview.refused !== null) return none;
    const fields = listedFieldsOf(preview.state);
    if (fields.access === "hidden") return none;
    const row = listedRowOf({ ...fields, access: fields.access }, turn.nowMs);
    if (row === null) return none;
    const reserved = await this.#list.reserveListing(row, turn.nowMs);
    return reserved ? { options: {}, reserved: true } : { options: { listFull: true }, reserved: false };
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
      const leaves = op.arrival.kind === "message" && op.arrival.message.type === "leave";
      if (oldOutsideRound && op.arrival.kind !== "hello" && !leaves) {
        this.#renewRaw(turn, op.ws, nowMs);
        return;
      }
      handledWs = op.ws;
      let prepared: { options: TurnOptions; reserved: boolean } = { options: {}, reserved: false };
      if (op.arrival.kind === "message") {
        const message = op.arrival.message;
        const needsPrepare =
          message.type === "newCode" ||
          (message.type === "access" && message.access !== "hidden" && turn.state.access === "hidden");
        if (needsPrepare) prepared = await this.#prepareTurn(turn, op);
      }
      const result = onMessageTurn(turn, op.ws, op.arrival, this.#turnHost, prepared.options);
      turn = result.turn;
      if (prepared.reserved && turn.state.access === "hidden") {
        await this.#list.removeListing(turn.state.id, nowMs).catch((error: unknown) => logFailure(error, true));
      }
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
    const firstCall = this.#finishTurn(turn, op.kind === "alarm", alarms);
    const first = firstCall instanceof Promise ? await firstCall : firstCall;
    if (first.hardStop) {
      await this.#endRoom(this.#endedTurn(first.turn), first.turn.stored, nowMs);
      return;
    }
    turn = first.turn;
    if (handledWs !== null && turn.state.phase !== "round" && isLow(turn.state, today)) {
      await this.#renewLow(turn, handledWs, before, today, nowMs, alarms);
    }
  }

  /** Closes a connection that just spent the last rows outside a round with `renew`, or renews its day. */
  async #renewLow(
    turn: Turn,
    ws: WebSocket,
    before: RoomState,
    today: number,
    nowMs: number,
    alarms: Promise<void>[],
  ): Promise<void> {
    const conn = connectionOf(turn, ws);
    if (conn === null || !conn.open || conn.ended || conn.session === null) return;
    if (before.meter.day < today) {
      this.#closeRaw(ws);
      return;
    }
    const next = endConnectionTurn(turn, ws, this.#turnHost, {
      code: ROOM_CLOSE_CODES.renew,
      reason: "renew",
    });
    const call = this.#finishTurn(next, false, alarms);
    const second = call instanceof Promise ? await call : call;
    if (second.hardStop) await this.#endRoom(this.#endedTurn(second.turn), second.turn.stored, nowMs);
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
          await this.#list.releaseRoom(this.#id, "", nowMs);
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
  #finishTurn(
    turn: Turn,
    forceAlarm: boolean,
    alarms: Promise<void>[],
  ): { turn: Turn; hardStop: boolean } | Promise<{ turn: Turn; hardStop: boolean }> {
    const alarmAt = this.#alarmTime(turn.state, turn.nowMs, turn.conns);
    const previous = turn.stored;
    const committed = this.#storage.commit(previous, turn.state, alarmAt, forceAlarm, turn.nowMs);
    if (committed.hardStop) return { turn, hardStop: true };
    const next: Turn = { ...turn, state: committed.stored, stored: committed.stored };
    if (!this.#needsListSync(previous, committed.stored, turn.nowMs)) {
      return this.#sendTurn(next, committed, alarms);
    }
    return this.#finishTurnSynced(next, committed, alarms, previous, turn.nowMs);
  }

  async #finishTurnSynced(
    next: Turn,
    committed: ReturnType<RoomStorage["commit"]>,
    alarms: Promise<void>[],
    previous: RoomState,
    nowMs: number,
  ): Promise<{ turn: Turn; hardStop: boolean }> {
    await this.#syncList(previous, next.state, nowMs);
    return this.#sendTurn(next, committed, alarms);
  }

  #sendTurn(
    next: Turn,
    committed: ReturnType<RoomStorage["commit"]>,
    alarms: Promise<void>[],
  ): { turn: Turn; hardStop: boolean } | Promise<{ turn: Turn; hardStop: boolean }> {
    this.#flushAttachments(next.conns);
    const failed: WebSocket[] = [];
    for (const { conn, message } of next.sends) {
      const current = connectionOf(next, conn.ws);
      if (!this.#send(conn, message) && current !== null && !current.ended) failed.push(conn.ws);
    }
    if (next.broadcast || committed.changed) this.#broadcast(next, failed);
    const flushed = this.#flushCloses({ ...next, sends: [], broadcast: false });
    if (committed.alarm !== null) alarms.push(committed.alarm);
    return this.#endFailedSends(flushed, failed, alarms);
  }

  #endFailedSends(
    turn: Turn,
    failed: WebSocket[],
    alarms: Promise<void>[],
  ): { turn: Turn; hardStop: boolean } | Promise<{ turn: Turn; hardStop: boolean }> {
    if (failed.length === 0) return { turn, hardStop: false };
    const previousStored = turn.stored;
    let next = turn;
    for (const ws of failed) next = endConnectionTurn(next, ws, this.#turnHost, { code: 1011 });
    next = this.#flushCloses(next);
    this.#flushAttachments(next.conns);
    if (next.state === previousStored) return { turn: next, hardStop: false };
    const alarmAt = this.#alarmTime(next.state, next.nowMs, next.conns);
    const committed = this.#storage.commit(previousStored, next.state, alarmAt, false, next.nowMs);
    if (committed.hardStop) return { turn: next, hardStop: true };
    next = { ...next, state: committed.stored, stored: committed.stored };
    if (!this.#needsListSync(previousStored, committed.stored, next.nowMs)) {
      return this.#endFailedSendsSent(next, committed, alarms);
    }
    return this.#endFailedSendsSynced(next, committed, alarms, previousStored, next.nowMs);
  }

  async #endFailedSendsSynced(
    next: Turn,
    committed: ReturnType<RoomStorage["commit"]>,
    alarms: Promise<void>[],
    previous: RoomState,
    nowMs: number,
  ): Promise<{ turn: Turn; hardStop: boolean }> {
    await this.#syncList(previous, next.state, nowMs);
    return this.#endFailedSendsSent(next, committed, alarms);
  }

  #endFailedSendsSent(
    next: Turn,
    committed: ReturnType<RoomStorage["commit"]>,
    alarms: Promise<void>[],
  ): { turn: Turn; hardStop: boolean } | Promise<{ turn: Turn; hardStop: boolean }> {
    this.#flushAttachments(next.conns);
    const nextFailed: WebSocket[] = [];
    if (committed.changed) this.#broadcast(next, nextFailed);
    if (committed.alarm !== null) alarms.push(committed.alarm);
    return this.#endFailedSends(next, nextFailed, alarms);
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
          room: (roomId) => env.ROOMS.getByName(roomId),
          list: env.ROOM_LIST.getByName(ROOM_LIST_NAME),
          allowance: env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME),
          nowMs: () => Date.now(),
          random: (below) => randomUint32() % below,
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
