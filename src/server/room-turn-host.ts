import { nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import type { ServerMessage } from "../multiplayer/room-protocol";
import { ROOM, utcDayOf } from "../multiplayer/room-rules";
import {
  cameByOldCode,
  closeSession,
  HELLO_DEADLINE_MS,
  helloOverdue,
  phaseOfSession,
  readSession,
  ROOM_CLOSE_CODES,
  type ConnectionState,
} from "./room-session";
import type { RoomOperation } from "./room-list-actions";
import { takeClose, type Turn, type TurnConnection } from "./room-turn";

/** The phase a connection of this player reported for the running round, or null. */
export function viewPhaseFor(turn: Turn, playerId: string): "gate" | "flying" | null {
  for (const conn of turn.conns) {
    if (conn.session?.player !== playerId) continue;
    const phase = phaseOfSession(conn.session, turn.state.round);
    if (phase !== null) return phase;
  }
  return null;
}

export function sendMessage(conn: TurnConnection, message: ServerMessage): boolean {
  try {
    conn.ws.send(JSON.stringify(message));
    return true;
  } catch {
    return false;
  }
}

const receives = (turn: Turn, conn: TurnConnection): boolean => {
  const player = conn.session?.player ?? null;
  return !conn.ended && conn.open && player !== null && turn.state.players.some((one) => one.id === player);
};

/** Sends each player in the room the view of the state, never one whose player has left it. */
export function broadcastTurn(turn: Turn, failed: WebSocket[]): void {
  for (const conn of turn.conns) {
    if (!receives(turn, conn)) continue;
    const player = conn.session?.player ?? null;
    if (player === null) continue;
    const message: ServerMessage = {
      type: "room",
      view: viewFor(turn.state, player, turn.nowMs, (id) => viewPhaseFor(turn, id)),
    };
    if (!sendMessage(conn, message)) failed.push(conn.ws);
  }
}

/** Sends the turn's chat lines and system events to each player still in the room. */
export function broadcastNotices(turn: Turn, failed: WebSocket[]): void {
  if (turn.notices.length === 0) return;
  for (const conn of turn.conns) {
    if (!receives(turn, conn)) continue;
    for (const message of turn.notices) {
      if (!sendMessage(conn, message)) {
        failed.push(conn.ws);
        break;
      }
    }
  }
}

/**
 * Closes a connection so that its player joins again and pays for new rows. Its chat time stays until the close
 * event: the disconnect it brings stores it and keeps the room alive.
 */
export const closeForRenewal = (ws: WebSocket): void => closeOutsideTurn(ws, ROOM_CLOSE_CODES.renew, "renew");

/** Refuses a stranger who came by an old code, outside a turn, so that nothing of the room is stored. */
export function refuseOldCode(conn: TurnConnection): void {
  sendMessage(conn, { type: "refused", reason: "notFound" });
  closeOutsideTurn(conn.ws, ROOM_CLOSE_CODES.refused, "refused");
}

function closeOutsideTurn(ws: WebSocket, code: number, reason: string): void {
  const session = readSession(ws.deserializeAttachment());
  try {
    if (session !== null) ws.serializeAttachment({ ...closeSession(session), chatAtMs: session.chatAtMs });
  } catch {}
  try {
    ws.close(code, reason);
  } catch {}
}

/** Closes the sockets that are past their time to say hello; no player is theirs, so it writes nothing. */
export function closeOverdue(conns: readonly TurnConnection[], nowMs: number): void {
  for (const conn of conns) {
    if (!conn.open || conn.session === null || !helloOverdue(conn.session, nowMs)) continue;
    conn.ws.serializeAttachment(closeSession(conn.session));
    conn.ws.close(ROOM_CLOSE_CODES.noHello, "no hello");
  }
}

/**
 * When the alarm next has to ring: next wake, a hello deadline or now. A socket that came by an old code sets no
 * alarm, because the alarm costs the room rows; `fetch` and the alarm that rings anyway close it when it is late.
 */
export function alarmTimeOf(
  state: RoomState,
  nowMs: number,
  conns: readonly TurnConnection[],
  extra: ConnectionState | null,
  isOpen: (ws: WebSocket) => boolean,
  activityAtMs: number | null = null,
): number | null {
  if (state.ended) return null;
  let wake = nextWakeMs(state, activityAtMs);
  if (wake === null) return null;
  for (const conn of conns) {
    if (conn.ended || !isOpen(conn.ws) || conn.session === null) continue;
    if (conn.session.player === null && !cameByOldCode(conn.session.cameBy, state.code))
      wake = Math.min(wake, conn.session.openedAtMs + HELLO_DEADLINE_MS + 1);
  }
  if (extra?.player === null) wake = Math.min(wake, extra.openedAtMs + HELLO_DEADLINE_MS + 1);
  return wake <= nowMs ? nowMs + 1 : wake;
}

export interface TurnOutcome {
  readonly turn: Turn;
  readonly hardStop: boolean;
}

export interface CommitOutcome {
  readonly stored: RoomState;
  readonly changed: boolean;
  readonly alarm: Promise<void> | null;
  readonly hardStop: boolean;
}

export type AppliedTurn =
  | { kind: "missing"; conns: TurnConnection[]; nowMs: number }
  | { kind: "ended"; turn: Turn; stored: RoomState; nowMs: number }
  | { kind: "hardStop"; turn: Turn; nowMs: number }
  | { kind: "done"; settle: boolean };

export type Operation = RoomOperation;

export function flushAttachments(conns: readonly TurnConnection[]): void {
  for (const conn of conns) {
    if (!conn.changed || conn.session === null) continue;
    try {
      conn.ws.serializeAttachment(conn.session);
    } catch {}
  }
}

/** Closes the socket when its turn asks for it, and returns the connection with nothing left to close. */
export function flushClose(original: TurnConnection): TurnConnection {
  const { conn, close } = takeClose(original);
  if (close === null) return conn;
  try {
    if (close.code === null) conn.ws.close();
    else if (close.reason === undefined) conn.ws.close(close.code);
    else conn.ws.close(close.code, close.reason);
  } catch {}
  return conn;
}

export function flushCloses(turn: Turn): Turn {
  return { ...turn, conns: turn.conns.map((conn) => flushClose(conn)) };
}

/** Gives the day the unspent rows of a room whose grant is of today, after its deletion. */
export async function returnUnspentRows(
  allowance: () => { readonly returnRows: (rows: number, day: number, nowMs: number) => Promise<void> },
  meter: RoomState["meter"],
  nowMs: number,
  logError: (error: unknown) => void,
): Promise<void> {
  if (meter.day !== utcDayOf(nowMs)) return;
  const unspent = meter.granted - meter.spent - ROOM.DELETE_ROWS;
  if (unspent < ROOM.RETURN_MIN_ROWS) return;
  try {
    await allowance().returnRows(unspent, meter.day, nowMs);
  } catch (error) {
    logError(error);
  }
}
