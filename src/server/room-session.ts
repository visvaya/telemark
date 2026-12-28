import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { field } from "../game/field";
import {
  parseClientMessage,
  type ClientMessage,
  type HelloMessage,
  type JumpMessage,
  type LeaveMessage,
  type PhaseMessage,
  type ReadyMessage,
  type RematchMessage,
  type SettingsMessage,
  type StartMessage,
} from "../multiplayer/room-protocol";
import type { RoomEvent } from "../multiplayer/room";
import { hashPlayerKey } from "./http";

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
/** How often the object wakes while a round runs, so a silent loss is noticed before the round's deadline. */
export const ROUND_WAKE_MS = 25_000;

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
} as const;

/** What a connection keeps in its WebSocket attachment between events: plain JSON, without the key. */
export interface ConnectionState {
  /** The SHA-256 hash of the player's key, once hello was read; null before. */
  player: string | null;
  openedAtMs: number;
  /** Times of the latest messages, inside the window. */
  messages: readonly number[];
}

export type SessionOutcome =
  | { kind: "event"; state: ConnectionState; event: RoomEvent }
  | { kind: "close"; state: ConnectionState; code: number };

/** The attachment of a connection just accepted. */
export const openSession = (openedAtMs: number): ConnectionState => ({
  player: null,
  openedAtMs,
  messages: [],
});

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Reads the attachment of a connection; null for anything that is not one this server wrote. */
export function readSession(value: unknown): ConnectionState | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const player = field(value, "player");
  const openedAtMs = field(value, "openedAtMs");
  const messages = field(value, "messages");
  if (!(player === null || typeof player === "string") || !isFiniteNumber(openedAtMs) || !Array.isArray(messages)) {
    return null;
  }
  const times: number[] = [];
  for (const at of messages) {
    if (!isFiniteNumber(at)) return null;
    times.push(at);
  }
  return { player, openedAtMs, messages: times };
}

/** The player's hash in the attachment of a connection, or null before hello. */
export const playerOfSession = (value: unknown): string | null => readSession(value)?.player ?? null;

/** Whether a connection has been silent for too long in a running round: its last ping (or its start) is old. */
export function isConnectionLost(lastPingMs: number | null, openedAtMs: number, nowMs: number): boolean {
  return nowMs - (lastPingMs ?? openedAtMs) > LOST_PING_MS;
}

const messageBytes = (message: string | ArrayBuffer): number =>
  typeof message === "string" ? new TextEncoder().encode(message).byteLength : message.byteLength;

function clientMessageOf(message: string | ArrayBuffer): ClientMessage | null {
  if (typeof message !== "string") return null;
  try {
    return parseClientMessage(JSON.parse(message) as unknown);
  } catch {
    return null;
  }
}

const helloEventOf = (player: string, hello: HelloMessage): RoomEvent => ({
  type: "hello",
  player,
  name: hello.name,
  revision: hello.revision,
  protocol: hello.protocol,
});

type JoinedMessage =
  | ReadyMessage
  | SettingsMessage
  | StartMessage
  | PhaseMessage
  | JumpMessage
  | RematchMessage
  | LeaveMessage;

function roomEventOf(message: JoinedMessage, player: string): RoomEvent {
  switch (message.type) {
    case "ready":
      return { type: "ready", player, ready: message.ready };
    case "settings":
      return { type: "settings", player, hillId: message.hillId };
    case "start":
      return { type: "start", player };
    case "phase":
      return { type: "phase", player, phase: message.phase, round: message.round };
    case "jump":
      return { type: "jump", player, round: message.round, inputs: message.inputs };
    case "rematch":
      return { type: "rematch", player };
    case "leave":
      return { type: "leave", player };
    default:
      throw new Error("unknown message type");
  }
}

/**
 * Reads one message of a connection. The key of a hello is hashed at once and never kept; a message over the size
 * of a jump, more than 20 in 10 s, a first message that is not hello within 10 s, or a message that cannot be read
 * closes the connection with a code of its own.
 */
export async function receiveMessage(
  session: ConnectionState,
  message: string | ArrayBuffer,
  nowMs: number,
): Promise<SessionOutcome> {
  const recent = session.messages.filter((at) => nowMs - at < MESSAGE_WINDOW_MS);
  const counted: ConnectionState = { ...session, messages: [...recent, nowMs] };
  if (messageBytes(message) > MAX_MESSAGE_BYTES) {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.tooLarge };
  }
  if (recent.length >= MAX_MESSAGES_IN_WINDOW) {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.tooMany };
  }
  const parsed = clientMessageOf(message);
  if (session.player === null) {
    if (nowMs - session.openedAtMs > HELLO_DEADLINE_MS) {
      return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.noHello };
    }
    if (parsed === null) return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.badMessage };
    if (parsed.type !== "hello") return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.noHello };
    const player = await hashPlayerKey(parsed.key);
    return {
      kind: "event",
      state: { ...counted, player },
      event: helloEventOf(player, parsed),
    };
  }
  if (parsed === null || parsed.type === "hello") {
    return { kind: "close", state: counted, code: ROOM_CLOSE_CODES.badMessage };
  }
  return { kind: "event", state: counted, event: roomEventOf(parsed, session.player) };
}
