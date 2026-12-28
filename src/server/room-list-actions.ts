import { listedFieldsOf, type RoomState } from "../multiplayer/room";
import { listedRowOf } from "../multiplayer/room-list";
import { ROOM, roomCode, utcDayOf } from "../multiplayer/room-rules";
import type { Arrival } from "./room-session";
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
}

export interface ListFlags {
  reportedRevision: number | null;
  listPending: boolean;
  rowMayExist: boolean;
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
  queueSync: (renew: boolean) => Promise<void>;
  random: (below: number) => number;
  now: () => number;
}

const EMPTY: ListTurnContext = {};

/** One report or removal against the state read now, compared with the last revision reported. */
export async function syncListNow(host: ListHost, renewRequested: boolean): Promise<void> {
  const state = host.readState();
  if (state === null || state.ended) return;
  const flags = host.flags;
  const nowMs = host.now();
  if (state.access === "hidden") {
    if (!flags.rowMayExist && !flags.listPending && flags.reportedRevision === null) return;
    try {
      await host.list.removeListing(state.id, nowMs);
      flags.reportedRevision = null;
      flags.listPending = false;
      flags.rowMayExist = false;
    } catch (error) {
      flags.listPending = true;
      host.logFailure(error);
    }
    return;
  }
  const sameRevision = flags.reportedRevision === state.listedRevision;
  if (!renewRequested && sameRevision && !flags.listPending) return;
  const fields = listedFieldsOf(state);
  if (fields.access === "hidden") return;
  const row = listedRowOf({ ...fields, access: fields.access }, nowMs);
  if (row === null) return;
  flags.rowMayExist = true;
  try {
    const outcome = await host.list.report({ row, renew: sameRevision }, nowMs);
    if (outcome === "listFull") {
      flags.listPending = true;
    } else {
      flags.reportedRevision = state.listedRevision;
      flags.listPending = false;
    }
  } catch (error) {
    flags.listPending = true;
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
  const player = conn?.session?.player ?? null;
  if (conn === null || !conn.open || conn.ended || player === null || op.arrival.kind !== "message") {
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
  const previewEvent =
    message.type === "newCode"
      ? ({ type: "newCode", player, code: "333333" } as const)
      : ({ type: "access", player, access: message.access } as const);
  const preview = previewDecide(before, previewEvent, nowMs);
  if (preview.refused !== null) {
    await host.turnNow(op, EMPTY, tasks);
    return;
  }
  const affordable = (cost: number): boolean =>
    before.meter.granted - before.meter.spent >= cost + 2 + ROOM.DELETE_ROWS;
  if (message.type === "newCode") return handleNewCode(host, before, op, tasks, nowMs, affordable);
  const target = message.access;
  if (target === before.access) return host.turnNow(op, EMPTY, tasks);
  if (target === "hidden") return handleHide(host, before, op, tasks, nowMs, affordable);
  if (before.access === "hidden") return handleShow(host, before, preview.state, target, op, tasks, affordable);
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
  if (!affordable(ROOM.LIST_CODE_ROWS)) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const candidates = Array.from({ length: 5 }, () => roomCode((below) => host.random(below)));
  let fresh: string | null = null;
  try {
    fresh = await host.codeOp(() => host.list.replaceCode(before.id, before.code, candidates, nowMs));
  } catch (error) {
    host.logFailure(error);
  }
  if (fresh === null) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const claimed = fresh;
  await host.turnNow(op, { options: { newCode: claimed, expectedCode: before.code } }, tasks);
  const after = host.readState();
  if (after === null || after.code === claimed) return;
  try {
    if (after.code === before.code) {
      await host.codeOp(() => host.list.undoReplaceCode(before.id, before.code, claimed, host.now()));
    } else {
      await host.codeOp(() => host.list.retireCode(before.id, claimed, host.now()));
    }
  } catch (error) {
    host.logFailure(error);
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
  if (!affordable(ROOM.LIST_ACCESS_ROWS)) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const flags = host.flags;
  let removed = false;
  try {
    await host.listOp(() => host.list.removeListing(before.id, nowMs));
    removed = true;
    flags.rowMayExist = false;
    flags.reportedRevision = null;
    flags.listPending = false;
  } catch (error) {
    host.logFailure(error);
  }
  if (!removed) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  await host.turnNow(op, EMPTY, tasks);
  const after = host.readState();
  if (after !== null && !after.ended && after.access !== "hidden") {
    flags.reportedRevision = null;
    tasks.push(host.queueSync(true));
  }
}

async function handleShow(
  host: ListHost,
  before: RoomState,
  previewState: RoomState,
  target: "closed" | "open",
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
  affordable: (cost: number) => boolean,
): Promise<void> {
  const nowMs = host.now();
  const flags = host.flags;
  if (!affordable(ROOM.LIST_ACCESS_ROWS)) {
    await host.turnNow(op, { options: { listFailed: true } }, tasks);
    return;
  }
  const fields = listedFieldsOf(previewState);
  const row = listedRowOf({ ...fields, access: fields.access }, nowMs);
  if (row === null) {
    await host.turnNow(op, EMPTY, tasks);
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
    await host.turnNow(op, { options: failed ? { listFailed: true } : { listFull: true } }, tasks);
    return;
  }
  flags.rowMayExist = true;
  await host.turnNow(op, { reservedRevision: previewState.listedRevision }, tasks);
  const after = host.readState();
  if (after === null || after.access !== target) {
    try {
      await host.listOp(() => host.list.removeListing(before.id, host.now()));
    } catch (error) {
      host.logFailure(error);
    }
    flags.rowMayExist = false;
  } else if (after.listedRevision === previewState.listedRevision) {
    flags.reportedRevision = after.listedRevision;
  }
}
