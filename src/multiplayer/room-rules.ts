import { JUMP_CLOCK_ALLOWANCE_MS, JUMP_FRAMES_PER_SECOND } from "../challenge/jump-time";

/** The limits of a room of players jumping together, and the code that names it. */
export const ROOM = {
  MAX_PLAYERS: 8,
  ROUND_COUNT: 2,
  ROUND_MS: 90_000,
  IDLE_ROOM_MS: 30 * 60_000,
  CODE_CHARS: 5,
  /** Capital letters and digits without 0, O, 1, I, L, 5, S, 8, B and 2, which look alike. */
  CODE_ALPHABET: "34679ACDEFGHJKMNPQRTUVWXY",
  /** How long a player lost in the lobby may keep a place another player wants. */
  LOBBY_DISCONNECT_MS: 60_000,
  /** How long a disconnected jumper may hold up the rest of the round. */
  ROUND_DISCONNECT_MS: 15_000,
  /** The allowance for clocks and slow devices that the daily challenge gives a jump. */
  CLOCK_ALLOWANCE_MS: JUMP_CLOCK_ALLOWANCE_MS,
  FRAMES_PER_SECOND: JUMP_FRAMES_PER_SECOND,
  /** The protocol between the game and the room server. */
  PROTOCOL: 1,
  SCHEMA_VERSION: 1,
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
