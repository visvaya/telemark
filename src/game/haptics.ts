export type FeedbackEvent = "start" | "takeoff" | "landing" | "crash";

/** Vibration patterns in milliseconds (on, off, on, ...). */
const VIBRATION_MS: Readonly<Record<FeedbackEvent, readonly number[]>> = {
  start: [15],
  takeoff: [30],
  landing: [45],
  crash: [90, 50, 140],
};

/** Whether a sound cue is one the phone also buzzes for. */
export const isFeedbackEvent = (cue: string): cue is FeedbackEvent => Object.hasOwn(VIBRATION_MS, cue);

/**
 * Whether the browser can vibrate at all. Safari on iOS cannot, and nothing a page does stands in for it: the
 * tap that Safari gives when a system switch is toggled was tried and was not felt on a real phone.
 */
export function canVibrate(nav: { vibrate?: unknown } = navigator): boolean {
  return typeof nav.vibrate === "function";
}

/** Vibrates where the browser supports it (not Safari on iOS); silently does nothing otherwise. */
export function vibrate(event: FeedbackEvent, nav: { vibrate?: (pattern: number[]) => boolean } = navigator): void {
  if (typeof nav.vibrate !== "function") return;
  try {
    nav.vibrate([...VIBRATION_MS[event]]);
  } catch {
    // Some browsers throw when vibration is blocked by a permission policy.
  }
}
