import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { field } from "../game/field";
import {
  parseClientMessage,
  type AccessMessage,
  type BanMessage,
  type ChatMessage,
  type ChatOnMessage,
  type ClientMessage,
  type ComputersMessage,
  type HandOverMessage,
  type HelloMessage,
  type JumpMessage,
  type LeaveMessage,
  type NewCodeMessage,
  type PhaseMessage,
  type PlacesMessage,
  type ReadyMessage,
  type RematchMessage,
  type RemoveMessage,
  type SettingsMessage,
  type SilenceMessage,
  type StartMessage,
  type UnbanMessage,
  type UnsilenceMessage,
} from "../multiplayer/room-protocol";
import type { RoomEvent, RoomState } from "../multiplayer/room";
import { isRoomId, ROOM } from "../multiplayer/room-rules";

/** How long a new connection has to send its hello. */
export const HELLO_DEADLINE_MS = 10_000;
/**
 * The window in which a connection may send at most MAX_MESSAGES_IN_WINDOW messages.
 * @internal Exported for tests; the room server uses it in this module.
 */
export const MESSAGE_WINDOW_MS = 10_000;
/** @internal Exported for tests; the room server uses it in this module. */
export const MAX_MESSAGES_IN_WINDOW = 20;
/**
 * The size of a jump message and room for the rest of the JSON around it.
 * @internal Exported for tests; the room server uses it in this module.
 */
export const MAX_MESSAGE_BYTES = MAX_INPUTS_CHARS + 1000;

/** The text the game sends every 10 s, and the auto-response that answers it without waking the object. */
export const PING_TEXT = "ping";
export const PING_RESPONSE = "pong";
/** When a connection in a running round has sent no ping for this long, the alarm counts it as lost. */
const LOST_PING_MS = 25_000;

/** Close codes of the room server, each naming why the connection ended. */
export const ROOM_CLOSE_CODES = {
  replaced: 4001,
  noHello: 4002,
  tooLarge: 4003,
  tooMany: 4004,
  badMessage: 4005,
  refused: 4006,
  lost: 4007,
  ended: 4008,
  lobby: 4009,
  renew: 4010,
  removed: 4011,
  banned: 4012,
} as const;

/** A flight phase of one player, kept in the connection and not in the stored room. */
type PlayerPhase = "gate" | "flying";

/** What a connection keeps in its WebSocket attachment between events: plain JSON, without the key. */
export interface ConnectionState {
  /** The SHA-256 hash of the player's key, once hello was accepted; null before. */
  player: string | null;
  openedAtMs: number;
  /** Times of the latest messages, inside the window. */
  messages: readonly number[];
  /** The player's flight phase in its round, kept out of the room's stored row. */
  phase: PlayerPhase | null;
  /** The round the connection reported its flight phase in; null before one. */
  phaseRound: number | null;
  /** Times of the latest changes of the lobby this connection made, inside the window. */
  lobbyChanges: readonly number[];
  /** Whether this connection has had an accepted hello (it may be closing with the player cleared). */
  hello: boolean;
  /** Keyed hash of the network this connection came from, never the address; null before the room hashes it. */
  network: string | null;
  /** The code or the list id this connection came by; checked again when a new player says hello. */
  cameBy: string | null;
  /** When this connection last sent a chat line; null before the first one. */
  chatAtMs: number | null;
}

export type SessionOutcome =
  | { kind: "event"; state: ConnectionState; event: RoomEvent }
  | { kind: "close"; state: ConnectionState; code: number };

/** The attachment of a connection just accepted. */
export const openSession = (
  openedAtMs: number,
  network: string | null = null,
  cameBy: string | null = null,
): ConnectionState => ({
  player: null,
  openedAtMs,
  messages: [],
  phase: null,
  phaseRound: null,
  lobbyChanges: [],
  hello: false,
  network,
  cameBy,
  chatAtMs: null,
});

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const isPlayerPhase = (v: unknown): v is PlayerPhase => v === "gate" || v === "flying";

function numbersOf(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  const times: number[] = [];
  for (const at of v) {
    if (!isFiniteNumber(at)) return null;
    times.push(at);
  }
  return times;
}

/** Reads the attachment of a connection; null for anything that is not one this server wrote. */
export function readSession(value: unknown): ConnectionState | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const player = field(value, "player");
  const openedAtMs = field(value, "openedAtMs");
  const messages = numbersOf(field(value, "messages"));
  const phaseValue = field(value, "phase");
  const roundValue = field(value, "phaseRound");
  const lobbyValue = field(value, "lobbyChanges");
  const helloValue = field(value, "hello");
  const networkValue = field(value, "network");
  const phase = phaseValue ?? null;
  const phaseRound = roundValue ?? null;
  const lobbyChanges = lobbyValue === undefined ? [] : numbersOf(lobbyValue);
  const hello = helloValue === undefined ? typeof player === "string" : helloValue === true;
  const network = networkValue ?? null;
  const cameBy = field(value, "cameBy") ?? null;
  const chatValue = field(value, "chatAtMs");
  const chatAtMs = chatValue ?? null;
  if (!(player === null || typeof player === "string") || !isFiniteNumber(openedAtMs) || messages === null) {
    return null;
  }
  if (helloValue !== undefined && typeof helloValue !== "boolean") return null;
  if (network !== null && typeof network !== "string") return null;
  if (cameBy !== null && typeof cameBy !== "string") return null;
  if (chatAtMs !== null && !isFiniteNumber(chatAtMs)) return null;
  if (phase !== null && !isPlayerPhase(phase)) return null;
  if (phaseRound !== null && !isFiniteNumber(phaseRound)) return null;
  if (lobbyChanges === null) return null;
  return { player, openedAtMs, messages, phase, phaseRound, lobbyChanges, hello, network, cameBy, chatAtMs };
}

/** Whether a connection has been silent for too long in a running round: its last ping (or its start) is old. */
export function isConnectionLost(lastPingMs: number | null, openedAtMs: number, nowMs: number): boolean {
  return nowMs - (lastPingMs ?? openedAtMs) > LOST_PING_MS;
}

/** When a silent connection is counted lost, from its last ping (or its start). */
export const lostAtMs = (lastPingMs: number | null, openedAtMs: number): number =>
  (lastPingMs ?? openedAtMs) + LOST_PING_MS;

/** The phase a connection of `round` reported, or null when it has reported none for that round. */
export const phaseOfSession = (session: ConnectionState, round: number): PlayerPhase | null =>
  session.phaseRound === round ? session.phase : null;

/** Clears who the connection belonged to when it ends. */
export const closeSession = (session: ConnectionState): ConnectionState => ({
  ...session,
  player: null,
  phase: null,
  phaseRound: null,
  lobbyChanges: [],
  network: null,
  chatAtMs: null,
});

/** Whether the connection has not yet sent too many messages in the window. */
export const withinMessageLimit = (session: ConnectionState, nowMs: number): boolean =>
  session.messages.filter((at) => nowMs - at < MESSAGE_WINDOW_MS).length < MAX_MESSAGES_IN_WINDOW;

/** Whether the connection may change the lobby once more now, and its new state with the change counted. */
export function lobbyChange(session: ConnectionState, nowMs: number): ConnectionState | null {
  const recent = session.lobbyChanges.filter((at) => nowMs - at < ROOM.LOBBY_CHANGE_WINDOW_MS);
  if (recent.length >= ROOM.LOBBY_CHANGE_LIMIT) return null;
  return { ...session, lobbyChanges: [...recent, nowMs] };
}

/** A socket of a room as the connection limit sees it. */
export interface SocketState {
  readonly open: boolean;
  readonly session: ConnectionState | null;
}

/** Whether the connection came by a code the room no longer has. */
export const cameByOldCode = (cameBy: string | null, code: string): boolean =>
  cameBy !== null && !isRoomId(cameBy) && cameBy !== code;

/** Whether the connection is past its time to say hello. */
export const helloOverdue = (session: ConnectionState, nowMs: number): boolean =>
  session.player === null && nowMs - session.openedAtMs > HELLO_DEADLINE_MS;

const saidHello = (session: ConnectionState | null): boolean =>
  session !== null && (session.hello || session.player !== null);

/**
 * Whether one more socket may be accepted into the room. Sockets that wait by an old code have a small limit of
 * their own, on top of the one all others share, so they never take the places of those who know the code or the
 * list id of today.
 */
export function canAcceptConnection(
  sockets: readonly SocketState[],
  room: Pick<RoomState, "places" | "code">,
  cameBy: string | null,
): boolean {
  const old = cameByOldCode(cameBy, room.code);
  const open = sockets.filter((socket) => socket.open);
  const closing = sockets.length - open.length;
  if (closing >= (old ? ROOM.MAX_CLOSING_SOCKETS / 2 : ROOM.MAX_CLOSING_SOCKETS)) return false;
  const waiting = open.filter(({ session }) => !saidHello(session));
  const waitingByOld = waiting.filter(({ session }) => cameByOldCode(session?.cameBy ?? null, room.code)).length;
  if (old) return waitingByOld < ROOM.MAX_OLD_CODE_SOCKETS;
  return open.length - waitingByOld < ROOM.MAX_SOCKETS && waiting.length - waitingByOld < room.places;
}

const messageBytes = (message: string | ArrayBuffer): number =>
  typeof message === "string" ? new TextEncoder().encode(message).byteLength : message.byteLength;

type JoinedMessage =
  | ReadyMessage
  | SettingsMessage
  | StartMessage
  | PhaseMessage
  | JumpMessage
  | RematchMessage
  | LeaveMessage
  | AccessMessage
  | NewCodeMessage
  | RemoveMessage
  | BanMessage
  | UnbanMessage
  | ChatMessage
  | ChatOnMessage
  | SilenceMessage
  | UnsilenceMessage
  | HandOverMessage
  | PlacesMessage
  | ComputersMessage;

/** What arrived on a connection after its JSON was read, with a hello's key hashed once that is done. */
export type Arrival =
  | { kind: "tooLarge" }
  | { kind: "badMessage" }
  | { kind: "hello"; hello: HelloMessage; player: string }
  | { kind: "message"; message: JoinedMessage };

/** What arrived on a connection after its JSON was read, before a hello's key is hashed. */
export type ParsedArrival =
  | { kind: "tooLarge" }
  | { kind: "badMessage" }
  | { kind: "hello"; hello: HelloMessage }
  | { kind: "message"; message: JoinedMessage };

/** Reads what arrived on a connection, synchronously; a hello's key is hashed by the caller before it is handled. */
export function readArrival(message: string | ArrayBuffer): ParsedArrival {
  if (messageBytes(message) > MAX_MESSAGE_BYTES) return { kind: "tooLarge" };
  if (typeof message !== "string") return { kind: "badMessage" };
  let parsed: ClientMessage | null = null;
  try {
    parsed = parseClientMessage(JSON.parse(message) as unknown);
  } catch {
    return { kind: "badMessage" };
  }
  if (parsed === null) return { kind: "badMessage" };
  if (parsed.type === "hello") return { kind: "hello", hello: parsed };
  return { kind: "message", message: parsed };
}

const helloEventOf = (
  player: string,
  hello: HelloMessage,
  network: string | null,
  cameBy: string | null,
): RoomEvent => ({
  type: "hello",
  player,
  name: hello.name,
  revision: hello.revision,
  protocol: hello.protocol,
  ...(network === null ? {} : { network }),
  ...(cameBy === null ? {} : { cameBy }),
});

function roomEventOf(message: JoinedMessage, player: string, from: PlayerPhase, newCode: string): RoomEvent {
  switch (message.type) {
    case "ready":
      return { type: "ready", player, ready: message.ready };
    case "settings":
      return { type: "settings", player, hillIds: message.hillIds, doubleCup: message.doubleCup };
    case "start":
      return { type: "start", player };
    case "phase":
      return { type: "phase", player, phase: message.phase, round: message.round, from };
    case "jump":
      return { type: "jump", player, round: message.round, inputs: message.inputs };
    case "rematch":
      return { type: "rematch", player };
    case "leave":
      return { type: "leave", player };
    case "access":
      return { type: "access", player, access: message.access };
    case "newCode":
      return { type: "newCode", player, code: newCode };
    case "remove":
      return { type: "remove", player, id: message.id };
    case "ban":
      return { type: "ban", player, id: message.id, network: message.network };
    case "unban":
      return { type: "unban", player, id: message.id };
    case "chat":
      return { type: "chat", player, text: message.text };
    case "chatOn":
      return { type: "chatOn", player, on: message.on };
    case "silence":
      return { type: "silence", player, id: message.id };
    case "unsilence":
      return { type: "unsilence", player, id: message.id };
    case "handOver":
      return { type: "handOver", player, id: message.id };
    case "places":
      return { type: "places", player, places: message.places };
    case "computers":
      return { type: "computers", player, level: message.level };
    default:
      throw new Error("unknown message type");
  }
}

/**
 * Applies one arrival to a connection without touching the room: message count, hello deadline and parsing. A hello
 * puts the player into the returned state, which the host writes to the attachment only when the room accepts it.
 */
export function acceptArrival(session: ConnectionState, arrival: Arrival, nowMs: number, newCode = ""): SessionOutcome {
  const recent = session.messages.filter((at) => nowMs - at < MESSAGE_WINDOW_MS);
  const counted: ConnectionState = { ...session, messages: [...recent, nowMs] };
  if (arrival.kind === "tooLarge") {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.tooLarge };
  }
  if (recent.length >= MAX_MESSAGES_IN_WINDOW) {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.tooMany };
  }
  if (arrival.kind === "badMessage") {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.badMessage };
  }
  if (session.player === null) {
    if (nowMs - session.openedAtMs > HELLO_DEADLINE_MS) {
      return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.noHello };
    }
    if (arrival.kind !== "hello") {
      return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.noHello };
    }
    return {
      kind: "event",
      state: { ...counted, player: arrival.player, hello: true },
      event: helloEventOf(arrival.player, arrival.hello, session.network, session.cameBy),
    };
  }
  if (arrival.kind === "hello") {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.badMessage };
  }
  const from = arrival.message.type === "phase" ? (phaseOfSession(session, arrival.message.round) ?? "gate") : "gate";
  return { kind: "event", state: counted, event: roomEventOf(arrival.message, session.player, from, newCode) };
}
