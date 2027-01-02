import { JUMP_FRAMES_PER_SECOND } from "../challenge/jump-time";

/** The last moment a jump of a room may start, from the end of its round. */
export const lastJumpStartMs = (roundEndsAtMs: number): number => roundEndsAtMs - ROOM.JUMP_ROOM_MS;

/** The length of a UTC day, in milliseconds. */
const DAY_MS = 86_400_000;

/** Who may find a room: only by its code, in the list and joined by its code, or in the list and joined by anyone. */
export const ROOM_ACCESS = ["hidden", "closed", "open"] as const;
export type RoomAccess = (typeof ROOM_ACCESS)[number];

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
  /** The most players a room may hold, however many places its maker asked for. */
  MAX_PLAYERS: 16,
  /** The fewest places a room may have. */
  MIN_PLACES: 2,
  /** How many places a new room has unless its maker chooses otherwise. */
  DEFAULT_PLACES: 8,
  /** The rounds on each hill. */
  ROUND_COUNT: 2,
  ROUND_MS: 90_000,
  /** When the first computer jumper of a round jumps, after its start, while a person still holds the round up. */
  COMPUTER_FIRST_MS: 10_000,
  /** How long after one computer jumper the next one jumps, while a person still holds the round up. */
  COMPUTER_GAP_MS: 2000,
  /** The time kept for a whole jump and its sending, before the end of the round. */
  JUMP_ROOM_MS: 28_000,
  IDLE_ROOM_MS: 30 * 60_000,
  /** A lost leader's place is kept this long before the next connected player leads. */
  LEADER_TAKEOVER_MS: 30_000,
  /** A leader who lost the connection may take the lead back for this long after the loss. */
  LEADER_RECLAIM_MS: 5 * 60_000,
  /** Between the rounds the next one starts by itself after this long without the leader's act. */
  NEXT_ROUND_MS: 60_000,
  /** In the lobby and after the end, ready others wait this long for an idle leader before taking the lead. */
  LEADER_PASS_MS: 60_000,
  /** After a hill nobody jumped, the others wait this long for an idle leader, ready or not. */
  LEADER_IDLE_BREAK_MS: 5 * 60_000,
  /** A leader ticking hills is told to the room at most this often, well within the time above. */
  HILL_TICK_NOTICE_MS: 20_000,
  /** How many banned players a room keeps; the oldest are forgotten first. */
  MAX_BANS: 32,
  /** How many key hashes a room remembers for a network ban; the oldest are forgotten first. */
  MAX_SEEN_KEYS: 256,
  CODE_CHARS: 6,
  /** The length of a room id and list id: 16 random bytes as lowercase hex. */
  ID_CHARS: 32,
  /** How long a replaced or released code is kept from being given out again. */
  CODE_RETIRE_MS: 86_400_000,
  /** How long the list keeps a row whose room did not report it for this long. */
  LIST_EXPIRE_MS: 60 * 60_000,
  /**
   * A turn that writes anyway reports again when this long has passed since the last report. A living room has an
   * event at least every IDLE_ROOM_MS (30 minutes), so a row is renewed within 20 + 30 < 60 minutes.
   */
  LIST_REPORT_AFTER_MS: 20 * 60_000,
  /** The most listed rooms the list holds. */
  LIST_MAX_ROOMS: 500,
  /** A listed row nobody has joined counts only for this long. */
  LIST_EMPTY_ROOM_MS: 2 * 60_000,
  /** The most retired code claims one room keeps in the list's row. */
  MAX_RETIRED_CODES_PER_ROOM: 10,
  /** The most retired code claims the list keeps in its row. */
  MAX_RETIRED_CODES: 5_000,
  /** The most rows one request for the list returns. */
  LIST_RETURN_LIMIT: 50,
  /** Rows a room holds in its grant for the list's claim of its code and its first row: its table and meta row. */
  LIST_CLAIM_ROWS: 3,
  /** Rows a room counts for a report to the list: its one meta row. */
  LIST_REPORT_ROWS: 1,
  /** Rows a room counts for reserving or removing its listed row: its one meta row. */
  LIST_ACCESS_ROWS: 1,
  /** Rows a room counts for a new code claim: the list's one meta row. */
  LIST_CODE_ROWS: 1,
  /** Capital letters and digits without 0, O, 1, I, L, 5, S, 8, B and 2, which look alike. */
  CODE_ALPHABET: "34679ACDEFGHJKMNPQRTUVWXY",
  /** How long a player lost in the lobby may keep a place another player wants. */
  LOBBY_DISCONNECT_MS: 60_000,
  /** How long a disconnected jumper may hold up the rest of the round. */
  ROUND_DISCONNECT_MS: 15_000,
  /** The most connection state changes an event may renew the room's activity in. */
  ACTIVITY_RENEW_MS: 60_000,
  /** The longest a chat line may be after cleaning, in characters (Unicode code points). */
  CHAT_MAX_CHARS: 120,
  /** How many chat lines one player may send in the window. */
  CHAT_RATE_LIMIT: 5,
  CHAT_RATE_WINDOW_MS: 10_000,
  /** How many chat lines the room keeps in its memory for a player who comes back. */
  CHAT_HISTORY: 30,
  /** How many silenced player ids the room remembers; the oldest are forgotten first. */
  MAX_SILENCED: 256,
  /** How many changes of the lobby one connection may make in its window before it is closed. */
  LOBBY_CHANGE_LIMIT: 30,
  LOBBY_CHANGE_WINDOW_MS: 60_000,
  /** How many `access` and `newCode` messages a room accepts together in its window. */
  LIST_CHANGE_LIMIT: 5,
  LIST_CHANGE_WINDOW_MS: 10 * 60_000,
  /** How many open sockets one room may hold at once: twice its most players. */
  MAX_SOCKETS: 32,
  /** Sockets that came by an old code and have not said hello yet, at once. */
  MAX_OLD_CODE_SOCKETS: 2,
  /** How many closing sockets one room may keep around before refusing more. */
  MAX_CLOSING_SOCKETS: 64,
  /** How often a running round looks for lost connections, in milliseconds. */
  LOSS_CHECK_MS: 12_000,
  /** The most room rows all networks together may be granted in a UTC day. */
  MAX_ROWS_PER_DAY: 32_000,
  /** The most room rows one network may be granted in a UTC day. */
  MAX_NETWORK_ROWS_PER_DAY: 10_000,
  /** Rows granted for making one room, covering its creation, its list claim, a later chosen code and its deletion. */
  MAKE_ROOM_ROWS: 12,
  /** A join tops up a room whose grant is of an earlier day or has less than this left. */
  LOW_ROWS: 170,
  /** Rows a join grants to a room that is low. */
  TOP_UP_ROWS: 300,
  /** The most rows a round at its worst writes, not counting the deletion of the room. */
  ROUND_WORST_ROWS: 120,
  /** Rows kept back from every grant for storing the ended room, removing its code and listed row, and deleting it. */
  DELETE_ROWS: 4,
  /** Unspent rows below this many are not worth a return call to the allowance. */
  RETURN_MIN_ROWS: 20,
  FRAMES_PER_SECOND: JUMP_FRAMES_PER_SECOND,
  /** The protocol between the game and the room server. */
  PROTOCOL: 3,
  SCHEMA_VERSION: 10,
  LIST_SCHEMA_VERSION: 1,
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

/** The places a room of the given choice has; null for a number it cannot have. */
export function readPlaces(typed: unknown): number | null {
  if (typed === undefined || typed === null) return ROOM.DEFAULT_PLACES;
  if (typeof typed !== "number" || !Number.isInteger(typed)) return null;
  return typed >= ROOM.MIN_PLACES && typed <= ROOM.MAX_PLAYERS ? typed : null;
}

/** Whether a text can be a room's or list's random id. */
export const isRoomId = (typed: unknown): typed is string => typeof typed === "string" && /^[0-9a-f]{32}$/.test(typed);
