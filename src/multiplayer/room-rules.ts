import { JUMP_FRAMES_PER_SECOND } from "../challenge/jump-time";

/** The length of a UTC day, in milliseconds. */
const DAY_MS = 86_400_000;

/** The UTC day number of a time. */
export const utcDayOf = (nowMs: number): number => Math.floor(nowMs / DAY_MS);

/** How long after the first failed deletion the retry waits, and the longest it waits. */
const DELETE_RETRY_MS = 60_000;
const DELETE_RETRY_MAX_MS = 6 * 60 * 60_000;

/** The wait after the given number of failed deletions: 1 minute, then twice as long, at most 6 hours. */
export function deleteRetryMs(failures: number): number {
  const doublings = Math.max(0, Math.min(failures - 1, 20));
  return Math.min(DELETE_RETRY_MS * 2 ** doublings, DELETE_RETRY_MAX_MS);
}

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
  /** How often a running round looks for lost connections, in milliseconds. */
  LOSS_CHECK_MS: 12_000,
  /** The most room rows all networks together may be granted in a UTC day. */
  MAX_ROWS_PER_DAY: 50_000,
  /** The most room rows one network may be granted in a UTC day. */
  MAX_NETWORK_ROWS_PER_DAY: 10_000,
  /** Rows granted for making one room, covering its creation and deletion. */
  MAKE_ROOM_ROWS: 12,
  /** A join tops up a room whose grant is of an earlier day or has less than this left. */
  LOW_ROWS: 90,
  /** Rows a join grants to a room that is low. */
  TOP_UP_ROWS: 150,
  /** The most rows a round at its worst writes, not counting the deletion of the room. */
  ROUND_WORST_ROWS: 80,
  /** Rows kept back from every grant for deleting the room's row and alarm. */
  DELETE_ROWS: 2,
  FRAMES_PER_SECOND: JUMP_FRAMES_PER_SECOND,
  /** The protocol between the game and the room server. */
  PROTOCOL: 1,
  SCHEMA_VERSION: 3,
} as const;

/** How many different values a 32-bit draw has. */
const UINT32_VALUES = 2 ** 32;

/** An integer from 0 to `below` - 1, each as likely as the others: draws past the last full multiple are drawn again. */
export function evenBelow(drawUint32: () => number, below: number): number {
  const limit = UINT32_VALUES - (UINT32_VALUES % below);
  let drawn = drawUint32();
  while (drawn >= limit) drawn = drawUint32();
  return drawn % below;
}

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
