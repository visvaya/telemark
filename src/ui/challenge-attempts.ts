import { attemptNumber } from "../challenge/challenge-rules";
import type { AttemptRef } from "../challenge/challenge-client";
import type { JumpResult } from "./jump-round";

/** A scored jump of the day made on this screen, with the number its attempt had when the server started it. */
interface AttemptedJump {
  attempt: string;
  number: number;
  result: JumpResult;
}

/** The scored jumps of each day, in order. */
export type DayAttempts = Readonly<Record<string, readonly AttemptedJump[]>>;

const hundredths = (value: number): number => Math.round(value * 100) / 100;

/** The result in the hundredths the server keeps: the device's numbers differ from them past the second place. */
export const asServerKeeps = (result: JumpResult): JumpResult => ({
  ...result,
  distanceM: hundredths(result.distanceM),
  points: hundredths(result.points),
});

/** The attempts with a jump just scored; `attemptsLeft` is what the server said when it started the attempt. */
export const withAttempt = (
  attempts: DayAttempts,
  { day, attempt }: AttemptRef,
  attemptsLeft: number,
  result: JumpResult,
): DayAttempts => ({
  ...attempts,
  [day]: [...(attempts[day] ?? []), { attempt, number: attemptNumber(attemptsLeft), result }],
});

/** The attempts without a jump that the server refused for good. */
export const withoutAttempt = (attempts: DayAttempts, { day, attempt }: AttemptRef): DayAttempts => ({
  ...attempts,
  [day]: (attempts[day] ?? []).filter((jump) => jump.attempt !== attempt),
});
