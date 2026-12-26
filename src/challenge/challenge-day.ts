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

/** The days from one to another, both of them included, the oldest first. */
export function daysBetween(first: string, last: string): readonly string[] {
  const [firstMs, lastMs] = [dayStartMs(first) ?? 0, dayStartMs(last) ?? 0];
  return Array.from({ length: Math.max(0, (lastMs - firstMs) / DAY_MS + 1) }, (_, i) => dayAt(firstMs + i * DAY_MS));
}

/** The first day that can be looked at: the one the challenge began on, or the oldest one still kept. */
export const firstKeptDay = (nowMs: number, began: string): string => {
  const oldest = dayAt(nowMs - CHALLENGE.RETENTION_DAYS * DAY_MS);
  return oldest > began ? oldest : began;
};

/** Hills passed from one day to the next. It shares no divisor with the number of hills, so each has its turn. */
const HILL_STEP = 7;

/** The hill of a day: each hill comes once before any comes again, small and large ones mixed. */
export function hillOfDay(startMs: number, hills: readonly HillSpec[] = OWN_HILL_SPECS): HillSpec {
  // Counted from the end for a day before 1970, which a device with a wrong clock may take for today.
  const hill = hills.at((Math.floor(startMs / DAY_MS) * HILL_STEP) % hills.length);
  if (hill === undefined) throw new Error("the challenge has no hill for this day");
  return hill;
}

/** The shortest wait before a table is asked for again, so that a device whose clock is fast asks no faster. */
const TABLE_MIN_WAIT_MS = 60_000;

/**
 * How long after `atMs`, by the device's clock, a table loaded then is asked for again: today's when its day ends, a
 * past day's when its jumps can be watched, null once they can. At most a day, as a timer set for more than 24 days,
 * which a slow clock would ask for, goes off at once.
 */
export function tableWaitMs(
  table: { endsAtMs: number; replaysFromMs: number },
  isToday: boolean,
  atMs: number,
): number | null {
  if (!isToday && table.replaysFromMs <= atMs) return null;
  const waitMs = (isToday ? table.endsAtMs : table.replaysFromMs) - atMs;
  return Math.min(Math.max(waitMs, TABLE_MIN_WAIT_MS), DAY_MS);
}
