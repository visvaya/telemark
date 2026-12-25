import type { HillSpec } from "../hills/hill-spec";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { CHALLENGE } from "./challenge-rules";

export const DAY_MS = 86_400_000;

/** The day of the challenge at a moment, as YYYY-MM-DD. A day runs from midnight to midnight UTC for everyone. */
export const dayAt = (nowMs: number): string => new Date(nowMs).toISOString().slice(0, 10);

/** When a day starts; null for text that is not a day of the calendar. */
export function dayStartMs(day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const startMs = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(startMs) || dayAt(startMs) !== day ? null : startMs;
}

/** The start of a day that can be asked for now: today, or a past day that is still kept; null for any other. */
export function keptDayStartMs(day: string, nowMs: number): number | null {
  const startMs = dayStartMs(day);
  if (startMs === null || startMs > nowMs) return null;
  return nowMs < startMs + (1 + CHALLENGE.RETENTION_DAYS) * DAY_MS ? startMs : null;
}

/** Hills passed from one day to the next. It shares no divisor with the number of hills, so each has its turn. */
const HILL_STEP = 7;

/** The hill of a day: each hill comes once before any comes again, small and large ones mixed. */
export function hillOfDay(startMs: number, hills: readonly HillSpec[] = OWN_HILL_SPECS): HillSpec {
  const hill = hills[(Math.floor(startMs / DAY_MS) * HILL_STEP) % hills.length];
  if (hill === undefined) throw new Error("the challenge has no hill for this day");
  return hill;
}
