import { JUMP_FRAMES_PER_SECOND } from "../challenge/jump-time";

/** The limits of a room of players jumping together, and the code that names it. */
export const ROOM = {
  MAX_PLAYERS: 8,
  ROUND_COUNT: 2,
  ROUND_MS: 90_000,
  IDLE_ROOM_MS: 30 * 60_000,
  CODE_CHARS: 6,
  /** Capital letters and digits without 0, O, 1, I, L, 5, S, 8, B and 2, which look alike. */
  CODE_ALPHABET: "34679ACDEFGHJKMNPQRTUVWXY",
  /** How long a player lost in the lobby may keep a place another player wants. */
  LOBBY_DISCONNECT_MS: 60_000,
  /** How long a disconnected jumper may hold up the rest of the round. */
  ROUND_DISCONNECT_MS: 15_000,
  /** The most connection state changes an event may renew the room's activity in. */
  ACTIVITY_RENEW_MS: 60_000,
  /** How many changes of the lobby one connection may make in its window before it is closed. */
  LOBBY_CHANGE_LIMIT: 30,
  LOBBY_CHANGE_WINDOW_MS: 60_000,
  /** How many open sockets one room may hold at once: twice its places. */
  MAX_SOCKETS: 16,
  /** How many closing sockets one room may keep around before refusing more. */
  MAX_CLOSING_SOCKETS: 64,
  /** The most room rows all networks together may be granted in a UTC day. */
  MAX_ROWS_PER_DAY: 50_000,
  /** The most room rows one network may be granted in a UTC day. */
  MAX_NETWORK_ROWS_PER_DAY: 10_000,
  /** Rows granted for making one room, covering its creation and deletion. */
  MAKE_ROOM_ROWS: 12,
  /** Rows one connection may spend on its events before it must reconnect and take a new grant. */
  CONNECTION_ROWS: 44,
  /** Rows kept back from a connection's grant for accepting it and for ending it. */
  CONNECTION_END_ROWS: 3,
  /** Alarms a round can need, charged when the round starts. */
  ROUND_ALARMS: 8,
  FRAMES_PER_SECOND: JUMP_FRAMES_PER_SECOND,
  /** The protocol between the game and the room server. */
  PROTOCOL: 1,
  SCHEMA_VERSION: 2,
} as const;

/** A room code drawn from `random`, each character below the alphabet size. */
export function roomCode(random: (below: number) => number): string {
  return Array.from({ length: ROOM.CODE_CHARS }, () =>
    ROOM.CODE_ALPHABET.charAt(random(ROOM.CODE_ALPHABET.length)),
  ).join("");
}

/**
 * A room code as it was typed, in capitals and without spaces or hyphens; null for a text that names no room.
 * Small letters are accepted.
 */
export function readRoomCode(typed: unknown): string | null {
  if (typeof typed !== "string") return null;
  const normal = typed.replaceAll(/[\s-]+/g, "").toUpperCase();
  if (normal.length !== ROOM.CODE_CHARS) return null;
  return Array.from(normal).every((ch) => ROOM.CODE_ALPHABET.includes(ch)) ? normal : null;
}
