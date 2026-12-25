import type { Answer, ClientError } from "./challenge-client";
import type { ChallengeError, JumpResult } from "./protocol";

/** A failure that can pass by itself: the same request may get an answer later. */
type PassingError = "offline" | "tooMany" | "failed";

const isPassing = (error: ClientError): error is PassingError =>
  error === "offline" || error === "tooMany" || error === "failed";

/** Where the sending of a finished jump is. */
export type Sending =
  | { at: "idle" }
  | { at: "sending" }
  /** Not confirmed: the jump stays on the device and is sent again. */
  | { at: "waiting"; error: PassingError }
  | { at: "sent"; result: JumpResult }
  /** Refused for good: the jump is dropped. */
  | { at: "dropped"; error: ChallengeError };

export function sendingAfter(answer: Answer<JumpResult>): Sending {
  if (answer.ok) return { at: "sent", result: answer.value };
  return isPassing(answer.error) ? { at: "waiting", error: answer.error } : { at: "dropped", error: answer.error };
}

/** The pauses before telling again that an attempt is used. */
const REPORT_RETRY_DELAYS_MS = [2000, 5000, 15_000] as const;

/** How long until the next try after `failures` of them before this one; null when there is none. */
export function reportRetryDelayMs(answer: Answer<unknown>, failures: number): number | null {
  if (answer.ok || !isPassing(answer.error)) return null;
  return REPORT_RETRY_DELAYS_MS[failures] ?? null;
}
