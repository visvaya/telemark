import { isPassing, type Answer, type AttemptRef } from "./challenge-client";
import { dayAt } from "./challenge-day";
import { CHALLENGE } from "./challenge-rules";
import type { StartedAttempt } from "./protocol";

/** An id sent to the server, and when it was first sent. */
interface AskedAttempt {
  day: string;
  id: string;
  askedAtMs: number;
}

/** An attempt the server has started and whose jumper has not left the edge yet. */
export type OpenAttempt = AskedAttempt & StartedAttempt;

export interface AttemptMemory {
  /** The id that has had no answer yet. It is sent again, so an answer that was lost costs no start. */
  asked: AskedAttempt | null;
  open: OpenAttempt | null;
}

export const NO_ATTEMPT: AttemptMemory = { asked: null, open: null };

interface AttemptPorts {
  nowMs: () => number;
  newId: () => string;
  memory: () => AttemptMemory;
  remember: (next: AttemptMemory) => void;
  request: (ref: AttemptRef) => Promise<Answer<StartedAttempt>>;
}

/** Whether a jump of the attempt may still start now. The device may have another date than the server. */
const isFresh = (attempt: AskedAttempt, day: string, nowMs: number): boolean =>
  attempt.day === day &&
  dayAt(nowMs) === dayAt(attempt.askedAtMs) &&
  nowMs - attempt.askedAtMs < CHALLENGE.ATTEMPT_REUSE_MS;

/** The time kept for a whole jump and its sending. */
const JUMP_ROOM_MS = 2 * 60_000;

/** Until when a jump of an attempt asked for at `askedAtMs` may leave the gate, so that the server still takes it. */
export const lastStartMs = (askedAtMs: number): number => askedAtMs + CHALLENGE.ATTEMPT_LIFETIME_MS - JUMP_ROOM_MS;

/** The attempt the next jump of `day` takes: the open one, or one asked of the server. */
export async function startAttempt(day: string, ports: AttemptPorts): Promise<Answer<OpenAttempt>> {
  const { asked, open } = ports.memory();
  const nowMs = ports.nowMs();
  if (open !== null && isFresh(open, day, nowMs)) return { ok: true, value: open };
  // An id asked too long ago is left: the server would renew it, and this device would still count from the start.
  const next = asked !== null && isFresh(asked, day, nowMs) ? asked : { day, id: ports.newId(), askedAtMs: nowMs };
  ports.remember({ asked: next, open: null });
  const answer = await ports.request({ day, attempt: next.id });
  if (!answer.ok) {
    ports.remember(isPassing(answer.error) ? { asked: next, open: null } : NO_ATTEMPT);
    return answer;
  }
  const started = { ...next, ...answer.value };
  ports.remember({ asked: null, open: started });
  return { ok: true, value: started };
}
