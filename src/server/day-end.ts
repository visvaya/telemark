import { DAY_MS } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";

/** How long after a failure the day's end is tried again. */
const RETRY_MS = 60 * 60 * 1000;

/** When the last jump of a day can no longer be sent, and when the day is deleted. */
export const dayEnds = (startMs: number): { lastJumpMs: number; deleteAtMs: number } => ({
  lastJumpMs: startMs + DAY_MS + CHALLENGE.ATTEMPT_LIFETIME_MS,
  deleteAtMs: startMs + (1 + CHALLENGE.RETENTION_DAYS) * DAY_MS,
});

interface DayEndPorts {
  nowMs: number;
  dropEmptyAttempts: () => void;
  deleteAll: () => Promise<void>;
  setAlarm: (atMs: number) => Promise<void>;
  report: (error: unknown) => void;
}

/**
 * What the alarm of a day does: after the last jump it drops the attempts without one, and when the day's time to be
 * kept is over it deletes the day. The host gives up on an alarm that keeps failing and nothing else would set one for
 * a past day, so a failure sets the next try itself.
 */
export async function endDay(startMs: number, ports: DayEndPorts): Promise<void> {
  const { deleteAtMs } = dayEnds(startMs);
  try {
    if (ports.nowMs >= deleteAtMs) {
      await ports.deleteAll();
      return;
    }
    ports.dropEmptyAttempts();
    await ports.setAlarm(deleteAtMs);
  } catch (error) {
    ports.report(error);
    await ports.setAlarm(ports.nowMs + RETRY_MS);
  }
}
