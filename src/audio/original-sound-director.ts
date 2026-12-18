import { PHASE } from "../sim/jump-logic";
import { roundHalfEven } from "../sim/pascal-numeric";
import { secondTouchFrame, type JumpSoundEvent, type JumpSoundFrame } from "./jump-sound-events";
import {
  BASE_RATE_HZ,
  busyTicks,
  ORIGINAL_SOUND_ID as ID,
  realRateHz,
  type OriginalSoundId,
  type SampleLengths,
} from "./original-sound";

/** The original game's jump sounds on its single channel: which sample starts or stops on which 70 Hz tick. */
export interface DirectorState {
  /** The rate of the latest start, which the next loop period is computed from (nominal, before the card). */
  readonly nominalRateHz: number;
  /** The frame from which a loop may be forced to restart. */
  readonly loopStartFrame: number;
  /** The frame of a telemark's second touch. */
  readonly telemarkFrame: number;
  /** The tick from which the channel has nothing playing. */
  readonly idleFromTick: number;
}

export type DirectorCommand =
  | { readonly kind: "start"; readonly id: OriginalSoundId; readonly rateHz: number; readonly tick: number }
  | { readonly kind: "stop"; readonly tick: number };

interface DirectorFrame extends JumpSoundFrame {
  /** The 70 Hz tick at which this frame's sounds start. */
  readonly tick: number;
  readonly lengths: SampleLengths;
}

export interface DirectorResult {
  readonly state: DirectorState;
  readonly commands: readonly DirectorCommand[];
}

/** No frame: what the original writes at the start of every jump. */
const NEVER_FRAME = 0x7fffffff;
/** Frames after a one-shot from which its phase's loop may be forced back. */
const LOOP_AFTER_FRAMES = { start: 20, takeoff: 15, note: 5, closing: 15, touchdown: 10, crashContact: 15 } as const;
/** A crash contact plays at this rate plus its draw (0baf:bf73). */
const CRASH_CONTACT_BASE_RATE_HZ = 10_000;
/** The touchdown of a fall, which the simulation makes no draw for, sounds as the lowest contact. */
const FALL_TOUCHDOWN_DRAW = 0;
/** The inrun loop restarts at this period; the others at their sample's length at the previous rate. */
const INRUN_LOOP_PERIOD_FRAMES = 20;
/** Sample lengths in bytes times 70 ticks per second: divided by a rate they give a period in frames. */
const FLIGHT_LOOP_PERIOD_BYTE_TICKS = 2_243_680;
const OUTRUN_LOOP_PERIOD_BYTE_TICKS = 530_600;
/** Loop pitch follows the speed: the inrun and outrun loops (skis on snow) and the flight loop (air). */
const SKI_RATE_HZ_PER_M_PER_S = 300;
const SKI_RATE_AT_REST_HZ = 5160;
const FLIGHT_RATE_HZ_PER_M_PER_S = 200;
const FLIGHT_RATE_AT_REST_HZ = 8000;
/** The outrun loop plays above this speed and the channel stops below it. */
const OUTRUN_SOUND_MIN_M_PER_S = 1;

const START_VALUES = {
  nominalRateHz: BASE_RATE_HZ,
  loopStartFrame: NEVER_FRAME,
  telemarkFrame: NEVER_FRAME,
} as const;

export const DIRECTOR_START: DirectorState = { ...START_VALUES, idleFromTick: 0 };

/** A new jump, or a rewind that replays the jump from its start. The channel plays on. */
export function directorReset(state: DirectorState): DirectorState {
  return { ...state, ...START_VALUES };
}

/** The replay's pause button or a seek, a new jump or leaving the screen: stop the channel. */
export function directorStop(state: DirectorState, tick: number): DirectorResult {
  return stopChannel(state, tick);
}

/**
 * The pause menu or the replay's options menu, or a hidden tab: stop the channel; the loop of the phase is forced on
 * the frame after `frame`.
 */
export function directorMenuStop(state: DirectorState, at: { frame: number; tick: number }): DirectorResult {
  return stopChannel({ ...state, loopStartFrame: at.frame + 1 }, at.tick);
}

/**
 * The frames a seek passes in silence: they play nothing, but the start and a clean landing among them still set the
 * loop start, and a telemark its second touch. The other sounds set the loop start only when they play. The frame
 * the seek ends on is not one of them: the original draws it, with its sounds.
 */
export function directorPassed(state: DirectorState, frames: readonly JumpSoundFrame[]): DirectorState {
  let passed = state;
  for (const { frame, events } of frames) {
    for (const event of events) passed = passedEvent(passed, frame, event);
  }
  return passed;
}

function passedEvent(state: DirectorState, frame: number, event: JumpSoundEvent): DirectorState {
  if (event.kind === "start") return { ...state, loopStartFrame: frame + LOOP_AFTER_FRAMES.start };
  if (event.kind === "touchdown" && !event.fell) return landed(state, frame, event.landingPrepS);
  return state;
}

/**
 * One simulation frame, in the order the original checks its sounds. Called once per frame, also in slow motion
 * and pause, with the loop periods of normal speed: the original repeats a forced loop restart once per sub-frame
 * in slow motion, and redraws the frame-25 cue on every tick of a pause and every sub-frame of slow motion.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function directorFrame(state: DirectorState, input: DirectorFrame): DirectorResult {
  if (input.loop.frozen) return { state, commands: [] };
  const steps: ((s: DirectorState) => DirectorResult)[] = [
    ...input.events
      .filter((e) => e.kind === "disqualified")
      .map(() => (s: DirectorState) => play(s, input, ID.closing)),
    (s) => loopSound(s, input),
    (s) => (input.frame === s.telemarkFrame ? play(s, input, ID.touchdown) : { state: s, commands: [] }),
    ...input.events.map((e) => (s: DirectorState) => eventSound(s, input, e)),
  ];
  return steps.reduce<DirectorResult>(
    (acc, step) => {
      const out = step(acc.state);
      return { state: out.state, commands: [...acc.commands, ...out.commands] };
    },
    { state, commands: [] },
  );
}

/** The simulation frames of one picture frame, in order: the first at `firstTick`, each next one tick later. */
export function directorFrames(
  state: DirectorState,
  frames: readonly JumpSoundFrame[],
  firstTick: number,
  lengths: SampleLengths,
): DirectorResult {
  return frames.reduce<DirectorResult>(
    (acc, frame, i) => {
      const out = directorFrame(acc.state, { ...frame, tick: firstTick + i, lengths });
      return { state: out.state, commands: [...acc.commands, ...out.commands] };
    },
    { state, commands: [] },
  );
}

function eventSound(state: DirectorState, input: DirectorFrame, event: JumpSoundEvent): DirectorResult {
  const f = input.frame;
  switch (event.kind) {
    case "note":
      return oneShot(state, input, ID.note, f + LOOP_AFTER_FRAMES.note);
    case "closing":
      return oneShot(state, input, ID.closing, f + LOOP_AFTER_FRAMES.closing);
    case "start":
      return oneShot(state, input, ID.start, f + LOOP_AFTER_FRAMES.start);
    case "takeoffPress":
      return oneShot(state, input, ID.takeoff, f + LOOP_AFTER_FRAMES.takeoff);
    case "touchdown":
      // Silent in the original, whose fall sounds only from the next contact: only the improved set is given it.
      if (event.fell) return crashContact(state, input, FALL_TOUCHDOWN_DRAW);
      return play({ ...landed(state, f, event.landingPrepS), nominalRateHz: BASE_RATE_HZ }, input, ID.touchdown);
    case "gateCue":
      return play(state, input, ID.gateCue);
    // Silent in the original: only the improved set is given these.
    case "greenFlash":
      return play(state, input, ID.note);
    case "crashContact":
      return crashContact(state, input, event.draw);
    // Played before the loop (disqualified), at the frame kept since the touchdown, so a seek between the two touches
    // keeps it too (secondTouch), or without a sound in the original.
    case "disqualified":
    case "secondTouch":
    case "greenLight":
    case "airborne":
      break;
  }
  return { state, commands: [] };
}

function crashContact(state: DirectorState, input: DirectorFrame, draw: number): DirectorResult {
  const loopStartFrame = input.frame + LOOP_AFTER_FRAMES.crashContact;
  return play({ ...state, nominalRateHz: CRASH_CONTACT_BASE_RATE_HZ + draw, loopStartFrame }, input, ID.crashContact);
}

/** What a clean landing sets: the loop start, after the second touch if it is a telemark. */
function landed(state: DirectorState, frame: number, landingPrepS: number): DirectorState {
  const telemarkFrame = secondTouchFrame(frame, landingPrepS);
  if (telemarkFrame === null) return { ...state, loopStartFrame: LOOP_AFTER_FRAMES.touchdown };
  return { ...state, telemarkFrame, loopStartFrame: telemarkFrame + LOOP_AFTER_FRAMES.touchdown };
}

/** A one-shot at the base rate that moves the loop start. */
function oneShot(state: DirectorState, input: DirectorFrame, id: OriginalSoundId, loopStartFrame: number) {
  return play({ ...state, nominalRateHz: BASE_RATE_HZ, loopStartFrame }, input, id);
}

/** Starts `id` at the current rate, cutting whatever plays. */
function play(state: DirectorState, input: DirectorFrame, id: OriginalSoundId): DirectorResult {
  const rate = state.nominalRateHz;
  return {
    state: { ...state, idleFromTick: input.tick + busyTicks(input.lengths[id], rate) },
    commands: [{ kind: "start", id, rateHz: realRateHz(rate), tick: input.tick }],
  };
}

function stopChannel(state: DirectorState, tick: number): DirectorResult {
  if (tick >= state.idleFromTick) return { state, commands: [] };
  return { state: { ...state, idleFromTick: tick }, commands: [{ kind: "stop", tick }] };
}

interface LoopSound {
  readonly id: OriginalSoundId;
  readonly periodFrames: (nominalRateHz: number) => number;
  readonly rateHz: (speedMPerS: number) => number;
}

const skiRateHz = (v: number) => roundHalfEven(SKI_RATE_HZ_PER_M_PER_S * v) + SKI_RATE_AT_REST_HZ;
const INRUN_LOOP: LoopSound = { id: ID.inrunLoop, periodFrames: () => INRUN_LOOP_PERIOD_FRAMES, rateHz: skiRateHz };
const FLIGHT_LOOP: LoopSound = {
  id: ID.flightLoop,
  periodFrames: (r) => Math.floor(FLIGHT_LOOP_PERIOD_BYTE_TICKS / r),
  rateHz: (v) => roundHalfEven(FLIGHT_RATE_HZ_PER_M_PER_S * v) + FLIGHT_RATE_AT_REST_HZ,
};
const OUTRUN_LOOP: LoopSound = {
  id: ID.outrunLoop,
  periodFrames: (r) => Math.floor(OUTRUN_LOOP_PERIOD_BYTE_TICKS / r),
  rateHz: skiRateHz,
};

function loopFor(phase: number): LoopSound | undefined {
  if (phase >= PHASE.inrun && phase <= PHASE.crouch) return INRUN_LOOP;
  if (phase >= PHASE.flightHold && phase <= PHASE.landing) return FLIGHT_LOOP;
  if (phase >= PHASE.outrun && phase <= PHASE.crash) return OUTRUN_LOOP;
  return undefined;
}

/**
 * The loop of the phase restarts when its period comes round from the loop start, or when the channel is idle;
 * the outrun loop never before the loop start. Each restart takes the pitch of the current speed.
 */
function loopSound(state: DirectorState, input: DirectorFrame): DirectorResult {
  const loop = loopFor(input.loop.phase);
  if (!loop) return { state, commands: [] };
  const f = input.frame;
  const s = state.loopStartFrame;
  const v = input.loop.speedMPerS;
  const outrun = loop === OUTRUN_LOOP;
  const forced = f >= s && (f - s) % loop.periodFrames(state.nominalRateHz) === 0;
  const idle = input.tick >= state.idleFromTick;
  const go = outrun ? f >= s && (forced || idle) : forced || idle;
  const rated = go ? { ...state, nominalRateHz: loop.rateHz(v) } : state;
  const started =
    go && (!outrun || v > OUTRUN_SOUND_MIN_M_PER_S) ? play(rated, input, loop.id) : { state: rated, commands: [] };
  if (!outrun || !(v < OUTRUN_SOUND_MIN_M_PER_S)) return started;
  const stopped = stopChannel(started.state, input.tick);
  return { state: stopped.state, commands: [...started.commands, ...stopped.commands] };
}
