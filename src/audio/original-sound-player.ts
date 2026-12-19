import {
  ORIGINAL_SOUND_ID,
  PCM_SILENCE,
  playedBytes,
  scaleVolume,
  volumeGain,
  type OriginalSamples,
  type OriginalSoundId,
} from "./original-sound";
import { smoothLoop } from "./smooth-loop";
import type { BufferLike, NodeLike, PlayerContext, PlayerSource, SoundOutput } from "./sound-engine";

/**
 * A sample as the original's card plays it: its bytes up to the unplayed tail, each held for as long as it lasts at
 * `rateHz` (the real rate of the card), into a signal at `contextRateHz`.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function renderSample(bytes: Uint8Array, rateHz: number, contextRateHz: number): Float32Array {
  const played = playedBytes(bytes.length);
  const out = new Float32Array(Math.ceil((played * contextRateHz) / rateHz));
  for (let i = 0; i < out.length; i++) {
    out[i] = ((bytes[Math.floor((i * rateHz) / contextRateHz)] ?? PCM_SILENCE) - PCM_SILENCE) / PCM_SILENCE;
  }
  return out;
}

/**
 * The volume of the improved set's samples, times the volume chosen: the body's contacts in a fall louder (and over a
 * dull thud), the sound of the end of the scoring and of a disqualification, the loudest of all, level with the rest.
 */
const IMPROVED_VOLUME: ReadonlyMap<OriginalSoundId, number> = new Map([
  [ORIGINAL_SOUND_ID.crashContact, 2],
  [ORIGINAL_SOUND_ID.closing, 0.4],
]);
const THUD = { PEAK: 0.14, FROM_HZ: 150, TO_HZ: 55, ATTACK_S: 0.005, DECAY_S: 0.2, SILENT: 0.0001 } as const;
/** The thud is as high as the contact's own draw makes its sample: this much of the pitch at each rate. */
const THUD_PITCH_PER_HZ = 0.4 / 3000;
const THUD_PITCH_AT_0_HZ = 0.85 - 10_000 * THUD_PITCH_PER_HZ;

/**
 * Adds the thud to a contact sounding at `rateHz`: a tone that falls in pitch while it dies away, made louder by
 * `gain` as the samples are.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function withThud(signal: Float32Array, rateHz: number, contextRateHz: number, gain: number): Float32Array {
  const pitch = THUD_PITCH_AT_0_HZ + THUD_PITCH_PER_HZ * rateHz;
  const fall = Math.log(THUD.TO_HZ / THUD.FROM_HZ);
  return signal.map((sample, i) => {
    const t = i / contextRateHz;
    const turns = ((THUD.FROM_HZ * pitch * THUD.DECAY_S) / fall) * (Math.exp((fall * t) / THUD.DECAY_S) - 1);
    const dying = (THUD.SILENT / THUD.PEAK) ** (Math.max(0, t - THUD.ATTACK_S) / THUD.DECAY_S);
    const loudness = gain * THUD.PEAK * Math.min(1, t / THUD.ATTACK_S) * dying;
    return Math.min(1, Math.max(-1, sample + loudness * Math.sin(2 * Math.PI * turns)));
  });
}

/** The noise loops, which the improved set plays cleaned and without a break. */
const LOOP_IDS: readonly OriginalSoundId[] = [
  ORIGINAL_SOUND_ID.inrunLoop,
  ORIGINAL_SOUND_ID.flightLoop,
  ORIGINAL_SOUND_ID.outrunLoop,
];
/** How quickly a loop's pitch follows the speed. */
const LOOP_FOLLOW_S = 0.1;
/**
 * A loop sounds this long after the original's sample would end, so that the next start finds it still playing, also
 * on a slow display and in slow motion.
 */
const LOOP_OVERHANG_S = 0.1;

const cleaned = new WeakMap<Uint8Array, Float32Array>();
/** A sample's cleaned loop, made once per sample: every new volume takes a new player. */
function cleanedLoop(sample: Uint8Array): Float32Array {
  const loop = cleaned.get(sample) ?? smoothLoop(sample.subarray(0, playedBytes(sample.length)));
  cleaned.set(sample, loop);
  return loop;
}

/** The original's single channel: a start cuts whatever plays. Times are on the context's clock. */
export interface OriginalSoundPlayer {
  start(id: OriginalSoundId, rateHz: number, atTime: number): void;
  stop(atTime: number): void;
}

/**
 * Plays the samples at the volume chosen, scaled once when the player is made, as the original scales them when it
 * loads them: a new volume takes a new player.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function createOriginalSoundPlayer(
  context: PlayerContext,
  out: NodeLike,
  { samples, volume, improved }: OriginalSoundChoice,
): OriginalSoundPlayer {
  const thuds = (id: OriginalSoundId) => improved && id === ORIGINAL_SOUND_ID.crashContact;
  const volumeOf = (id: OriginalSoundId) => (improved ? Math.round(volume * (IMPROVED_VOLUME.get(id) ?? 1)) : volume);
  const scaled = new Map([...samples].map(([id, bytes]) => [id, scaleVolume(bytes, volumeOf(id))] as const));
  // One rendering per sample, at its latest rate: the loops change their rate with the speed, so a rendering per
  // rate would grow by megabytes over a session.
  const buffers = new Map<OriginalSoundId, { rateHz: number; buffer: BufferLike }>();
  /** What was started and may still sound, with when it stops (never asked yet: Infinity). */
  let sounding: { source: PlayerSource; endS: number; loop?: OriginalSoundId }[] = [];
  // Made with the player, not at a loop's first start, which falls in the jump.
  const loops = new Map(
    LOOP_IDS.flatMap((id) => {
      const bytes = improved ? samples.get(id) : undefined;
      if (!bytes || playedBytes(bytes.length) <= 0) return [];
      const signal = cleanedLoop(bytes).map((sample) => sample * volumeGain(volume));
      // At the context's own rate, which every browser takes; the source plays it at the rate asked for.
      const buffer = context.createBuffer(1, signal.length, context.sampleRate);
      buffer.getChannelData(0).set(signal);
      return [[id, { buffer, bytes: playedBytes(bytes.length) }] as const];
    }),
  );

  const bufferOf = (id: OriginalSoundId, rateHz: number): BufferLike | null => {
    const cached = buffers.get(id);
    if (cached?.rateHz === rateHz) return cached.buffer;
    const bytes = scaled.get(id);
    if (!bytes) return null;
    const signal = renderSample(bytes, rateHz, context.sampleRate);
    // A sample with nothing to play makes no buffer (Web Audio refuses an empty one).
    if (signal.length === 0) return null;
    const buffer = context.createBuffer(1, signal.length, context.sampleRate);
    buffer.getChannelData(0).set(thuds(id) ? withThud(signal, rateHz, context.sampleRate, volumeGain(volume)) : signal);
    buffers.set(id, { rateHz, buffer });
    return buffer;
  };

  // A stop may come before a start already queued (a context that ran again after it stopped), so it reaches every
  // source that may still sound; it only brings an end forward, as Web Audio applies the latest stop of a source.
  const stop = (atTime: number): void => {
    sounding = sounding.flatMap((one) => {
      if (one.endS <= context.currentTime) return [];
      if (one.endS <= atTime) return [one];
      one.source.stop(atTime);
      return [{ source: one.source, endS: atTime }];
    });
  };

  /** Starts a cleaned loop, or lets the one that plays go on at the new pitch, where the original starts it again. */
  const startLoop = (
    id: OriginalSoundId,
    loop: { buffer: BufferLike; bytes: number },
    rateHz: number,
    atTime: number,
  ) => {
    const endS = atTime + loop.bytes / rateHz + LOOP_OVERHANG_S;
    const playbackRate = rateHz / context.sampleRate;
    const playing = sounding.find((one) => one.loop === id && one.endS > atTime);
    if (playing) {
      playing.source.playbackRate.setTargetAtTime(playbackRate, atTime, LOOP_FOLLOW_S);
      playing.source.stop(endS);
      playing.endS = endS;
      return;
    }
    stop(atTime);
    const source = context.createBufferSource();
    source.buffer = loop.buffer;
    source.loop = true;
    source.playbackRate.setValueAtTime(playbackRate, atTime);
    source.connect(out);
    source.start(atTime);
    source.stop(endS);
    sounding.push({ source, endS, loop: id });
  };

  return {
    start(id, rateHz, atTime) {
      const loop = loops.get(id);
      if (loop) {
        startLoop(id, loop, rateHz, atTime);
        return;
      }
      // Every start cuts what plays, also one of a sample that is not there.
      stop(atTime);
      const buffer = bufferOf(id, rateHz);
      if (!buffer) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start(atTime);
      sounding.push({ source, endS: Number.POSITIVE_INFINITY });
    },
    stop,
  };
}

/** The original's samples, played at the volume chosen, in place of the own set. */
export interface OriginalSoundChoice {
  readonly samples: OriginalSamples;
  readonly volume: number;
  /** Told flashes of the green light, louder falls, a quieter closing sound and clean loops; without it exactly what the original plays. */
  readonly improved: boolean;
}

/**
 * Gives the player for an output and a choice: the same one while neither changes, else a new one, the sound of the
 * one before stopped.
 */
export function createPlayerKeeper(): (output: SoundOutput, choice: OriginalSoundChoice) => OriginalSoundPlayer {
  let made: { context: PlayerContext; choice: OriginalSoundChoice; player: OriginalSoundPlayer } | null = null;
  return ({ context, node }, choice) => {
    const same =
      made?.context === context &&
      made.choice.samples === choice.samples &&
      made.choice.volume === choice.volume &&
      made.choice.improved === choice.improved;
    if (made && same) return made.player;
    made?.player.stop(context.currentTime);
    const player = createOriginalSoundPlayer(context, node, choice);
    made = { context, choice, player };
    return player;
  };
}
