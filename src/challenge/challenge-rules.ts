/** The rules of the daily challenge that the game and its server share. */
export const CHALLENGE = {
  /** The best of them goes to the table. */
  ATTEMPTS_PER_DAY: 3,
  /**
   * Frames past the edge of the takeoff from which an attempt counts, also when the jump is then left: one frame is
   * 14 ms. A jump left before, on the gate or on the inrun, costs nothing. A jump that ends counts wherever it ends.
   */
  COUNTS_FROM_FRAME_PAST_EDGE: 1,
  /**
   * How long after its start an open attempt takes another jump without asking the server. Asked later, the server
   * starts the attempt anew, so a jump always has most of the lifetime ahead of it.
   */
  ATTEMPT_REUSE_MS: 5 * 60_000,
  /** How long after its start an attempt still takes a jump: the jump, the wait on the gate and a lost connection. */
  ATTEMPT_LIFETIME_MS: 15 * 60_000,
  /** How long a day and everything in it is kept after its end. */
  RETENTION_DAYS: 30,
  /** The day the challenge began: no day before it can be looked at. Of no use once it is no longer kept. */
  FIRST_DAY: "2026-12-26",
  /** Rows of the table that are sent; the player's own row comes on top of them. */
  TABLE_ROW_COUNT: 100,
} as const;

/**
 * Changes with anything that can make the same input jump differently: the simulation, a hill's profile, the way
 * points are counted. The server takes no attempt of a game with another revision, as its result would differ from
 * what the player saw. `challenge-revision.test.ts` fails when the jumps change and this does not.
 */
export const CHALLENGE_REVISION = 1;

/** The number of the attempt that starts when `attemptsLeft` attempts remain: 1 for the first, 3 for the last. */
export const attemptNumber = (attemptsLeft: number): number => CHALLENGE.ATTEMPTS_PER_DAY - attemptsLeft + 1;
