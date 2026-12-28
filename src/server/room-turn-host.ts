import { nextWakeMs, viewFor, type RoomState } from "../multiplayer/room";
import type { ServerMessage } from "../multiplayer/room-protocol";
import { HELLO_DEADLINE_MS, phaseOfSession, type ConnectionState } from "./room-session";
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

/** Sends each player in the room the view of the state, never one whose player has left it. */
export function broadcastTurn(turn: Turn, failed: WebSocket[]): void {
  for (const conn of turn.conns) {
    const player = conn.session?.player ?? null;
    if (conn.ended || !conn.open || player === null) continue;
    if (!turn.state.players.some((one) => one.id === player)) continue;
    const message: ServerMessage = {
      type: "room",
      view: viewFor(turn.state, player, turn.nowMs, (id) => viewPhaseFor(turn, id)),
    };
    if (!sendMessage(conn, message)) failed.push(conn.ws);
  }
}

/** When the alarm next has to ring: next wake, a hello deadline or now. */
export function alarmTimeOf(
  state: RoomState,
  nowMs: number,
  conns: readonly TurnConnection[],
  extra: ConnectionState | null,
  isOpen: (ws: WebSocket) => boolean,
): number | null {
  if (state.ended) return null;
  let wake = nextWakeMs(state);
  if (wake === null) return null;
  for (const conn of conns) {
    if (conn.ended || !isOpen(conn.ws) || conn.session === null) continue;
    if (conn.session.player === null) wake = Math.min(wake, conn.session.openedAtMs + HELLO_DEADLINE_MS + 1);
  }
  if (extra?.player === null) wake = Math.min(wake, extra.openedAtMs + HELLO_DEADLINE_MS + 1);
  return wake <= nowMs ? nowMs + 1 : wake;
}

export interface TurnOutcome {
  readonly turn: Turn;
  readonly hardStop: boolean;
  readonly report: boolean;
}

export interface CommitOutcome {
  readonly stored: RoomState;
  readonly changed: boolean;
  readonly alarm: Promise<void> | null;
  readonly hardStop: boolean;
  readonly report: boolean;
}

export type AppliedTurn =
  | { kind: "missing"; conns: TurnConnection[]; nowMs: number }
  | { kind: "ended"; turn: Turn; stored: RoomState; nowMs: number }
  | { kind: "hardStop"; turn: Turn; nowMs: number }
  | { kind: "done"; report: boolean };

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
