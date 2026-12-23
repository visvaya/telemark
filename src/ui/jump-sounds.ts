import type { JumpSoundFrame } from "../audio/jump-sound-events";
import { sampleLengths, tickAfter, TICKS_PER_S, type OriginalSamples } from "../audio/original-sound";
import {
  DIRECTOR_START,
  directorFrames,
  directorMenuStop,
  directorPassed,
  directorReset,
  directorStop,
  type DirectorCommand,
  type DirectorResult,
} from "../audio/original-sound-director";
import { createPlayerKeeper, type OriginalSoundChoice, type OriginalSoundPlayer } from "../audio/original-sound-player";
import { CUE_AHEAD_S, type SoundEngine, type SoundOutput } from "../audio/sound-engine";
import { ownCues, soundMix, type MixInput } from "../audio/sound-mix";
import { displayedWindMPerS } from "../game/wind-display";
import { PHASE } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import type { Settings } from "../storage/save-data";

/** Nothing moves and the game is paused: every continuous layer goes quiet. */
const HUSHED: MixInput = {
  airborne: false,
  onTrack: false,
  groundSpeedMPerS: 0,
  airSpeedMPerS: 0,
  windMPerS: 0,
  paused: true,
};

/** The original's sounds when the player chose them and their samples are there; null plays the own set. */
export function originalSoundChoice(
  settings: Pick<Settings, "soundSet" | "originalVolume" | "originalImproved">,
  samples: OriginalSamples | null,
): OriginalSoundChoice | null {
  if (settings.soundSet !== "original" || samples === null) return null;
  return { samples, volume: settings.originalVolume, improved: settings.originalImproved };
}

/**
 * What holds the game still: the pause menu (in a replay its options menu) or a hidden tab, the replay's pause
 * button, or nothing.
 */
type JumpPause = "menu" | "toolbar" | null;

export interface JumpSounds {
  /** Plays the moments of simulation frames: the own set's cues, or the original's channel. */
  step(frames: readonly JumpSoundFrame[]): void;
  /**
   * Plays the record jingle once the jump is known to beat the record, and sets the continuous layers for the
   * state; with the original's sounds the own set stays silent, and a pause stops the original's channel.
   */
  play(state: JumpSimState, newRecord: boolean, pause: JumpPause): void;
  /** Quiets the sound at once, for a hidden tab, where no further frames come. */
  hush(): void;
  /** Stops the original's channel and forgets what was played, for the next jump. */
  reset(): void;
  /**
   * After a jump to a moment of a replay: counts the record as heard when the jump is known to have beaten it, and
   * stops the original's channel at the presentation frame reached, from the start values if it went back, with what
   * the frames `passed` in silence set; the loop of the phase reached follows its own rule from there.
   */
  skipTo(newRecord: boolean, at: SkipTarget): void;
}

/** Where a seek in a replay landed, and the simulation frames it played in silence to get there. */
interface SkipTarget {
  readonly frame: number;
  readonly rewound: boolean;
  readonly passed: readonly JumpSoundFrame[];
}

function send(player: OriginalSoundPlayer, commands: readonly DirectorCommand[]): void {
  for (const command of commands) {
    if (command.kind === "start") player.start(command.id, command.rateHz, command.tick / TICKS_PER_S);
    else player.stop(command.tick / TICKS_PER_S);
  }
}

/**
 * The frames as the original hears them, for the set that plays exactly as it does: no flashes of the green light, and
 * the touchdown of a fall like a clean one, because the original sounds the contact before it decides the fall.
 */
const asInOriginal = (frames: readonly JumpSoundFrame[]): JumpSoundFrame[] =>
  frames.map((f) => ({
    ...f,
    events: f.events
      .filter((e) => e.kind !== "greenFlash")
      .map((e) => (e.kind === "touchdown" ? { ...e, fell: false } : e)),
  }));

/** The tick of sounds asked for now: as far ahead of the context's clock as the own set's cues. */
const nextTick = (output: SoundOutput) => tickAfter(output.context.currentTime, CUE_AHEAD_S);
const running = (output: SoundOutput) => output.context.state === "running";

/**
 * The original's single channel: the director follows every simulation frame, and the player plays its commands on
 * the context's clock, one frame per 70 Hz tick, once a gesture has given an output. When an output comes, also
 * on a new context in place of a broken one, or a context that had run runs again, the director is put in step with
 * the player as after the pause menu: the channel idle and the loop of the phase forced on the next frame. While the
 * context waits to run, its clock stands still: the frames take their ticks from it, and only the latest start is
 * kept for when it runs.
 */
function createOriginalChannel() {
  let director = DIRECTOR_START;
  /** The presentation frame of the latest simulation frame, where a stop takes effect. */
  let frame = 0;
  /**
   * The last tick a frame was given: what comes next is never scheduled before it, and may share it (as two sounds
   * of one frame of the original, the second cuts the first), so a lead after many frames at once shrinks again.
   * Without an output the frames count their own ticks.
   */
  let freeTick = 0;
  /** The context of the output at the last frame or stop, null without one, and whether it has run since it came. */
  let heardOn: object | null = null;
  let ran = false;
  /** The context had run and does not now. */
  let stalled = false;
  /** The latest start while the context waits to run. */
  let pending: DirectorCommand | null = null;
  const playerOn = createPlayerKeeper();
  const tickFor = (output: SoundOutput | null, runs: boolean) => {
    if (!output) return freeTick;
    return runs ? Math.max(nextTick(output), freeTick) : nextTick(output);
  };
  const deliver = (output: SoundOutput | null, choice: OriginalSoundChoice, runs: boolean, out: DirectorResult) => {
    director = out.state;
    if (!output) return;
    if (!runs) {
      for (const command of out.commands) {
        pending = command.kind === "start" ? command : null;
        // What an interrupted context still holds is cut now: the screen may be gone when it runs again.
        if (command.kind === "stop") send(playerOn(output, choice), [command]);
      }
      return;
    }
    send(playerOn(output, choice), pending ? [pending, ...out.commands] : out.commands);
    pending = null;
  };
  /** Whether the context runs, once the director is in step with an output that came or a context that runs again. */
  const follow = (output: SoundOutput | null, choice: OriginalSoundChoice): boolean => {
    const runs = output !== null && running(output);
    const context = output?.context ?? null;
    const changed = context !== heardOn;
    if (output && (changed || (runs && stalled))) {
      freeTick = 0;
      pending = null;
      // A context that stopped held what it played; the director may count that as over, but it would go on.
      if (stalled) send(playerOn(output, choice), [{ kind: "stop", tick: nextTick(output) }]);
      deliver(output, choice, runs, directorMenuStop(director, { frame, tick: nextTick(output) }));
    }
    heardOn = context;
    ran = runs || (ran && !changed);
    stalled = ran && !runs;
    return runs;
  };
  return {
    step(output: SoundOutput | null, choice: OriginalSoundChoice, frames: readonly JumpSoundFrame[]) {
      const runs = follow(output, choice);
      const first = tickFor(output, runs);
      if (!output) freeTick = first + frames.length;
      else if (runs && frames.length > 0) freeTick = first + frames.length - 1;
      const told = choice.improved ? frames : asInOriginal(frames);
      deliver(output, choice, runs, directorFrames(director, told, first, sampleLengths(choice.samples)));
      frame = frames.at(-1)?.frame ?? frame;
    },
    /** With `forceLoop`, as after the pause menu, the loop of the phase starts again on the next frame. */
    stop(output: SoundOutput | null, choice: OriginalSoundChoice, forceLoop: boolean) {
      const runs = follow(output, choice);
      const tick = tickFor(output, runs);
      deliver(
        output,
        choice,
        runs,
        forceLoop ? directorMenuStop(director, { frame, tick }) : directorStop(director, tick),
      );
    },
    reset() {
      director = directorReset(director);
      frame = 0;
    },
    /** Goes to the frame reached and gives the last frame passed, which the original draws, so its sounds count. */
    skipTo(at: SkipTarget): readonly JumpSoundFrame[] {
      // The replay is played again from its first frame; a seek forward adds only what was not heard yet.
      const unheard = at.rewound ? at.passed : at.passed.filter((f) => f.frame > frame);
      director = directorPassed(at.rewound ? directorReset(director) : director, unheard.slice(0, -1));
      frame = at.frame;
      return unheard.slice(-1);
    },
  };
}

/**
 * The sounds of the jumps on one screen, played on whichever engine `engine` gives at the time: the own set, or the
 * original's samples while `original` gives them.
 */
export function createJumpSounds(
  engine: () => SoundEngine | null,
  original: () => OriginalSoundChoice | null,
): JumpSounds {
  let recordPlayed = false;
  let wasPaused: JumpPause = null;
  const channel = createOriginalChannel();
  const output = () => engine()?.output() ?? null;
  const stopOriginal = (forceLoop: boolean) => {
    const choice = original();
    if (choice) channel.stop(output(), choice, forceLoop);
  };
  return {
    step(frames) {
      const choice = original();
      if (choice) {
        channel.step(output(), choice, frames);
        return;
      }
      const out = engine();
      for (const { cue, pitch } of ownCues(frames.flatMap((f) => f.events))) out?.play(cue, pitch);
    },
    play(state, newRecord, pause) {
      const out = engine();
      if (!out) return;
      if (pause !== null && pause !== wasPaused) stopOriginal(pause === "menu");
      wasPaused = pause;
      if (original()) {
        out.update(soundMix(HUSHED));
        return;
      }
      if (newRecord && !recordPlayed) {
        recordPlayed = true;
        out.play("record");
      }
      const wind = displayedWindMPerS(state.wind);
      out.update(
        soundMix({
          airborne: state.jumper.airborne,
          onTrack: state.logic.phase < PHASE.flightHold,
          groundSpeedMPerS: state.jumper.speedMPerS,
          airSpeedMPerS: Math.hypot(state.jumper.vxMPerS, state.jumper.vyMPerS),
          windMPerS: Math.hypot(wind.x, wind.y),
          paused: pause !== null,
        }),
      );
    },
    hush() {
      engine()?.update(soundMix(HUSHED));
      stopOriginal(true);
    },
    reset() {
      recordPlayed = false;
      stopOriginal(false);
      channel.reset();
    },
    skipTo(newRecord, at) {
      recordPlayed = newRecord;
      const choice = original();
      // The set that plays as the original does keeps the silent frames as the original hears them, too.
      const reached = channel.skipTo(choice && !choice.improved ? { ...at, passed: asInOriginal(at.passed) } : at);
      // Started and stopped on the same tick: not heard, but the loop waits for it as if it was.
      if (choice) channel.step(output(), choice, reached);
      stopOriginal(false);
    },
  };
}
