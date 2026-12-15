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
  directorReset,
  directorStop,
  type DirectorCommand,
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

export interface JumpSounds {
  /** Plays the moments of simulation frames: the own set's cues, or the original's channel. */
  step(frames: readonly JumpSoundFrame[]): void;
  /**
   * Plays the record jingle once the jump is known to beat the record, and sets the continuous layers for the
   * state; with the original's sounds the own set stays silent, and a pause stops the original's channel.
   */
  play(state: JumpSimState, newRecord: boolean, paused: boolean): void;
  /** Quiets the sound at once, for a hidden tab, where no further frames come. */
  hush(): void;
  /** Forgets what was played, for the next jump. */
  reset(): void;
  /**
   * After a jump to a moment of a replay: counts the record as heard when the jump is known to have beaten it, and
   * stops the original's channel at the presentation frame reached, from the start values if it went back.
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

/**
 * The original's single channel: the director decides on the presentation frames, the player plays its commands on
 * the context's clock, one simulation frame per 70 Hz tick.
 */
function createOriginalChannel() {
  let director = DIRECTOR_START;
  /** The presentation frame of the latest simulation frame, where a stop takes effect. */
  let frame = 0;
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
  return {
    step(output: SoundOutput, choice: OriginalSoundChoice, frames: readonly JumpSoundFrame[]) {
      const on = playerOn(output, choice);
      const out = directorFrames(director, frames, nextTick(output), on.lengths);
      director = out.state;
      frame = frames.at(-1)?.frame ?? frame;
      send(on.player, out.commands);
    },
    stop(output: SoundOutput, choice: OriginalSoundChoice) {
      const out = directorStop(director, { frame, tick: nextTick(output) });
      director = out.state;
      send(playerOn(output, choice).player, out.commands);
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
  let wasPaused = false;
  const channel = createOriginalChannel();
  /** The engine's output and the original's samples, while they play the jumps. */
  const originalOn = () => {
    const choice = original();
    const output = choice ? engine()?.output() : null;
    return choice && output ? { choice, output } : null;
  };
  const stopOriginal = () => {
    const on = originalOn();
    if (on) channel.stop(on.output, on.choice);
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
    play(state, newRecord, paused) {
      const out = engine();
      if (!out) return;
      if (paused && !wasPaused) stopOriginal();
      wasPaused = paused;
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
          paused,
        }),
      );
    },
    hush() {
      engine()?.update(soundMix(HUSHED));
      stopOriginal();
    },
    reset() {
      recordPlayed = false;
      channel.reset();
    },
    skipTo(newRecord, at) {
      recordPlayed = newRecord;
      channel.skipTo(at);
      stopOriginal();
    },
  };
}
