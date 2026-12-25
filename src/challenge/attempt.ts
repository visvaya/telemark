import type { Answer, AttemptRef } from "./challenge-client";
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

/** Whether a jump of the attempt may still start now. */
const isFresh = (attempt: AskedAttempt, day: string, nowMs: number): boolean =>
  attempt.day === day && dayAt(nowMs) === day && nowMs - attempt.askedAtMs < CHALLENGE.ATTEMPT_REUSE_MS;

/** What is kept after the answer to a request. */
function memoryAfter(asked: AskedAttempt, answer: Answer<StartedAttempt>): AttemptMemory {
  if (answer.ok) return { asked: null, open: { ...asked, ...answer.value } };
  const unanswered = answer.error === "offline" || answer.error === "tooMany" || answer.error === "failed";
  return unanswered ? { asked, open: null } : NO_ATTEMPT;
}

/**
 * The attempt the next jump of `day` takes: the open one, or one asked of the server. An id the server answers for
 * too late, or has had the jump of, is left for a new one, once.
 */
export async function startAttempt(day: string, ports: AttemptPorts, again = true): Promise<Answer<OpenAttempt>> {
  const { asked, open } = ports.memory();
  if (open !== null && isFresh(open, day, ports.nowMs())) return { ok: true, value: open };
  const next = asked?.day === day ? asked : { day, id: ports.newId(), askedAtMs: ports.nowMs() };
  ports.remember({ asked: next, open: null });
  const answer = await ports.request({ day, attempt: next.id });
  const memory = memoryAfter(next, answer);
  ports.remember(memory);
  const stale = memory.open !== null && !isFresh(memory.open, day, ports.nowMs());
  if (again && (stale || (!answer.ok && answer.error === "alreadySent"))) {
    ports.remember(NO_ATTEMPT);
    return startAttempt(day, ports, false);
  }
  if (!answer.ok) return answer;
  return memory.open === null ? { ok: false, error: "offline" } : { ok: true, value: memory.open };
}
