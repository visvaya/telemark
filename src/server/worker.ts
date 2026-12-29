import { DurableObject } from "cloudflare:workers";
import { createRoom, nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import { coversRound, isLow, planListCharges, planWrite, withTopUp } from "../multiplayer/room-meter";
import type { SettleAnswer } from "../multiplayer/room-list";
import { deleteRetryMs, evenBelow, isRoomId, readRoomCode, ROOM, utcDayOf } from "../multiplayer/room-rules";
import { hmacNetwork, ROOM_ALLOWANCE_NAME, type AllowanceStore } from "./allowance-store";
import type { DayStore } from "./day-store";
import { allowanceNetworkOf, HEADERS, hashPlayerKey, refusal } from "./http";
import { ROOM_NETWORK_HEADER, type CreateRoomOutcome, type CreateRoomRequest, type RemoteAllowance } from "./room-api";
import { ROOM_LIST_NAME, type RemoteRoomList } from "./room-list-types";
import {
  createRoomLink,
  handleListMessage,
  wantOf,
  type ListHost,
  type ListTurnContext,
  type RoomLink,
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
import { createChatMemory } from "./room-chat";
import {
  PING_RESPONSE,
  PING_TEXT,
  ROOM_CLOSE_CODES,
  cameByOldCode,
  canAcceptConnection,
  openSession,
  readArrival,
  readSession,
  type Arrival,
  type ConnectionState,
  type SocketState,
} from "./room-session";
import {
  chatActivityOf,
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
  closeForRenewal,
  closeOverdue,
  broadcastNotices,
  broadcastTurn,
  flushAttachments,
  flushClose,
  flushCloses,
  returnUnspentRows,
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
  /** The other objects, taken anew for each call: a stub whose object was reset keeps failing. */
  readonly #allowance: () => RemoteAllowance;
  readonly #list: () => RemoteRoomList;
  readonly #queues = new WeakMap<WebSocket, Promise<void>>();
  readonly #link: RoomLink;
  #missingFailures = 0;
  #ending: Promise<void> | null = null;
  readonly #chat = createChatMemory();
  readonly #listHost: ListHost;
  readonly #turnHost: TurnHost = {
    newSeed: randomUint32,
    lastPingMs: (ws) => this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? null,
    chat: this.#chat,
  };

  constructor(ctx: ConstructorParameters<typeof DurableObject>[0], env: RoomEnv) {
    super(ctx, env);
    const { id, storage } = ctx;
    const name = id.name ?? "";
    if (name === "") throw new Error("a room needs its random id");
    this.#id = name;
    this.#allowance = () => env.ROOM_ALLOWANCE.getByName(ROOM_ALLOWANCE_NAME);
    this.#list = () => env.ROOM_LIST.getByName(ROOM_LIST_NAME);
    this.#storage = createRoomStorage(storage);
    this.#link = createRoomLink(
      this.#id,
      this.#list,
      () => this.#storage.read(),
      (error) => logFailure(error, true),
      () => Date.now(),
    );
    this.#listHost = {
      id: this.#id,
      logFailure: (error) => logFailure(error, true),
      readState: () => this.#storage.read(),
      connections: (extra) => this.#connections(extra),
      missing: (conns, op, nowMs) => this.#handleMissing(conns, op, nowMs),
      turnNow: (op, context, tasks) => this.#turnNow(op, context, tasks),
      chargeList: (cost, nowMs) => this.#chargeList(cost, nowMs),
      settleProposal: (want, nowMs) => this.#link.settleProposal(want, nowMs),
      settleStored: (paid) => this.#link.settleStored(paid),
      random: (below) => evenBelow(randomUint32, below),
      now: () => Date.now(),
      activityAtMs: () => chatActivityOf(this.#connections()),
    };
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PING_RESPONSE));
  }

  /** Makes the room here with its making grant, unless one lives here already. */
  async create(request: CreateRoomRequest): Promise<CreateRoomOutcome> {
    const first = request.codes[0];
    if (first === undefined) return { ok: false, reason: "failed" };
    const networkKey = hexOf(crypto.getRandomValues(new Uint8Array(32)));
    const room = createRoom(first, request.hillId, request.nowMs, {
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
    const created = await this.#storage.create(initial, ROOM.MAKE_ROOM_ROWS, day, alarmAt, ROOM.LIST_CLAIM_ROWS);
    if (!created) return { ok: false, reason: "failed" };
    const want = wantOf(initial, request.id, request.codes);
    let answer: SettleAnswer | null = null;
    try {
      answer = await this.#list().settle(want, request.nowMs);
    } catch (error) {
      logFailure(error, true);
    }
    if (answer === null) return this.#failCreate(initial, request.nowMs, "failed");
    if (!answer.ok) return this.#failCreate(initial, request.nowMs, answer.reason);
    const chosen = answer.code;
    if (chosen === null) return this.#failCreate(initial, request.nowMs, "failed");
    let state = this.#storage.read() ?? initial;
    if (chosen !== state.code) {
      const committed = this.#storage.commit(state, { ...state, code: chosen }, alarmAt, false, request.nowMs);
      if (committed.hardStop) return this.#failCreate(state, request.nowMs, "failed");
      state = committed.stored;
    }
    this.#link.noteSettled(wantOf(state, request.id));
    return { ok: true, code: chosen };
  }

  async #failCreate(initial: RoomState, nowMs: number, reason: Exclude<CreateRoomOutcome, { ok: true }>["reason"]) {
    try {
      await this.#endRoom(createTurn(nowMs, [], { ...initial, ended: true }), initial, nowMs);
    } catch (error) {
      logFailure(error, true);
    }
    return { ok: false as const, reason };
  }

  /** Takes a WebSocket upgrade of a living room, topping the room up before accepting the socket if it is low. */
  async fetch(request: Request): Promise<Response> {
    let pathName: string | null = null;
    try {
      pathName = decodeURIComponent(new URL(request.url).pathname.split("/").at(-1) ?? "");
    } catch {}
    if (this.#ending !== null) return refusal("notFound");
    const initial = this.#storage.read();
    if (initial === null) {
      try {
        await this.#link.settleGone(Date.now());
      } catch (error) {
        logFailure(error, true);
      }
      return refusal("notFound");
    }
    if (initial.ended) return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    // The code or the list id the connection comes by; a code may be typed in small letters.
    const cameBy = pathName !== null && isRoomId(pathName) ? pathName : readRoomCode(pathName);
    closeOverdue(this.#connections(), Date.now());
    if (!canAcceptConnection(this.#socketStates(), initial, cameBy)) return refusal("tooMany");
    const network = request.headers.get(ROOM_NETWORK_HEADER);
    if (network === null || network === "") return refusal("failed");
    const networkHash = await hmacNetwork(initial.networkKey, network);
    const fresh = () => {
      const state = this.#storage.read();
      if (state === null || state.ended) return { refusal: refusal("notFound") } as const;
      if (pathName !== null && isRoomId(pathName) && state.access !== "open")
        return { refusal: refusal("notFound") } as const;
      if (!canAcceptConnection(this.#socketStates(), state, cameBy)) return { refusal: refusal("tooMany") } as const;
      return { state } as const;
    };
    const first = fresh();
    if ("refusal" in first) return first.refusal;
    let state = first.state;
    // A retired code can bring back a player of the room and admits nobody new at hello: take no top-up and write
    // no row for a connection that may be a stranger until it says hello.
    const nowMs = Date.now();
    const today = utcDayOf(nowMs);
    const left = state.meter.granted - state.meter.spent;
    const topUp = !cameByOldCode(cameBy, state.code) && (state.meter.day !== today || left < ROOM.LOW_ROWS);
    let rows = 0;
    if (topUp) {
      try {
        if (!(await this.#allowance().grant(allowanceNetworkOf(network), ROOM.TOP_UP_ROWS, nowMs)))
          return refusal("dayFull");
      } catch {
        return refusal("failed");
      }
      rows = ROOM.TOP_UP_ROWS;
      // The grant awaited another object: read state, meter and sockets again.
      const again = fresh();
      if ("refusal" in again) return again.refusal;
      state = again.state;
    }
    const nextState = withTopUp(state, rows, nowMs);
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const acceptedAtMs = Date.now();
    const session = openSession(acceptedAtMs, networkHash, cameBy);
    const alarmAt = cameByOldCode(cameBy, state.code)
      ? state.alarmAtMs
      : this.#alarmAt(nextState, acceptedAtMs, this.#connections(), session);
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
    if (state === null) {
      await this.#link.settleGone(nowMs);
      return true;
    }
    if (state.ended) {
      await this.#endRoom(createTurn(nowMs, this.#connections(), state), state, nowMs);
      return true;
    }
    const ownerIsPlayer = state.players.some((player) => player.id === owner);
    if (ownerIsPlayer && state.players.some((player) => player.id !== owner && player.connected)) return false;
    if (!ownerIsPlayer && state.players.length > 0) {
      if (state.owner !== null) await this.#clearOwner(nowMs);
      else await this.#settleOrThrow();
      return true;
    }
    const ended: RoomState = { ...state, ended: true };
    await this.#endRoom(createTurn(nowMs, this.#connections(), ended), state, nowMs);
    return true;
  }

  async #clearOwner(nowMs: number): Promise<void> {
    const state = this.#storage.read();
    if (state === null) return;
    if (state.owner === null) return;
    const next: RoomState = { ...state, owner: null };
    const alarmAt = this.#alarmAt(next, nowMs, this.#connections());
    const tasks: Promise<void>[] = [];
    const committed = this.#commitState(state, next, alarmAt, false, nowMs, {}, tasks);
    await Promise.all(tasks);
    if (committed.hardStop) {
      await this.#endRoom(createTurn(nowMs, this.#connections(), { ...state, ended: true }), state, nowMs);
      return;
    }
    await this.#settleOrThrow();
  }

  async #settleOrThrow(): Promise<void> {
    if (!(await this.#link.settleStored())) throw new Error("the room's list state could not be settled");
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

  #renewRaw(turn: Turn, ws: WebSocket, nowMs: number, arriving: string | null = null): void {
    const conn = connectionOf(turn, ws);
    const player = arriving ?? conn?.session?.player ?? null;
    if (conn !== null && conn.open && !conn.ended && player !== null) {
      sendMessage(conn, {
        type: "room",
        view: viewFor(turn.state, player, nowMs, (id) => viewPhaseFor(turn, id)),
      });
    }
    closeForRenewal(ws);
  }

  #scheduleSettle(): void {
    this.ctx.waitUntil(this.#link.settleStored());
  }

  #alarmAt(
    state: RoomState,
    nowMs: number,
    conns: readonly TurnConnection[],
    extra: ConnectionState | null = null,
  ): number | null {
    return alarmTimeOf(state, nowMs, conns, extra, isSocketOpen, chatActivityOf(conns));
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

  /** Handles one event. Its alarms are awaited only at the end. */
  async #handle(op: Operation): Promise<void> {
    const tasks: Promise<void>[] = [];
    let shouldSettle = false;
    try {
      if (
        op.kind === "message" &&
        op.arrival.kind === "message" &&
        (op.arrival.message.type === "newCode" || op.arrival.message.type === "access")
      ) {
        shouldSettle = await handleListMessage(this.#listHost, op, tasks);
      } else {
        shouldSettle = await this.#turnNow(op, {}, tasks);
      }
    } finally {
      await Promise.all(tasks);
    }
    if (shouldSettle) this.#scheduleSettle();
  }

  /** Runs the ordinary synchronous turn: read state, decide, commit, send, with no await in between. */
  async #turnNow(op: Operation, context: ListTurnContext, tasks: Promise<void>[]): Promise<boolean> {
    const applied = this.#applyTurn(op, context, tasks);
    if (applied.kind === "missing") {
      await this.#handleMissing(applied.conns, op, applied.nowMs);
      return false;
    }
    if (applied.kind === "ended") {
      await this.#endRoom(applied.turn, applied.stored, applied.nowMs);
      return false;
    }
    if (applied.kind === "hardStop") {
      await this.#endRoom(applied.turn, applied.turn.stored, applied.nowMs);
      return false;
    }
    return applied.settle;
  }

  #applyTurn(op: Operation, context: ListTurnContext, tasks: Promise<void>[]): AppliedTurn {
    const nowMs = Date.now();
    const conns = this.#connections("ws" in op ? op.ws : undefined);
    const before = this.#storage.read();
    if (before === null) return { kind: "missing", conns, nowMs };
    if (before.ended) {
      if (op.kind !== "alarm") return { kind: "missing", conns, nowMs };
      return { kind: "ended", turn: createTurn(nowMs, conns, before), stored: before, nowMs };
    }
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
    const isChat = op.kind === "message" && op.arrival.kind === "message" && op.arrival.message.type === "chat";
    const onlyChat = isChat && turn.state === turn.stored;
    const beforeState = turn.state;
    const first = this.#finishTurn(turn, op.kind === "alarm", context, tasks, onlyChat);
    if (first.hardStop) return { kind: "hardStop", turn: first.turn, nowMs };
    turn = first.turn;
    if (handledWs !== null && turn.state.phase !== "round" && isLow(turn.state, today)) {
      const renewed = this.#renewLow(turn, handledWs, before, today, tasks);
      if (renewed.hardStop) return { kind: "hardStop", turn: renewed.turn, nowMs };
      turn = renewed.turn;
    }
    if (turn.state.ended) return { kind: "ended", turn, stored: turn.stored, nowMs };
    return { kind: "done", settle: !onlyChat || turn.state !== beforeState };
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
      return { turn, handledWs: null, done: { kind: "done", settle: true } };
    }
    if (op.arrival.kind === "hello" && cameByOldCode(conn.session?.cameBy ?? null, turn.state.code)) {
      const { player } = op.arrival;
      // An old code only tells a player today's code: a join by that one pays for the rows, this one writes none.
      if (turn.state.players.some((one) => one.id === player)) {
        this.#renewRaw(turn, op.ws, nowMs, player);
        return { turn, handledWs: null, done: { kind: "done", settle: false } };
      }
    }
    const leaves = op.arrival.kind === "message" && op.arrival.message.type === "leave";
    if (oldOutsideRound && op.arrival.kind !== "hello" && !leaves) {
      this.#renewRaw(turn, op.ws, nowMs);
      return { turn, handledWs: null, done: { kind: "done", settle: true } };
    }
    const result = onMessageTurn(turn, op.ws, op.arrival, this.#turnHost, context.options ?? {});
    if (result.roundStarted && (oldOutsideRound || !coversRound(result.turn.state))) {
      this.#renewRaw(reconciled, op.ws, nowMs);
      return { turn: result.turn, handledWs: null, done: { kind: "done", settle: true } };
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
    if (conn === null || !conn.open || conn.ended || conn.session === null) return { turn, hardStop: false };
    if (before.meter.day < today) {
      closeForRenewal(ws);
      return { turn, hardStop: false };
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
    return { kind: "done", settle: true };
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
      try {
        await this.#link.settleGone(nowMs);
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

  /** Stores and sends what the turn changed, all of it without an await before the write. */
  #finishTurn(
    turn: Turn,
    forceAlarm: boolean,
    context: ListTurnContext,
    tasks: Promise<void>[],
    quietChat = false,
  ): TurnOutcome {
    const alarmAt = quietChat ? null : this.#alarmAt(turn.state, turn.nowMs, turn.conns);
    const committed = this.#commitState(turn.stored, turn.state, alarmAt, forceAlarm, turn.nowMs, context, tasks);
    if (committed.hardStop) return { turn, hardStop: true };
    const next: Turn = { ...turn, state: committed.stored, stored: committed.stored };
    const sent = this.#sendTurn(next, committed, context, tasks);
    return { turn: sent.turn, hardStop: sent.hardStop };
  }

  /** Commits one turn's state, charging the one list row the change causes in the same write. */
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
      };
    }
    const baseCost = base.state.meter.spent - next.meter.spent;
    const charges = planListCharges(
      previous,
      next,
      nowMs,
      baseCost,
      context.listPaid === true,
      context.reservedRevision,
    );
    let target = next;
    if (charges.report) {
      target = { ...target, listedReportedAtMs: nowMs, listedReportedRevision: target.listedRevision };
    } else if (
      context.reservedRevision !== undefined &&
      context.reservedRevision === target.listedRevision &&
      target.access !== "hidden" &&
      target.listedRevision > previous.listedRevision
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
    };
  }

  #sendTurn(next: Turn, committed: CommitOutcome, context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    flushAttachments(next.conns);
    const failed: WebSocket[] = [];
    for (const { conn, message } of next.sends) {
      const current = connectionOf(next, conn.ws);
      if (!sendMessage(conn, message) && current !== null && !current.ended) failed.push(conn.ws);
    }
    broadcastNotices(next, failed);
    if (next.broadcast || committed.changed) broadcastTurn(next, failed);
    const flushed = flushCloses({ ...next, sends: [], notices: [], broadcast: false });
    return this.#endFailedSends(flushed, failed, context, tasks);
  }

  #endFailedSends(turn: Turn, failed: WebSocket[], context: ListTurnContext, tasks: Promise<void>[]): TurnOutcome {
    if (failed.length === 0) return { turn, hardStop: false };
    const previousStored = turn.stored;
    let next = turn;
    for (const ws of failed) next = endConnectionTurn(next, ws, this.#turnHost, { code: 1011 });
    next = flushCloses(next);
    flushAttachments(next.conns);
    if (next.state === previousStored) return { turn: next, hardStop: false };
    const alarmAt = this.#alarmAt(next.state, next.nowMs, next.conns);
    const committed = this.#commitState(previousStored, next.state, alarmAt, false, next.nowMs, context, tasks);
    if (committed.hardStop) return { turn: next, hardStop: true };
    next = { ...next, state: committed.stored, stored: committed.stored };
    const sent = this.#endFailedSendsSent(next, committed, context, tasks);
    return { turn: sent.turn, hardStop: sent.hardStop };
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
    const run = this.#finishEnd(turn, stored, nowMs);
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
      try {
        await this.#storage.retryAlarm(nowMs + deleteRetryMs(Infinity));
      } catch {}
    }
  }

  async #finishEnd(turn: Turn, stored: RoomState, nowMs: number): Promise<void> {
    const current = this.#storage.read() ?? stored;
    const target: RoomState = { ...turn.state, meter: current.meter, alarmAtMs: current.alarmAtMs, ended: true };
    const ended = current.ended ? current : this.#storage.markEnded(current, target);
    const endingTurn: Turn = { ...turn, state: ended, stored: ended };
    const failed: WebSocket[] = [];
    broadcastTurn(endingTurn, failed);
    let next = endingTurn;
    for (const original of endingTurn.conns) {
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
    try {
      await this.#link.settleGone(nowMs);
    } catch (error) {
      await this.#recordEndFailure(this.#storage.read() ?? ended, nowMs);
      throw error;
    }
    try {
      await this.#storage.removeAll();
      this.#missingFailures = 0;
    } catch (error) {
      await this.#recordEndFailure(this.#storage.read() ?? ended, nowMs);
      throw error;
    }
    await returnUnspentRows(
      () => this.#allowance(),
      ended.meter,
      nowMs,
      (error) => logFailure(error, true),
    );
  }
}

// The host calls the default export.
// oxlint-disable-next-line import/no-default-export
export default {
  fetch: (request: Request, env: Env, ctx?: { waitUntil: (promise: Promise<unknown>) => void }) =>
    handleFetch(request, env, {
      nowMs: () => Date.now(),
      random: (below) => evenBelow(randomUint32, below),
      newId: randomRoomId,
      logFailure,
      waitUntil: (promise) => ctx?.waitUntil(promise),
    }),
};
