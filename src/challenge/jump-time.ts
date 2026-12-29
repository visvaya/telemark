/**
 * How much time a jump gets beyond its own length, for clocks and the first frames of a slow device.
 * @internal Exported for tests; isTooFast uses it in this module.
 */
export const JUMP_CLOCK_ALLOWANCE_MS = 2_000;
/** The rate of the simulation's frames per second. */
export const JUMP_FRAMES_PER_SECOND = 70;

/** Whether a jump of `frames` frames came sooner than it lasts, with the allowance for clocks and slow devices. */
export const isTooFast = (frames: number, sinceStartMs: number): boolean =>
  (frames / JUMP_FRAMES_PER_SECOND) * 1000 > sinceStartMs + JUMP_CLOCK_ALLOWANCE_MS;
