/** The start light of the original (0baf:5581), by the seconds left at the gate and the frame of the jump. */
const GREEN_FROM_SECOND = 15;
const BLINK_FROM_SECOND = 10;
const FRAMES_PER_SECOND = 70;
const BLINK_LIT_FRAMES = 25;
/** The last flashes are told twice, the second time this many frames after the first. */
const TOLD_TWICE_FROM_SECOND = 3;
const SECOND_TELLING_FRAME = 8;

/** Red at first, green once the countdown runs, blinking in its last ten seconds, red again when the time is up. */
export function startLight(secondsLeft: number, frame: number): "red" | "green" | "dark" {
  if (secondsLeft > GREEN_FROM_SECOND || secondsLeft <= 0) return "red";
  return secondsLeft > BLINK_FROM_SECOND || frame % FRAMES_PER_SECOND < BLINK_LIT_FRAMES ? "green" : "dark";
}

/** Whether a flash of the blinking light starts in this frame, is told again in it (the last three), or neither. */
export function flashTold(secondsLeft: number, frame: number): "first" | "again" | null {
  if (secondsLeft <= 0 || secondsLeft > BLINK_FROM_SECOND) return null;
  const at = frame % FRAMES_PER_SECOND;
  if (at === 0) return "first";
  return at === SECOND_TELLING_FRAME && secondsLeft <= TOLD_TWICE_FROM_SECOND ? "again" : null;
}
