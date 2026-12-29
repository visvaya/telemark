import { listedFieldsOf, type RoomEvent, type RoomState } from "../multiplayer/room";
import { listedRowOf, type SettleAnswer, type SettleWant } from "../multiplayer/room-list";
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
  readonly listPaid?: boolean;
  readonly reservedRevision?: number;
}

export interface ListHost {
  readonly id: string;
  logFailure: (error: unknown) => void;
  readState: () => RoomState | null;
  connections: (extra?: WebSocket) => TurnConnection[];
  missing: (conns: TurnConnection[], op: RoomOperation, nowMs: number) => Promise<void>;
  turnNow: (op: RoomOperation, context: ListTurnContext, tasks: Promise<void>[]) => Promise<boolean>;
  chargeList: (cost: number, nowMs: number) => boolean;
  settleProposal: (want: SettleWant, nowMs: number) => Promise<SettleAnswer>;
  /** Settles what the room stored; `paid` also settles a change whose report the meter has not paid yet. */
  settleStored: (paid?: boolean) => Promise<boolean>;
  random: (below: number) => number;
  now: () => number;
  /** The latest chat activity over the open connections; 0 when none. */
  activityAtMs: () => number;
}

const EMPTY: ListTurnContext = {};

/** What the list should say of the room in this state, with its code candidates in order of preference. */
export function wantOf(state: RoomState | null, roomId: string, codes?: readonly string[]): SettleWant {
  if (state === null || state.ended) return { kind: "gone", roomId };
  return {
    kind: "live",
    roomId,
    codes: codes ?? [state.code],
    owner: state.owner,
    listed:
      state.access === "hidden"
        ? null
        : listedRowOf(listedFieldsOf(state), state.listedReportedAtMs ?? state.createdAtMs),
  };
}

/** The want after the list chose `code`, with the room's single code and its row as stored. */
const settledWant = (want: SettleWant, code: string | null): SettleWant =>
  want.kind === "live" && code !== null ? { ...want, codes: [code] } : want;

const sameWant = (a: SettleWant, b: SettleWant): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The room's one settlement queue, its memory of the last settle and its one call at a time. */
export interface RoomLink {
  settleProposal: (want: SettleWant, nowMs: number) => Promise<SettleAnswer>;
  /** Settles what the room stored; `paid` also settles a change whose report the meter has not paid yet. */
  settleStored: (paid?: boolean) => Promise<boolean>;
  settleGone: (nowMs: number) => Promise<void>;
  noteSettled: (want: SettleWant) => void;
}

export function createRoomLink(
  id: string,
  listNow: () => RemoteRoomList,
  readState: () => RoomState | null,
  logError: (error: unknown) => void,
  now: () => number,
): RoomLink {
  let queue: Promise<unknown> = Promise.resolve();
  let settled: SettleWant | null = null;
  const listOp = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  const settleProposal = (want: SettleWant, nowMs: number): Promise<SettleAnswer> =>
    listOp(async () => {
      try {
        const answer = await listNow().settle(want, nowMs);
        settled = answer.ok ? settledWant(want, answer.code) : null;
        return answer;
      } catch (error) {
        settled = null;
        throw error;
      }
    });
  const settleStored = (paid = false): Promise<boolean> =>
    listOp(async () => {
      const state = readState();
      if (
        !paid &&
        state !== null &&
        !state.ended &&
        state.access !== "hidden" &&
        state.listedReportedRevision !== state.listedRevision
      ) {
        return true;
      }
      const want = wantOf(state, id);
      if (settled !== null && sameWant(settled, want)) return true;
      try {
        const answer = await listNow().settle(want, now());
        if (!answer.ok) {
          settled = null;
          return false;
        }
        settled = want;
        return true;
      } catch (error) {
        settled = null;
        logError(error);
        return false;
      }
    });
  const settleGone = (nowMs: number): Promise<void> =>
    listOp(async () => {
      const want: SettleWant = { kind: "gone", roomId: id };
      const answer = await listNow().settle(want, nowMs);
      if (!answer.ok) throw new Error("the list refused to release the room");
      settled = want;
    });
  return { settleProposal, settleStored, settleGone, noteSettled: (want) => (settled = want) };
}

/** Settles access and newCode: checks and payment, the proposed state, then the turn on fresh state. */
export async function handleListMessage(
  host: ListHost,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
): Promise<boolean> {
  const nowMs = host.now();
  const before = host.readState();
  if (before === null) {
    await host.missing(host.connections(op.ws), op, nowMs);
    return false;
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
    return host.turnNow(op, EMPTY, tasks);
  }
  if (!withinMessageLimit(session, nowMs)) {
    return host.turnNow(op, EMPTY, tasks);
  }
  const oldOutsideRound = before.meter.day < utcDayOf(nowMs) && before.phase !== "round";
  if (oldOutsideRound) {
    return host.turnNow(op, EMPTY, tasks);
  }
  const message = op.arrival.message;
  if (message.type !== "newCode" && message.type !== "access") {
    return host.turnNow(op, EMPTY, tasks);
  }
  if (message.type === "access" && message.access === before.access) {
    return host.turnNow(op, EMPTY, tasks);
  }
  const previewEvent: RoomEvent =
    message.type === "newCode"
      ? { type: "newCode", player, code: "333333" }
      : { type: "access", player, access: message.access };
  const preview = previewDecide(before, previewEvent, nowMs, host.activityAtMs());
  if (preview.refused !== null) {
    return host.turnNow(op, EMPTY, tasks);
  }
  if (isLobbyChange(before, previewEvent, preview.state) && lobbyChange(session, nowMs) === null) {
    return host.turnNow(op, EMPTY, tasks);
  }
  const cost = message.type === "newCode" ? 2 * ROOM.LIST_CODE_ROWS : 2 * ROOM.LIST_ACCESS_ROWS;
  const affordable = before.meter.granted - before.meter.spent >= cost + 2 + ROOM.DELETE_ROWS;
  if (!affordable || !host.chargeList(cost, nowMs)) {
    return host.turnNow(op, { options: { listFailed: true } }, tasks);
  }
  if (message.type === "newCode") return proposeNewCode(host, before, preview.state, op, tasks, nowMs);
  return proposeAccess(host, preview.state, op, tasks, nowMs);
}

async function proposeNewCode(
  host: ListHost,
  before: RoomState,
  previewState: RoomState,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
  nowMs: number,
): Promise<boolean> {
  const drawn = Array.from({ length: 5 }, () => roomCode((below) => host.random(below)));
  const candidates = [...new Set(drawn.filter((code) => code !== before.code)), before.code];
  const want = wantOf(previewState, host.id, candidates);
  let answer: SettleAnswer | null = null;
  try {
    answer = await host.settleProposal(want, nowMs);
  } catch (error) {
    host.logFailure(error);
  }
  if (answer === null || !answer.ok || answer.code === null) {
    const alive = await host.turnNow(op, { options: { listFailed: true }, listPaid: true }, tasks);
    if (alive) await host.settleStored(true);
    return false;
  }
  const claimed = answer.code;
  const alive = await host.turnNow(
    op,
    { options: { newCode: claimed, expectedCode: before.code }, listPaid: true },
    tasks,
  );
  if (alive) await host.settleStored(true);
  return false;
}

async function proposeAccess(
  host: ListHost,
  previewState: RoomState,
  op: Extract<RoomOperation, { kind: "message" }>,
  tasks: Promise<void>[],
  nowMs: number,
): Promise<boolean> {
  const want = wantOf(previewState, host.id, [previewState.code]);
  let answer: SettleAnswer | null = null;
  try {
    answer = await host.settleProposal(want, nowMs);
  } catch (error) {
    host.logFailure(error);
  }
  if (answer === null) {
    const alive = await host.turnNow(op, { options: { listFailed: true }, listPaid: true }, tasks);
    if (alive) await host.settleStored(true);
    return false;
  }
  if (!answer.ok) {
    const options: TurnOptions = answer.reason === "listFull" ? { listFull: true } : { listFailed: true };
    const alive = await host.turnNow(op, { options, listPaid: true }, tasks);
    if (alive) await host.settleStored(true);
    return false;
  }
  const alive = await host.turnNow(op, { listPaid: true, reservedRevision: previewState.listedRevision }, tasks);
  if (alive) await host.settleStored(true);
  return false;
}
