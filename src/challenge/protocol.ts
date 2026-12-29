/** What the game and the server of the daily challenge say to each other, as JSON under one address. */
export const CHALLENGE_API_PATH = "/api/challenge";

export interface TableRow {
  /** Names the jump when its replay is asked for. */
  id: number;
  /** 1 for the leader; players equal on points share a place. */
  place: number;
  name: string;
  /** Tells players of one name apart; null when nobody else in the rows has it. */
  tag: string | null;
  distanceM: number;
  points: number;
  fell: boolean;
  /** Whether it is the jump of the player who asks. */
  own: boolean;
}

export interface DayTable {
  day: string;
  /** The first day that can be looked at, as of now. */
  firstDay: string;
  endsAtMs: number;
  /** From when the day's jumps can be watched. */
  replaysFromMs: number;
  hillId: string;
  attemptsLeft: number;
  playerCount: number;
  /** The best rows, and the player's own row wherever it is. */
  rows: readonly TableRow[];
}

/** The conditions of a started attempt; the seed settles the wind and everything else drawn in the jump. */
export interface StartedAttempt {
  hillId: string;
  seed: number;
  attemptsLeft: number;
}

/** A jump as the server computed it from the player's input. */
export interface JumpResult {
  distanceM: number;
  points: number;
  fell: boolean;
  /** The player's place now, by their best jump of the day; null while they have none with a distance. */
  place: number | null;
  attemptsLeft: number;
}

export interface Replay {
  hillId: string;
  seed: number;
  inputs: string;
  revision: number;
  name: string;
}

/** Why the server did not do what it was asked, with the status it answers with. */
export const CHALLENGE_ERRORS = {
  badRequest: 400,
  noKey: 401,
  notFound: 404,
  unknownAttempt: 404,
  noAttempts: 409,
  dayOver: 409,
  alreadySent: 409,
  otherRevision: 409,
  expired: 410,
  tooLarge: 413,
  badInputs: 422,
  badName: 422,
  badHill: 422,
  tooFast: 422,
  tooMany: 429,
  inRoom: 409,
  dayFull: 503,
  listFull: 503,
  failed: 500,
} as const;

export type ChallengeError = keyof typeof CHALLENGE_ERRORS;

/** A player's key: 32 random bytes as base64url. It is made on the device and is the only proof of who jumps. */
export const isPlayerKey = (v: unknown): v is string => typeof v === "string" && /^[\w-]{43}$/.test(v);

/** The id of an attempt, made by the game, so that asking again after a lost answer does not use up another one. */
export const isAttemptId = (v: unknown): v is string =>
  typeof v === "string" && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(v);
