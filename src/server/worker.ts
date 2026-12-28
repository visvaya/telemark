import { DurableObject } from "cloudflare:workers";
import { createRoom, nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import { coversRound, isLow, planListCharges, planWrite, withTopUp } from "../multiplayer/room-meter";
import { deleteRetryMs, evenBelow, isRoomId, ROOM, utcDayOf } from "../multiplayer/room-rules";
import { hmacNetwork, ROOM_ALLOWANCE_NAME, type AllowanceStore } from "./allowance-store";
import type { DayStore } from "./day-store";
import { allowanceNetworkOf, HEADERS, hashPlayerKey, refusal } from "./http";
import { ROOM_NETWORK_HEADER, type CreateRoomRequest, type RemoteAllowance } from "./room-api";
import { ROOM_LIST_NAME, type RemoteRoomList } from "./room-list-types";
import {
  handleListMessage,
  syncListNow,
  type ListFlags,
  type ListHost,
  type ListTurnContext,
} from "./room-list-actions";
import { failureDetail } from "./failure-detail";
import type { Env, RoomEnv } from "./worker-env";
import {
  allowanceAlarm,
  allowanceGrant,
  allowanceReturnRows,
  allowanceStoreOf,
  challengeDayOf,
  dayAlarm,
  dayForget,
  dayIssue,
  dayRecord,
  dayRename,
  dayReplay,
  dayTable,
  dayUse,
} from "./worker-objects";
import { createRoomStorage, type RoomStorage } from "./room-storage";
import {
  PING_RESPONSE,
  PING_TEXT,
  ROOM_CLOSE_CODES,
  canAcceptConnection,
  closeSession,
  openSession,
  readArrival,
  readSession,
  type Arrival,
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
  turnConnection,
  withClose,
  type Turn,
  type TurnConnection,
  type TurnHost,
} from "./room-turn";
import { handleFetch } from "./worker-entry";
import {
  alarmTimeOf,
  broadcastTurn,
  flushAttachments,
  flushClose,
  flushCloses,
  sendMessage,
  viewPhaseFor,
  type AppliedTurn,
  type CommitOutcome,
  type Operation,
  type TurnOutcome,
} from "./room-turn-host";

export { RoomList } from "./room-list-object";

/** Writes a server failure to its log, without any content of the message that failed. */
function logFailure(error: unknown, placesOnly = false): void {
  // oxlint-disable-next-line no-console -- the log of the server is its console
  console.error(...failureDetail(error, placesOnly));
}

const hexOf = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const randomUint32 = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

/** A fresh 32-byte key for one allowance day, as hex; the host gives the draw. */
const randomAllowanceKey = (): string => hexOf(crypto.getRandomValues(new Uint8Array(32)));

/** A fresh random room id: 16 bytes as lowercase hex. */
const randomRoomId = (): string => hexOf(crypto.getRandomValues(new Uint8Array(16)));
/** One day of the challenge with its database. A class because the host keeps state only in instances of one. */
export class ChallengeDay extends DurableObject {
  readonly #store: DayStore;
  readonly #startMs: number;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { startMs, store } = challengeDayOf(this.ctx, randomUint32);
    this.#startMs = startMs;
    this.#store = store;
  }

  issue(player: string, attempt: string, revision: number, nowMs: number): ReturnType<typeof dayIssue> {
    return dayIssue(this.ctx, this.#store, this.#startMs, player, attempt, revision, nowMs);
  }

  use(player: string, attempt: string, nowMs: number): ReturnType<typeof dayUse> {
    return dayUse(this.#store, player, attempt, nowMs);
  }

  record(jump: Parameters<typeof dayRecord>[1], nowMs: number): ReturnType<typeof dayRecord> {
    return dayRecord(this.#store, jump, nowMs);
  }

  rename(player: string, name: string): boolean {
    return dayRename(this.#store, player, name);
  }

  table(player: string | null): ReturnType<typeof dayTable> {
    return dayTable(this.#store, player);
  }

  replay(id: number, nowMs: number): ReturnType<typeof dayReplay> {
    return dayReplay(this.#store, id, nowMs);
  }

  forget(player: string, nowMs: number): void {
    dayForget(this.#store, player, nowMs);
  }

  /** Rings after the last jump of the day, and again when the day's time to be kept is over. */
  alarm(): Promise<void> {
    return dayAlarm(this.ctx, this.#store, this.#startMs, Date.now(), logFailure);
  }
}

/** One allowance object for all rooms: grants rows per network and UTC day, and keeps each network as an HMAC. */
export class RoomAllowance extends DurableObject {
  readonly #store: AllowanceStore;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    this.#store = allowanceStoreOf(this.ctx, randomAllowanceKey);
  }

  grant(network: string, rows: number, nowMs: number): Promise<boolean> {
    return allowanceGrant(this.ctx, this.#store, network, rows, nowMs);
  }

  /** Gives unspent rows of a day's grant back to the day's total, not to any network's own count. */
  returnRows(rows: number, day: number, nowMs: number): Promise<void> {
    return allowanceReturnRows(this.#store, rows, day, nowMs);
  }

  /** Deletes the day's key and every network's rows; a failed deletion sets a later retry alarm and throws. */
  alarm(): Promise<void> {
    return allowanceAlarm(this.ctx, this.#store, Date.now());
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
  #ending: Promise<void> | null = null;
  #disownPending = false;
  readonly #listFlags: ListFlags = { listPending: false, removePending: false };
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
      chargeList: (cost, nowMs) => this.#chargeList(cost, nowMs),
      reportFailed: () => this.#noteReportFailed(),
      queueSync: () => this.#queueListSync(),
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
      owner: request.owner ?? null,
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
    if (this.#ending !== null) return refusal("notFound");
    const initial = this.#storage.read();
    if (initial === null || initial.ended) return refusal("notFound");
    if (pathName !== null && isRoomId(pathName) && initial.access !== "open") return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    if (!canAcceptConnection(this.#socketStates(), initial.places)) return refusal("tooMany");
    const network = request.headers.get(ROOM_NETWORK_HEADER);
    if (network === null || network === "") return refusal("failed");
    const networkHash = await hmacNetwork(initial.networkKey, network);
    const fresh = () => {
      if (this.#ending !== null) return { refusal: refusal("notFound") } as const;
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
    const grantAtMs = nowMs;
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
    const nextState = withTopUp(state, rows, grantAtMs);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const acceptedAtMs = Date.now();
    const byListId = pathName !== null && isRoomId(pathName);
    const session = openSession(acceptedAtMs, networkHash, byListId);
    const alarmAt = alarmTimeOf(nextState, acceptedAtMs, this.#connections(), session, isSocketOpen);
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
    if (this.#ending !== null) {
      await this.#ending;
      return true;
    }
    const state = this.#storage.read();
    if (state === null || state.ended) return true;
    const ownerIsPlayer = state.players.some((player) => player.id === owner);
    if (ownerIsPlayer && state.players.some((player) => player.id !== owner && player.connected)) return false;
    if (!ownerIsPlayer && state.players.length > 0) return true;
    const ended: RoomState = { ...state, ended: true };
    await this.#endRoom(createTurn(nowMs, this.#connections(), ended), state, nowMs);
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
      sendMessage(conn, {
        type: "room",
        view: viewFor(turn.state, player, nowMs, (id) => viewPhaseFor(turn, id)),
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

  /** Tells the list a room is gone, retiring its code for a day; a failure is thrown for the room to retry. */
  async #releaseList(state: RoomState, nowMs: number): Promise<void> {
    await this.#listOp(() => this.#list.releaseRoom(state.id, nowMs));
    this.#listFlags.listPending = false;
    this.#listFlags.removePending = false;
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

  #queueListSync(): void {
    this.ctx.waitUntil(this.#listOp(() => syncListNow(this.#listHost)));
  }

  /** Commits list work to the room's meter before the list is asked. */
  #chargeList(cost: number, nowMs: number): boolean {
    if (cost <= 0) return true;
    const previous = this.#storage.read();
    if (previous === null || previous.ended) return false;
    const target: RoomState = {
      ...previous,
      meter: { ...previous.meter, spent: previous.meter.spent + cost },
    };
    const committed = this.#storage.commit(previous, target, previous.alarmAtMs, false, nowMs);
    if (committed.alarm !== null) this.ctx.waitUntil(committed.alarm);
    return !committed.hardStop;
  }

  /** Keeps in the room's row that its latest report was not written, so a later turn or wake sends it again. */
  #noteReportFailed(): void {
    try {
      const state = this.#storage.read();
      if (state === null || state.ended) return;
      const target: RoomState = { ...state, listedReportedRevision: 0 };
      const committed = this.#storage.commit(state, target, state.alarmAtMs, false, Date.now());
      if (committed.alarm !== null) this.ctx.waitUntil(committed.alarm);
    } catch (error) {
      logFailure(error, true);
    }
  }

  /** Tells the list that the maker has left, so the claim no longer belongs to a key. */
  #queueDisown(nowMs: number, tasks: Promise<void>[]): void {
    tasks.push(
      this.#listOp(async () => {
        try {
          await this.#list.disownRoom(this.#id, nowMs);
          this.#disownPending = false;
        } catch (error) {
          this.#disownPending = true;
          logFailure(error, true);
        }
      }),
    );
  }

  async #retryPendingDisown(): Promise<void> {
    try {
      await this.#listOp(() => this.#list.disownRoom(this.#id, Date.now()));
      this.#disownPending = false;
    } catch (error) {
      logFailure(error, true);
    }
  }

  /** Tries again to remove a reserved row whose undo failed, before the next change or alarm. */
  async #retryPendingRemove(): Promise<void> {
    const state = this.#storage.read();
    if (state === null || state.ended || state.access !== "hidden") {
      this.#listFlags.removePending = false;
      return;
    }
    try {
      await this.#listOp(() => this.#list.removeListing(this.#id, Date.now()));
      this.#listFlags.removePending = false;
    } catch (error) {
      logFailure(error, true);
    }
  }

  /** Handles one event. Its alarms and list work are awaited only at the end. */
  async #handle(op: Operation): Promise<void> {
    const tasks: Promise<void>[] = [];
    try {
      if (this.#disownPending) await this.#retryPendingDisown();
      if (this.#listFlags.removePending) await this.#retryPendingRemove();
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
    if (applied.report) this.#queueListSync();
  }

  #applyTurn(op: Operation, context: ListTurnContext, tasks: Promise<void>[]): AppliedTurn {
    const nowMs = Date.now();
    const conns = this.#connections("ws" in op ? op.ws : undefined);
    if (this.#ending !== null) return { kind: "missing", conns, nowMs };
    const before = this.#storage.read();
    if (before === null) return { kind: "missing", conns, nowMs };
    const reconciled = reconcileTurn(createTurn(nowMs, conns, before), this.#turnHost);
    let turn = reconciled;
    let handledWs: WebSocket | null = null;
    const today = utcDayOf(nowMs);
    const oldOutsideRound = before.meter.day < today && before.phase !== "round";
    if (op.kind === "message") {
      const step = this.#applyMessage(op, turn, reconciled, oldOutsideRound, nowMs, context);
      if (step.done !== null) return step.done;
      turn = step.turn;
      handledWs = step.handledWs;
    } else if (op.kind === "close") {
      turn = onCloseTurn(turn, op.ws, op.code, op.reason, this.#turnHost);
    } else if (op.kind === "error") {
      turn = endConnectionTurn(turn, op.ws, this.#turnHost, { code: 1011 });
    } else {
      const step = this.#applyAlarm(turn, reconciled, oldOutsideRound, nowMs, tasks);
      if (step.done !== null) return step.done;
      turn = step.turn;
    }
    if (turn.state.ended) return { kind: "ended", turn, stored: turn.stored, nowMs };
    const first = this.#finishTurn(turn, op.kind === "alarm", context, tasks);
    if (first.hardStop) return { kind: "hardStop", turn: first.turn, nowMs };
    turn = first.turn;
    let report = first.report;
    if (handledWs !== null && turn.state.phase !== "round" && isLow(turn.state, today)) {
      const renewed = this.#renewLow(turn, handledWs, before, today, tasks);
      if (renewed.hardStop) return { kind: "hardStop", turn: renewed.turn, nowMs };
      turn = renewed.turn;
      report = report || renewed.report;
    }
    if (turn.state.ended) return { kind: "ended", turn, stored: turn.stored, nowMs };
    if (before.owner !== null && turn.state.owner === null) this.#queueDisown(nowMs, tasks);
    return { kind: "done", report };
  }

  #applyMessage(
    op: Extract<Operation, { kind: "message" }>,
    turn: Turn,
    reconciled: Turn,
    oldOutsideRound: boolean,
    nowMs: number,
    context: ListTurnContext,
  ): { turn: Turn; handledWs: WebSocket; done: null } | { turn: Turn; handledWs: null; done: AppliedTurn } {
    const conn = connectionOf(turn, op.ws);
    if (conn === null || !conn.open || conn.ended) {
      return { turn, handledWs: null, done: { kind: "done", report: false } };
    }
    const leaves = op.arrival.kind === "message" && op.arrival.message.type === "leave";
    if (oldOutsideRound && op.arrival.kind !== "hello" && !leaves) {
      this.#renewRaw(turn, op.ws, nowMs);
      return { turn, handledWs: null, done: { kind: "done", report: false } };
    }
    const result = onMessageTurn(turn, op.ws, op.arrival, this.#turnHost, context.options ?? {});
    if (result.roundStarted && (oldOutsideRound || !coversRound(result.turn.state))) {
      this.#renewRaw(reconciled, op.ws, nowMs);
      return { turn: result.turn, handledWs: null, done: { kind: "done", report: false } };
    }
    return { turn: result.turn, handledWs: op.ws, done: null };
  }

  #applyAlarm(
    turn: Turn,
    reconciled: Turn,
    oldOutsideRound: boolean,
    nowMs: number,
    tasks: Promise<void>[],
  ): { turn: Turn; done: null } | { turn: Turn; done: AppliedTurn } {
    const wasBetween = turn.state.phase === "between";
    const roundBefore = turn.state.round;
    const next = onAlarmTurn(turn, this.#turnHost);
    if (
      wasBetween &&
      next.state.phase === "round" &&
      next.state.round > roundBefore &&
      (oldOutsideRound || !coversRound(next.state))
    ) {
      return { turn: next, done: this.#holdAutoRound(reconciled, nowMs, tasks) };
    }
    return { turn: next, done: null };
  }

  /** Closes a connection that just spent the last rows outside a round with `renew`, or renews its day. */
  #renewLow(turn: Turn, ws: WebSocket, before: RoomState, today: number, tasks: Promise<void>[]): TurnOutcome {
    const conn = connectionOf(turn, ws);
    if (conn === null || !conn.open || conn.ended || conn.session === null)
      return { turn, hardStop: false, report: false };
    if (before.meter.day < today) {
      this.#closeRaw(ws);
      return { turn, hardStop: false, report: false };
    }
    const next = endConnectionTurn(turn, ws, this.#turnHost, {
      code: ROOM_CLOSE_CODES.renew,
      reason: "renew",
    });
    return this.#finishTurn(next, false, {}, tasks);
  }

  /** An alarm's next round that the checks refuse: no round starts, the leader renews and leads again later. */
  #holdAutoRound(reconciled: Turn, nowMs: number, tasks: Promise<void>[]): AppliedTurn {
    const held: Turn = {
      ...reconciled,
      state: { ...reconciled.state, nextRoundAtMs: null },
    };
    const first = this.#finishTurn(held, true, {}, tasks);
    if (first.hardStop) return { kind: "hardStop", turn: first.turn, nowMs };
    const leaderId = first.turn.state.hostId;
    if (leaderId !== null) {
      const leader = first.turn.conns.find((conn) => conn.open && !conn.ended && conn.session?.player === leaderId);
      if (leader !== undefined) this.#renewRaw(first.turn, leader.ws, nowMs);
    }
    return { kind: "done", report: first.report };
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
    flushAttachments(updated);
    for (const conn of updated) flushClose(conn);
    if (this.#ending !== null) {
      if (op.kind === "alarm") await this.#ending;
      return;
    }
    if (op.kind === "alarm") {
      const alarm = await this.#storage.getAlarm();
      if (alarm !== null) {
        try {
          await this.#listOp(() => this.#list.releaseRoom(this.#id, nowMs));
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

  /** Stores and sends what the turn changed, all of it without an await before the write. */
  #finishTurn(turn: Turn, forceAlarm: boolean, context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    const alarmAt = alarmTimeOf(turn.state, turn.nowMs, turn.conns, null, isSocketOpen);
    const committed = this.#commitState(turn.stored, turn.state, alarmAt, forceAlarm, turn.nowMs, context, tasks);
    if (committed.hardStop) return { turn, hardStop: true, report: false };
    const next: Turn = { ...turn, state: committed.stored, stored: committed.stored };
    const sent = this.#sendTurn(next, committed, context, tasks);
    return {
      turn: sent.turn,
      hardStop: sent.hardStop,
      report: committed.report || sent.report,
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
      };
    }
    const baseCost = base.state.meter.spent - next.meter.spent;
    const charges = planListCharges(
      previous,
      next,
      nowMs,
      baseCost,
      this.#listFlags.listPending,
      context.reservedRevision,
      context.listPaid === true,
    );
    let target = next;
    if (charges.report) {
      target = { ...target, listedReportedAtMs: nowMs, listedReportedRevision: target.listedRevision };
    } else if (
      context.reservedRevision !== undefined &&
      previous.access === "hidden" &&
      target.access !== "hidden" &&
      context.reservedRevision === target.listedRevision
    ) {
      target = { ...target, listedReportedRevision: target.listedRevision };
    }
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
    };
  }

  #sendTurn(next: Turn, committed: CommitOutcome, context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    flushAttachments(next.conns);
    const failed: WebSocket[] = [];
    for (const { conn, message } of next.sends) {
      const current = connectionOf(next, conn.ws);
      if (!sendMessage(conn, message) && current !== null && !current.ended) failed.push(conn.ws);
    }
    if (next.broadcast || committed.changed) broadcastTurn(next, failed);
    const flushed = flushCloses({ ...next, sends: [], broadcast: false });
    return this.#endFailedSends(flushed, failed, context, tasks);
  }

  #endFailedSends(turn: Turn, failed: WebSocket[], context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    if (failed.length === 0) return { turn, hardStop: false, report: false };
    const previousStored = turn.stored;
    let next = turn;
    for (const ws of failed) next = endConnectionTurn(next, ws, this.#turnHost, { code: 1011 });
    next = flushCloses(next);
    flushAttachments(next.conns);
    if (next.state === previousStored) return { turn: next, hardStop: false, report: false };
    const alarmAt = alarmTimeOf(next.state, next.nowMs, next.conns, null, isSocketOpen);
    const committed = this.#commitState(previousStored, next.state, alarmAt, false, next.nowMs, context, tasks);
    if (committed.hardStop) return { turn: next, hardStop: true, report: false };
    next = { ...next, state: committed.stored, stored: committed.stored };
    const sent = this.#endFailedSendsSent(next, committed, context, tasks);
    return {
      turn: sent.turn,
      hardStop: sent.hardStop,
      report: committed.report || sent.report,
    };
  }

  #endFailedSendsSent(
    next: Turn,
    committed: CommitOutcome,
    context: ListTurnContext,
    tasks: Promise<void>[],
  ): TurnOutcome {
    flushAttachments(next.conns);
    const nextFailed: WebSocket[] = [];
    if (committed.changed) broadcastTurn(next, nextFailed);
    return this.#endFailedSends(next, nextFailed, context, tasks);
  }

  #endRoom(turn: Turn, stored: RoomState, nowMs: number): Promise<void> {
    if (this.#ending !== null) return this.#ending;
    const run = Promise.resolve().then(() => this.#finishEnd(turn, stored, nowMs));
    const tracked = run.catch((error: unknown) => {
      if (this.#ending === tracked) this.#ending = null;
      throw error;
    });
    this.#ending = tracked;
    return tracked;
  }

  async #recordEndFailure(previous: RoomState, nowMs: number): Promise<void> {
    try {
      await this.#storage.recordDeleteFailure(previous, nowMs);
    } catch {
      // No rows are left to count the failure in: the latest wait of all, so the data still go one day.
      await this.#storage.retryAlarm(nowMs + deleteRetryMs(Infinity));
    }
  }

  async #finishEnd(turn: Turn, stored: RoomState, nowMs: number): Promise<void> {
    const ended = this.#endedTurn(turn);
    const current = this.#storage.read() ?? stored;
    try {
      await this.#releaseList(current, nowMs);
    } catch (error) {
      await this.#recordEndFailure(this.#storage.read() ?? current, nowMs);
      throw error;
    }
    const failed: WebSocket[] = [];
    broadcastTurn(ended, failed);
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
    next = flushCloses(next);
    flushAttachments(next.conns);
    const final = this.#storage.read() ?? current;
    try {
      await this.#storage.removeAll();
      this.#missingFailures = 0;
    } catch (error) {
      await this.#recordEndFailure(this.#storage.read() ?? final, nowMs);
      throw error;
    }
    await this.#returnUnspent(final.meter, nowMs);
  }
}

// The host calls the default export.
// oxlint-disable-next-line import/no-default-export
export default {
  fetch: (request: Request, env: Env) =>
    handleFetch(request, env, {
      nowMs: () => Date.now(),
      random: (below) => evenBelow(randomUint32, below),
      newId: randomRoomId,
      logFailure,
    }),
};
