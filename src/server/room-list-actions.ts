import { listedFieldsOf, type RoomEvent, type RoomState } from "../multiplayer/room";
import { listedRowOf } from "../multiplayer/room-list";
import { ROOM, roomCode, utcDayOf } from "../multiplayer/room-rules";
import { isLobbyChange } from "./room-connections";
import { lobbyChange, withinMessageLimit, type Arrival } from "./room-session";
import type { RemoteRoomList } from "./room-list-types";
import { previewDecide, type TurnConnection, type TurnOptions } from "./room-turn";

export type RoomOperation =
  | { kind: "message"; ws: WebSocket; arrival: Arrival }
  | { kind: "close"; ws: WebSocket; code: number; reason: string }
  | { kind: "error"; ws: WebSocket }
  | { kind: "alarm" };

export interface ListTurnContext {
  readonly options?: TurnOptions;
  readonly reservedRevision?: number;
  readonly listPaid?: boolean;
}

export interface ListFlags {
  listPending: boolean;
  removePending: boolean;
}

export interface ListHost {
  readonly id: string;
  readonly list: RemoteRoomList;
  readonly flags: ListFlags;
  logFailure: (error: unknown) => void;
  readState: () => RoomState | null;
  connections: (extra?: WebSocket) => TurnConnection[];
  missing: (conns: TurnConnection[], op: RoomOperation, nowMs: number) => Promise<void>;
  turnNow: (op: RoomOperation, context: ListTurnContext, tasks: Promise<void>[]) => Promise<void>;
  listOp: <T>(task: () => Promise<T>) => Promise<T>;
  codeOp: <T>(task: () => Promise<T>) => Promise<T>;
  chargeList: (cost: number, nowMs: number) => boolean;
  reportFailed: () => void;
  queueSync: () => void;
  random: (below: number) => number;
  now: () => number;
}

const EMPTY: ListTurnContext = {};

/** One report against the state read now, written to the list as it is. */
export async function syncListNow(host: ListHost): Promise<void> {
  const state = host.readState();
  if (state === null || state.ended || state.access === "hidden") return;
  const nowMs = host.now();
  const row = listedRowOf(listedFieldsOf(state), nowMs);
  if (row === null) return;
  const flags = host.flags;
  try {
    const outcome = await host.list.report(row, nowMs);
    if (outcome === "listFull") {
      flags.listPending = true;
      host.reportFailed();
    } else {
      flags.listPending = false;
    }
  } catch (error) {
    flags.listPending = true;
    host.reportFailed();
    host.logFailure(error);
  }
}

/** A message that needs the list: a synchronous check, the list call, then an ordinary turn on fresh state. */
export async function handleListMessage(
  host: ListHost,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
): Promise<void> {
  const nowMs = host.now();
  const before = host.readState();
  if (before === null) {
    await host.missing(host.connections(op.ws), op, nowMs);
    return;
  }
  const conn = host.connections(op.ws).find((one) => one.ws === op.ws) ?? null;
  const session = conn?.session ?? null;
  const player = session?.player ?? null;
  if (
    conn === null ||
    !conn.open ||
    conn.ended ||
    player === null ||
    session === null ||
    op.arrival.kind !== "message"
  ) {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  if (!withinMessageLimit(session, nowMs)) {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  const oldOutsideRound = before.meter.day < utcDayOf(nowMs) && before.phase !== "round";
  if (oldOutsideRound) {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  const message = op.arrival.message;
  if (message.type !== "newCode" && message.type !== "access") {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  const previewEvent: RoomEvent =
    message.type === "newCode"
      ? { type: "newCode", player, code: "333333" }
      : { type: "access", player, access: message.access };
  const preview = previewDecide(before, previewEvent, nowMs);
  if (preview.refused !== null) {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  if (isLobbyChange(before, previewEvent, preview.state) && lobbyChange(session, nowMs) === null) {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  const affordable = (cost: number): boolean =>
    before.meter.granted - before.meter.spent >= cost + 2 + ROOM.DELETE_ROWS;
  if (message.type === "newCode") return handleNewCode(host, before, op, tasks, nowMs, affordable);
  const target = message.access;
  if (target === before.access) return host.turnNow(op, EMPTY, tasks);
  if (target === "hidden") return handleHide(host, before, op, tasks, nowMs, affordable);
  if (before.access === "hidden") return handleShow(host, before, preview.state, op, tasks, nowMs, affordable);
  return host.turnNow(op, EMPTY, tasks);
}

async function handleNewCode(
  host: ListHost,
  before: RoomState,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
  nowMs: number,
  affordable: (cost: number) => boolean,
): Promise<void> {
  const cost = 2 * ROOM.LIST_CODE_ROWS;
  if (!affordable(cost) || !host.chargeList(cost, nowMs)) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const candidates = Array.from({ length: 5 }, () => roomCode((below) => host.random(below)));
  let fresh: string | null = null;
  try {
    fresh = await host.codeOp(() => host.list.replaceCode(before.id, candidates, nowMs));
  } catch (error) {
    host.logFailure(error);
  }
  if (fresh === null) {
    await host.turnNow(op, { options: { listFailed: true }, listPaid: true }, tasks);
    return;
  }
  const claimed = fresh;
  await host.turnNow(op, { options: { newCode: claimed, expectedCode: before.code }, listPaid: true }, tasks);
  const after = host.readState();
  if (after === null || after.code === claimed) return;
  if (after.code === before.code) {
    try {
      await host.codeOp(() => host.list.undoReplaceCode(before.id, before.code, claimed, host.now()));
    } catch (error) {
      host.logFailure(error);
    }
  }
}

async function handleHide(
  host: ListHost,
  before: RoomState,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
  nowMs: number,
  affordable: (cost: number) => boolean,
): Promise<void> {
  const cost = 2 * ROOM.LIST_ACCESS_ROWS;
  if (!affordable(cost) || !host.chargeList(cost, nowMs)) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const flags = host.flags;
  let removed = false;
  try {
    await host.listOp(() => host.list.removeListing(before.id, nowMs));
    removed = true;
    flags.listPending = false;
    flags.removePending = false;
  } catch (error) {
    host.logFailure(error);
  }
  if (!removed) {
    await host.turnNow(op, { options: { listFailed: true }, listPaid: true }, tasks);
    return;
  }
  await host.turnNow(op, { listPaid: true }, tasks);
  const after = host.readState();
  if (after !== null && !after.ended && after.access !== "hidden") {
    host.queueSync();
  }
}

async function handleShow(
  host: ListHost,
  before: RoomState,
  previewState: RoomState,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
  nowMs: number,
  affordable: (cost: number) => boolean,
): Promise<void> {
  const target = previewState.access;
  if (target === "hidden") {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  const cost = 2 * ROOM.LIST_ACCESS_ROWS;
  if (!affordable(cost) || !host.chargeList(cost, nowMs)) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const row = listedRowOf(listedFieldsOf(previewState), nowMs);
  if (row === null) {
    await host.turnNow(op, { listPaid: true }, tasks);
    return;
  }
  let reserved = false;
  let failed = false;
  try {
    reserved = await host.listOp(() => host.list.reserveListing(row, nowMs));
  } catch (error) {
    failed = true;
    host.logFailure(error);
  }
  if (!reserved) {
    await host.turnNow(op, { options: failed ? { listFailed: true } : { listFull: true }, listPaid: true }, tasks);
    return;
  }
  await host.turnNow(op, { reservedRevision: previewState.listedRevision, listPaid: true }, tasks);
  const after = host.readState();
  const flags = host.flags;
  if (after === null || after.access !== target) {
    try {
      await host.listOp(() => host.list.removeListing(before.id, host.now()));
      flags.removePending = false;
    } catch (error) {
      flags.removePending = true;
      host.logFailure(error);
    }
  } else {
    flags.removePending = false;
  }
}
