import type { JumpSoundFrame } from "../audio/jump-sound-events";
import {
  sampleLengths,
  tickAfter,
  TICKS_PER_S,
  type OriginalSamples,
  type SampleLengths,
} from "../audio/original-sound";
import {
  DIRECTOR_START,
  directorFrames,
  directorMenuStop,
  directorReset,
  directorStop,
  type DirectorCommand,
  type DirectorResult,
} from "../audio/original-sound-director";
import { createOriginalSoundPlayer, type OriginalSoundPlayer } from "../audio/original-sound-player";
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

/** The original's samples, played at the volume chosen, in place of the own set. */
export interface OriginalSoundChoice {
  readonly samples: OriginalSamples;
  readonly volume: number;
}

/** The original's sounds when the player chose them and their samples are there; null plays the own set. */
export function originalSoundChoice(
  settings: Pick<Settings, "soundSet" | "originalVolume">,
  samples: OriginalSamples | null,
): OriginalSoundChoice | null {
  return settings.soundSet === "original" && samples !== null ? { samples, volume: settings.originalVolume } : null;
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
   * stops the original's channel at the presentation frame reached, from the start values if it went back; the loop
   * of the phase reached starts on the next frame.
   */
  skipTo(newRecord: boolean, at: { frame: number; rewound: boolean }): void;
}

/** The player of the original's samples on one output, with what it was made for. */
interface PlayerOn {
  readonly output: SoundOutput;
  readonly choice: OriginalSoundChoice;
  readonly player: OriginalSoundPlayer;
  readonly lengths: SampleLengths;
}

function send(player: OriginalSoundPlayer, commands: readonly DirectorCommand[]): void {
  for (const command of commands) {
    if (command.kind === "start") player.start(command.id, command.rateHz, command.tick / TICKS_PER_S);
    else player.stop(command.tick / TICKS_PER_S);
  }
}

/** The tick of sounds asked for now: as far ahead of the context's clock as the own set's cues. */
const nextTick = (output: SoundOutput) => tickAfter(output.context.currentTime, CUE_AHEAD_S);
const running = (output: SoundOutput) => output.context.state === "running";

/**
 * The original's single channel: the director decides on the presentation frames, the player plays its commands on
 * the context's clock, one simulation frame per 70 Hz tick. While the context does not run yet, its clock stands
 * still, and the frames take the ticks from it rather than running ahead of it.
 */
function createOriginalChannel() {
  let director = DIRECTOR_START;
  /** The presentation frame of the latest simulation frame, where a stop takes effect. */
  let frame = 0;
  /**
   * The last tick a frame was given: what comes next is never scheduled before it, and may share it (as two sounds
   * of one frame of the original, the second cuts the first), so a lead after many frames at once shrinks again.
   */
  let freeTick = 0;
  let current: PlayerOn | null = null;
  const playerOn = (output: SoundOutput, choice: OriginalSoundChoice): PlayerOn => {
    const same =
      current?.output.context === output.context &&
      current.choice.samples === choice.samples &&
      current.choice.volume === choice.volume;
    if (current && same) return current;
    current?.player.stop(output.context.currentTime);
    const player = createOriginalSoundPlayer(output.context, output.node, choice.samples, choice.volume);
    current = { output, choice, player, lengths: sampleLengths(choice.samples) };
    return current;
  };
  const tickNow = (output: SoundOutput) => (running(output) ? Math.max(nextTick(output), freeTick) : nextTick(output));
  const apply = (on: PlayerOn, out: DirectorResult) => {
    director = out.state;
    send(on.player, out.commands);
  };
  return {
    step(output: SoundOutput, choice: OriginalSoundChoice, frames: readonly JumpSoundFrame[]) {
      const on = playerOn(output, choice);
      const first = tickNow(output);
      if (running(output)) freeTick = first + frames.length - 1;
      apply(on, directorFrames(director, frames, first, on.lengths));
      frame = frames.at(-1)?.frame ?? frame;
    },
    /** With `forceLoop`, as after the pause menu, the loop of the phase starts again on the next frame. */
    stop(output: SoundOutput, choice: OriginalSoundChoice, forceLoop: boolean) {
      const tick = tickNow(output);
      apply(
        playerOn(output, choice),
        forceLoop ? directorMenuStop(director, { frame, tick }) : directorStop(director, tick),
      );
    },
    reset() {
      director = directorReset(director);
      frame = 0;
    },
    skipTo(at: { frame: number; rewound: boolean }) {
      if (at.rewound) director = directorReset(director);
      frame = at.frame;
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
  /** The engine's output and the original's samples, while they play the jumps. */
  const originalOn = () => {
    const choice = original();
    const output = choice ? engine()?.output() : null;
    return choice && output ? { choice, output } : null;
  };
  const stopOriginal = (forceLoop: boolean) => {
    const on = originalOn();
    if (on) channel.stop(on.output, on.choice, forceLoop);
  };
  return {
    step(frames) {
      const on = originalOn();
      if (on) {
        channel.step(on.output, on.choice, frames);
        return;
      }
      if (original()) return;
      const out = engine();
      for (const { cue } of ownCues(frames.flatMap((f) => f.events))) out?.play(cue);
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
      channel.skipTo(at);
      stopOriginal(true);
    },
  };
}
