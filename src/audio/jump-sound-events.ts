import { flashTold, startLight } from "../game/start-light";
import { PHASE } from "../sim/jump-logic";
import { jumpRunning, type JumpSimState } from "../sim/jump-sim";
import { roundHalfEven } from "../sim/pascal-numeric";

/** The jump frame in which the gate cue sounds. */
const GATE_CUE_FRAME = 25;
/** The closing sound follows the last note, or the end of a jump scored before the takeoff edge, by this many frames. */
const CLOSING_AFTER_END_FRAMES = 50;
/** A landing prepared for longer than this is a telemark, whose second ski comes down later the longer it was. */
const TELEMARK_PREP_S = 0.1;
const TELEMARK_TOUCH_FRAMES_PER_S = 7;

/** The frame of the second touch of a clean landing in frame `touchFrame`; null without a telemark. */
export function secondTouchFrame(touchFrame: number, landingPrepS: number): number | null {
  return landingPrepS > TELEMARK_PREP_S ? touchFrame + roundHalfEven(TELEMARK_TOUCH_FRAMES_PER_S * landingPrepS) : null;
}

/**
 * A moment of a jump that has a sound in one of the sound sets. Output only: nothing here feeds back into the jump.
 * The sets choose what to play for which moment; a set may have nothing for some of them.
 */
export type JumpSoundEvent =
  /** The start light turns from red to green. */
  | { readonly kind: "greenLight" }
  /** The green light of the gate flashes in the last ten seconds; the last three flashes are told again at once. */
  | { readonly kind: "greenFlash"; readonly again: boolean }
  /** The start time ran out at the gate. */
  | { readonly kind: "disqualified" }
  /** A judge's note appears. */
  | { readonly kind: "note"; readonly counted: boolean }
  /** The end of a scored jump; `disqualified` when it has no distance (a touchdown before the takeoff edge). */
  | { readonly kind: "closing"; readonly disqualified: boolean }
  /** The jumper leaves the gate. */
  | { readonly kind: "start" }
  /** The press that ends the crouch on the inrun. */
  | { readonly kind: "takeoffPress" }
  /** The skis leave the ground. */
  | { readonly kind: "airborne" }
  /**
   * The first contact with the ground after leaving it (the landing hill, or the table in a landing before the
   * edge); `fell` when the fall is decided with it.
   */
  | { readonly kind: "touchdown"; readonly landingPrepS: number; readonly fell: boolean }
  /** The second ski of a telemark comes down. */
  | { readonly kind: "secondTouch" }
  | { readonly kind: "gateCue" }
  /** A ground contact in a fall that the original sounds, with the draw that sets its pitch (0..2999). */
  | { readonly kind: "crashContact"; readonly draw: number };

/** The events of one simulation step, in the order the original checks them; `frame` is the presentation frame after it. */
export function jumpSoundEvents(prev: JumpSimState, next: JumpSimState, frame: number): readonly JumpSoundEvent[] {
  return [
    ...startTimeEvents(prev, next, frame),
    ...scoreEvents(next, frame),
    ...movementEvents(prev, next, frame),
    ...gateEvents(next, frame),
  ];
}

/** What the original's loop sounds read in one simulation step. */
export interface JumpSoundLoop {
  /** The phase before the step: the loop is chosen before this step's logic changes it. */
  readonly phase: number;
  /** The jumper's speed after the step's movement. */
  readonly speedMPerS: number;
  /** The scored jumper has stopped on the ground: the original skips the whole step, its sounds included. */
  readonly frozen: boolean;
}

/** What one simulation step gives the sound sets: its presentation frame, its moments and what the loops read. */
export interface JumpSoundFrame {
  readonly frame: number;
  readonly events: readonly JumpSoundEvent[];
  readonly loop: JumpSoundLoop;
}

export function jumpSoundLoop(prev: JumpSimState, next: JumpSimState): JumpSoundLoop {
  return { phase: prev.logic.phase, speedMPerS: next.jumper.speedMPerS, frozen: !jumpRunning(prev) };
}

function startTimeEvents(prev: JumpSimState, next: JumpSimState, frame: number): JumpSoundEvent[] {
  const before = prev.logic;
  const after = next.logic;
  if (before.phase >= PHASE.inrun) return [];
  if (before.startCountdown > 0 && after.startCountdown === -1) return [{ kind: "disqualified" }];
  if (after.phase >= PHASE.inrun) return [];
  if (startLight(before.startCountdown, frame - 1) === "red" && startLight(after.startCountdown, frame) === "green")
    return [{ kind: "greenLight" }];
  const flash = flashTold(after.startCountdown, frame);
  return flash === null ? [] : [{ kind: "greenFlash", again: flash === "again" }];
}

/** Notes appear in the frame each judge has, and the closing sound follows the last one. */
function scoreEvents(next: JumpSimState, frame: number): JumpSoundEvent[] {
  const logic = next.logic;
  if (!logic.finished) return [];
  const events: JumpSoundEvent[] = logic.judges
    .filter((judge) => judge.showFrame === frame)
    .map((judge) => ({ kind: "note", counted: judge.counted }));
  // A jump that timed out at the gate stands still: the original plays one closing sound for it, at the timeout.
  if (logic.phase > PHASE.gate && frame === logic.endFrame + CLOSING_AFTER_END_FRAMES)
    events.push({ kind: "closing", disqualified: logic.distanceM === 0 });
  return events;
}

function movementEvents(prev: JumpSimState, next: JumpSimState, frame: number): JumpSoundEvent[] {
  const before = prev.logic;
  const after = next.logic;
  const events: JumpSoundEvent[] = [];
  if (before.phase === PHASE.gate && after.phase === PHASE.inrun) events.push({ kind: "start" });
  if (before.phase === PHASE.crouch && after.phase >= PHASE.takeoff && after.phase <= PHASE.flightHold)
    events.push({ kind: "takeoffPress" });
  if (!prev.jumper.airborne && next.jumper.airborne && before.phase !== PHASE.crash) events.push({ kind: "airborne" });
  if (before.phase < PHASE.outrun && after.phase >= PHASE.outrun && before.fallType === 0)
    events.push({ kind: "touchdown", landingPrepS: after.landingPrepS, fell: after.fallType !== 0 });
  const standing = after.phase >= PHASE.outrun && after.fallType === 0;
  if (standing && frame === secondTouchFrame(after.landedFrame, after.landingPrepS))
    events.push({ kind: "secondTouch" });
  if (after.crashContacts !== before.crashContacts) events.push({ kind: "crashContact", draw: after.crashContactDraw });
  return events;
}

function gateEvents(next: JumpSimState, frame: number): JumpSoundEvent[] {
  return frame === GATE_CUE_FRAME && next.logic.phase < PHASE.inrun ? [{ kind: "gateCue" }] : [];
}
