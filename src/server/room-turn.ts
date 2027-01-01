import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { challengeHill, checkJump, type JumpCheck } from "../challenge/jump-check";
import { decide, type RoomDeps, type RoomEvent, type RoomState } from "../multiplayer/room";
import type {
  ChatContent,
  ChatLineMessage,
  NoticeMessage,
  RoomNotice,
  RoomRefusal,
  ServerMessage,
} from "../multiplayer/room-protocol";
import { DEFAULT_COMPETITION_SETTINGS } from "../game/competition";
import { cpuCompetitionJump } from "../game/competition-jump";
import { OWN_HILLS } from "../game/hill-choice";
import { decodeInputs } from "../storage/input-codec";
import type { ChatMemory } from "./room-chat";
import { isLobbyChange } from "./room-connections";
import {
  helloOverdue,
  ROOM_CLOSE_CODES,
  acceptArrival,
  closeSession,
  isConnectionLost,
  lobbyChange,
  lostAtMs,
  type Arrival,
  type ConnectionState,
} from "./room-session";

/** A close the server will send once the turn is written: a code of its own, or none. */
export interface SocketClose {
  readonly code: number | null;
  readonly reason?: string;
}

/** One socket taking part in a turn, as a plain value. */
export interface TurnConnection {
  readonly ws: WebSocket;
  readonly open: boolean;
  readonly session: ConnectionState | null;
  readonly ended: boolean;
  readonly changed: boolean;
  readonly close: SocketClose | null;
}

interface TurnSend {
  readonly conn: TurnConnection;
  readonly message: ServerMessage;
}

/** Everything one event does to a room, as plain values that functions return changed copies of. */
export interface Turn {
  readonly nowMs: number;
  readonly conns: readonly TurnConnection[];
  readonly sends: readonly TurnSend[];
  readonly notices: readonly ServerMessage[];
  readonly state: RoomState;
  readonly stored: RoomState;
  readonly broadcast: boolean;
}

/** What the turn rules ask of the host: a fresh seed, the last ping of a socket and the room's chat memory. */
export interface TurnHost {
  readonly newSeed: () => number;
  readonly lastPingMs: (ws: WebSocket) => number | null;
  readonly chat: ChatMemory;
}

const WS_OPEN = 1;

export const turnConnection = (ws: WebSocket, session: ConnectionState | null, open: boolean): TurnConnection => ({
  ws,
  session,
  open,
  ended: false,
  changed: false,
  close: null,
});

export const createTurn = (nowMs: number, conns: readonly TurnConnection[], state: RoomState): Turn => ({
  nowMs,
  conns,
  sends: [],
  notices: [],
  state,
  stored: state,
  broadcast: false,
});

/** The player an open, unended connection stands for, or null. */
const openPlayer = (conn: TurnConnection): string | null => {
  const player = conn.session?.player ?? null;
  return !conn.ended && conn.open && player !== null ? player : null;
};

const hasOpenSocket = (turn: Turn, player: string): boolean => turn.conns.some((conn) => openPlayer(conn) === player);

export const connectionOf = (turn: Turn, ws: WebSocket): TurnConnection | null =>
  turn.conns.find((conn) => conn.ws === ws) ?? null;

/**
 * The latest chat time over the connections whose end has not been handled yet, or 0 when none. A socket that is
 * already closed counts until then, because its disconnect stores the time.
 */
export function chatActivityOf(conns: readonly TurnConnection[]): number {
  let latest = 0;
  for (const conn of conns) {
    if (conn.ended || conn.session === null) continue;
    const at = conn.session.chatAtMs;
    if (at !== null && at > latest) latest = at;
  }
  return latest;
}

/** The turn with one connection replaced by `conn`, matched by its socket. */
const withConnection = (turn: Turn, conn: TurnConnection): Turn => ({
  ...turn,
  conns: turn.conns.map((one) => (one.ws === conn.ws ? conn : one)),
});

const withSession = (conn: TurnConnection, session: ConnectionState): TurnConnection => ({
  ...conn,
  session,
  changed: true,
});

/** A rematch counts its rounds from 1 again, so what a connection said of an earlier round 1 must go. */
const withoutPhases = (turn: Turn): Turn => ({
  ...turn,
  conns: turn.conns.map((conn) =>
    conn.session === null ? conn : withSession(conn, { ...conn.session, phase: null, phaseRound: null }),
  ),
});

export const withClose = (conn: TurnConnection, close: SocketClose): TurnConnection => ({ ...conn, close });

export const takeClose = (conn: TurnConnection): { conn: TurnConnection; close: SocketClose | null } => ({
  conn: conn.close === null ? conn : { ...conn, close: null },
  close: conn.close,
});

/** Ends a connection and clears who it belonged to, returning that player as well. */
export const endConnection = (conn: TurnConnection): { conn: TurnConnection; player: string | null } => {
  const player = conn.session?.player ?? null;
  const session = conn.session === null ? null : closeSession(conn.session);
  return {
    player,
    conn: {
      ...conn,
      ended: true,
      session,
      changed: conn.changed || session !== null,
    },
  };
};

/** The turn with the room's state changed; a state that is the same object leaves the turn as it was. */
const withState = (turn: Turn, state: RoomState, broadcast = true): Turn =>
  state === turn.state ? turn : { ...turn, state, broadcast: turn.broadcast || broadcast };

const withBroadcast = (turn: Turn): Turn => (turn.broadcast ? turn : { ...turn, broadcast: true });

const withSend = (turn: Turn, conn: TurnConnection, message: ServerMessage): Turn => ({
  ...turn,
  sends: [...turn.sends, { conn, message }],
});

const withNotices = (turn: Turn, messages: readonly ServerMessage[]): Turn =>
  messages.length === 0 ? turn : { ...turn, notices: [...turn.notices, ...messages] };

const noticeMessagesOf = (notices: readonly RoomNotice[] | undefined): ServerMessage[] =>
  (notices ?? []).map((notice): NoticeMessage => ({ type: "event", ...notice }));

const withNoticeResult = (turn: Turn, notices: readonly RoomNotice[] | undefined): Turn =>
  withNotices(turn, noticeMessagesOf(notices));

const checkRoomJump = (hillId: string, seed: number, inputs: string): JumpCheck => {
  const hill = challengeHill(hillId);
  return hill === null ? { ok: false, error: "badInputs" } : checkJump(hill, seed, inputs);
};

/** A computer jumper's jump, as the individual competition computes one: its landing, and points as rooms count them. */
const computerJump: RoomDeps["computerJump"] = (hillId, record, seed) => {
  const hill = challengeHill(hillId);
  if (hill === null) throw new Error("a computer jumper needs a hill the server knows");
  return cpuCompetitionJump(hill, record, seed, DEFAULT_COMPETITION_SETTINGS.rivalLanding, "centimetre").score;
};

export interface TurnOptions {
  /** The fresh code the list gave the room for a `newCode` message; null when it gave none. */
  readonly newCode?: string | null;
  /** True when the list has no room for a hidden room to become listed. */
  readonly listFull?: boolean;
  /** True when the list could not be asked for this message. */
  readonly listFailed?: boolean;
  /** The code the room must still have for a fresh code to be applied. */
  readonly expectedCode?: string;
}

interface TurnDepsOptions {
  readonly listFull?: boolean;
  readonly listFailed?: boolean;
  readonly expectedCode?: string;
  readonly activityAtMs?: number;
}

const roomDepsAt = (nowMs: number, draw: TurnHost["newSeed"], options: TurnDepsOptions = {}): RoomDeps => ({
  nowMs,
  newSeed: draw(),
  secretSeed: draw,
  revision: CHALLENGE_REVISION,
  checkJump: checkRoomJump,
  computerJump,
  hillIds: OWN_HILLS.map((hill) => hill.id),
  framesOf: (inputs) => decodeInputs(inputs)?.length ?? null,
  listFull: options.listFull === true,
  listFailed: options.listFailed === true,
  ...(options.expectedCode === undefined ? {} : { expectedCode: options.expectedCode }),
  activityAtMs: options.activityAtMs ?? 0,
});

/** Decides one event on a state without a turn, for a check before an asynchronous list operation. */
export const previewDecide = (state: RoomState, event: RoomEvent, nowMs: number, activityAtMs: number) =>
  decide(
    state,
    event,
    roomDepsAt(nowMs, () => 0, { activityAtMs }),
  );

const decideTurn = (
  turn: Turn,
  event: RoomEvent,
  host: TurnHost,
  listFull = false,
  activityAtMs = chatActivityOf(turn.conns),
): Turn => {
  const result = decide(turn.state, event, roomDepsAt(turn.nowMs, host.newSeed, { listFull, activityAtMs }));
  return withNoticeResult(withState(turn, result.state), result.notices);
};

function disconnectIfAlone(
  turn: Turn,
  player: string,
  host: TurnHost,
  activityAtMs: number,
  lostAt: number | undefined,
): Turn {
  if (hasOpenSocket(turn, player)) return turn;
  const event: RoomEvent =
    lostAt === undefined ? { type: "disconnect", player } : { type: "disconnect", player, lostAtMs: lostAt };
  return decideTurn(turn, event, host, false, activityAtMs);
}

export function endConnectionTurn(
  turn: Turn,
  ws: WebSocket,
  host: TurnHost,
  close?: SocketClose,
  lostAt?: number,
): Turn {
  const conn = connectionOf(turn, ws);
  if (conn === null || conn.ended) return turn;
  // The chat time of the ending connection still counts here, so its end alone never ends the room of the others.
  const activityAtMs = chatActivityOf(turn.conns);
  const ended = endConnection(conn);
  let next = withConnection(turn, close === undefined ? ended.conn : withClose(ended.conn, close));
  if (ended.player !== null) next = disconnectIfAlone(next, ended.player, host, activityAtMs, lostAt);
  return next;
}

export function reconcileTurn(turn: Turn, host: TurnHost): Turn {
  const present = new Set(turn.conns.map((conn) => openPlayer(conn)).filter((id): id is string => id !== null));
  let next = turn;
  for (const player of turn.state.players) {
    if (player.connected && !present.has(player.id))
      next = decideTurn(next, { type: "disconnect", player: player.id }, host);
  }
  return next;
}

function applyHello(
  turn: Turn,
  ws: WebSocket,
  outcome: Extract<ReturnType<typeof acceptArrival>, { kind: "event" }>,
  host: TurnHost,
): Turn {
  const event = outcome.event;
  if (event.type !== "hello") return turn;
  const wasPlayer = turn.state.players.some((player) => player.id === event.player);
  const result = decide(
    turn.state,
    event,
    roomDepsAt(turn.nowMs, host.newSeed, { activityAtMs: chatActivityOf(turn.conns) }),
  );
  let next = withNoticeResult(withState(turn, result.state, false), result.notices);
  const conn = connectionOf(next, ws);
  if (conn === null) return next;
  if (result.refused !== null) {
    next = withConnection(next, withSession(conn, { ...outcome.state, player: null, hello: false }));
    next = withSend(next, conn, { type: "refused", reason: result.refused });
    return endConnectionTurn(next, ws, host, { code: ROOM_CLOSE_CODES.refused, reason: "refused" });
  }
  const replaced = next.conns.filter((other) => other.ws !== ws && openPlayer(other) === event.player);
  const chatAtMs = chatActivityOf(replaced) || null;
  next = withConnection(next, withSession(conn, { ...outcome.state, chatAtMs }));
  for (const other of replaced) {
    next = endConnectionTurn(next, other.ws, host, { code: ROOM_CLOSE_CODES.replaced, reason: "replaced" });
  }
  const joined = connectionOf(next, ws);
  if (joined !== null && wasPlayer) {
    for (const line of host.chat.history()) next = withSend(next, joined, line);
  }
  return withBroadcast(next);
}

function closeTargetConnections(turn: Turn, targetId: string, reason: "removed" | "banned", host: TurnHost): Turn {
  let next = turn;
  const code = reason === "removed" ? ROOM_CLOSE_CODES.removed : ROOM_CLOSE_CODES.banned;
  for (const original of turn.conns) {
    const conn = connectionOf(next, original.ws);
    if (conn === null || conn.ended || !conn.open || conn.session?.player !== targetId) continue;
    next = withSend(next, conn, { type: "refused", reason });
    next = endConnectionTurn(next, conn.ws, host, { code, reason });
  }
  return next;
}

function acceptedChat(
  host: TurnHost,
  event: Extract<RoomEvent, { type: "chat" }>,
  content: ChatContent,
  refused: RoomRefusal | null,
  nowMs: number,
): { refused: RoomRefusal | null; line: ChatLineMessage | null } {
  if (refused !== null) return { refused, line: null };
  const line = host.chat.accept(event.player, content, nowMs);
  return line === null ? { refused: "chatTooFast", line: null } : { refused, line };
}

function applyJoined(
  turn: Turn,
  ws: WebSocket,
  outcome: Extract<ReturnType<typeof acceptArrival>, { kind: "event" }>,
  host: TurnHost,
  options: TurnOptions,
): { turn: Turn; roundStarted: boolean } {
  const event = outcome.event;
  if (event.type === "hello") return { turn, roundStarted: false };
  const target =
    event.type === "remove" || event.type === "ban"
      ? (turn.state.players.find((player) => player.shortId === event.id)?.id ?? null)
      : null;
  const result = decide(
    turn.state,
    event,
    roomDepsAt(turn.nowMs, host.newSeed, {
      listFull: options.listFull === true,
      listFailed: options.listFailed === true,
      ...(options.expectedCode === undefined ? {} : { expectedCode: options.expectedCode }),
      activityAtMs: chatActivityOf(turn.conns),
    }),
  );
  const accepted =
    event.type === "chat" && result.chat !== undefined
      ? acceptedChat(host, event, result.chat, result.refused, turn.nowMs)
      : { refused: result.refused, line: null };
  const refused = accepted.refused;
  const chatLine = accepted.line;
  let next = turn;
  let session = outcome.state;
  const current = connectionOf(next, ws);
  if (current === null) return { turn: next, roundStarted: false };
  if (refused !== null) {
    next = withConnection(next, withSession(current, session));
    next = withSend(next, current, { type: "refused", reason: refused });
    if (result.state !== next.state) next = withState(next, result.state);
    next = withNoticeResult(next, result.notices);
    return { turn: next, roundStarted: false };
  }
  if (isLobbyChange(next.state, event, result.state)) {
    const counted = lobbyChange(session, next.nowMs);
    if (counted === null) {
      next = withConnection(next, withSession(current, session));
      next = endConnectionTurn(next, ws, host, { code: ROOM_CLOSE_CODES.renew, reason: "renew" });
      return { turn: next, roundStarted: false };
    }
    session = counted;
  }
  if (event.type === "phase") {
    session = { ...session, phase: event.phase, phaseRound: event.round };
    if (event.phase !== event.from) next = withBroadcast(next);
  }
  if (chatLine !== null) session = { ...session, chatAtMs: turn.nowMs };
  const conn = connectionOf(next, ws) ?? current;
  next = withConnection(next, withSession(conn, session));
  if (event.type === "rematch") next = withoutPhases(next);
  if (event.type === "chatOn" && !result.state.chatOn) host.chat.drop();
  if (event.type === "ban" && target !== null) host.chat.dropOf(target);
  if (result.state !== next.state) next = withState(next, result.state);
  next = withNoticeResult(next, result.notices);
  if (chatLine !== null) next = withNotices(next, [chatLine]);
  if (event.type === "leave") next = endConnectionTurn(next, ws, host, { code: 1000, reason: "left" });
  if (target !== null) {
    next = closeTargetConnections(next, target, event.type === "ban" ? "banned" : "removed", host);
  }
  return { turn: next, roundStarted: event.type === "start" && result.state.phase === "round" };
}

export function onMessageTurn(
  turn: Turn,
  ws: WebSocket,
  arrival: Arrival,
  host: TurnHost,
  options: TurnOptions = {},
): { turn: Turn; roundStarted: boolean } {
  const conn = connectionOf(turn, ws);
  if (conn === null || !conn.open || conn.ended || conn.session === null) {
    if (conn !== null && conn.open && !conn.ended) {
      return { turn: endConnectionTurn(turn, ws, host, { code: ROOM_CLOSE_CODES.badMessage }), roundStarted: false };
    }
    return { turn, roundStarted: false };
  }
  const outcome = acceptArrival(conn.session, arrival, turn.nowMs, options.newCode ?? "");
  if (outcome.kind === "close") {
    let next = withConnection(turn, withSession(conn, outcome.state));
    next = endConnectionTurn(next, ws, host, { code: outcome.code });
    return { turn: next, roundStarted: false };
  }
  if (outcome.event.type === "hello") return { turn: applyHello(turn, ws, outcome, host), roundStarted: false };
  return applyJoined(turn, ws, outcome, host, options);
}

const validCloseCode = (code: number): boolean =>
  code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code);

export function onCloseTurn(turn: Turn, ws: WebSocket, code: number, reason: string, host: TurnHost): Turn {
  const reply: SocketClose = validCloseCode(code) ? { code, reason } : { code: null };
  const conn = connectionOf(turn, ws);
  if (conn === null) return turn;
  if (!conn.ended) return endConnectionTurn(turn, ws, host, reply);
  if (conn.close === null) return withConnection(turn, withClose(conn, reply));
  return turn;
}

export function onAlarmTurn(turn: Turn, host: TurnHost): Turn {
  let next = turn;
  const checkLost =
    turn.state.phase === "round" && turn.state.lossCheckAtMs !== null && turn.nowMs >= turn.state.lossCheckAtMs;
  for (const original of turn.conns) {
    const conn = connectionOf(next, original.ws);
    if (conn === null || !conn.open || conn.ended || conn.session === null) continue;
    if (conn.session.player === null) {
      if (helloOverdue(conn.session, next.nowMs)) {
        next = endConnectionTurn(next, conn.ws, host, { code: ROOM_CLOSE_CODES.noHello, reason: "no hello" });
      }
      continue;
    }
    if (!checkLost) continue;
    const lastPing = host.lastPingMs(conn.ws);
    if (!isConnectionLost(lastPing, conn.session.openedAtMs, next.nowMs)) continue;
    const lostAt = lostAtMs(lastPing, conn.session.openedAtMs);
    next = endConnectionTurn(next, conn.ws, host, { code: ROOM_CLOSE_CODES.lost, reason: "lost" }, lostAt);
  }
  return decideTurn(next, { type: "tick" }, host);
}

/**
 * The connection through which a room renews its rows after a turn: the handled one while it lasts. A round can also
 * end with none, when the handled one ended with it (the last awaited player left) or after an alarm that the computer
 * jumpers' jumps ring; then another open player stands in. Null otherwise.
 */
export function renewalSocket({ stored, state, conns }: Turn, handled: WebSocket | null): WebSocket | null {
  const live = conns.filter((one) => one.open && !one.ended);
  if (live.some((one) => one.ws === handled)) return handled;
  if (stored.phase !== "round" || state.phase === "round") return null;
  if (handled === null && stored.computers.length === 0) return null;
  return live.find((one) => typeof one.session?.player === "string")?.ws ?? null;
}

/** Whether a connection is still open in the host, for the turn to see. */
export const isSocketOpen = (ws: WebSocket): boolean => ws.readyState === WS_OPEN;
