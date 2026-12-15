import { playedBytes, scaleVolume, type OriginalSamples, type OriginalSoundId } from "./original-sound";
import type { BufferLike, NodeLike } from "./sound-engine";

/** Unsigned 8-bit silence; also the distance from it to either end of the -1..1 signal. */
const PCM_SILENCE = 128;

/**
 * A sample as the original's card plays it: its bytes up to the unplayed tail, each held for as long as it lasts at
 * `rateHz` (the real rate of the card), into a signal at `contextRateHz`.
 */
export function renderSample(bytes: Uint8Array, rateHz: number, contextRateHz: number): Float32Array {
  const played = playedBytes(bytes.length);
  const out = new Float32Array(Math.ceil((played * contextRateHz) / rateHz));
  for (let i = 0; i < out.length; i++) {
    out[i] = ((bytes[Math.floor((i * rateHz) / contextRateHz)] ?? PCM_SILENCE) - PCM_SILENCE) / PCM_SILENCE;
  }
  return out;
}

/** The parts of Web Audio the player uses (a real AudioContext fits; tests pass a stand-in). */
interface PlayerSource extends NodeLike {
  buffer: BufferLike | null;
  start(when: number): void;
  stop(when: number): void;
}
export interface PlayerContext {
  readonly sampleRate: number;
  createBuffer(channels: number, length: number, sampleRate: number): BufferLike;
  createBufferSource(): PlayerSource;
}

/** The original's single channel: a start cuts whatever plays. Times are on the context's clock. */
export interface OriginalSoundPlayer {
  start(id: OriginalSoundId, rateHz: number, atTime: number): void;
  stop(atTime: number): void;
}

/**
 * Plays the samples at `volume` (0..100), scaled once when the player is made, as the original scales them when it
 * loads them: a new volume takes a new player.
 */
export function createOriginalSoundPlayer(
  context: PlayerContext,
  out: NodeLike,
  samples: OriginalSamples,
  volume: number,
): OriginalSoundPlayer {
  const scaled = new Map([...samples].map(([id, bytes]) => [id, scaleVolume(bytes, volume)] as const));
  // One rendering per sample, at its latest rate: the loops change their rate with the speed, so a rendering per
  // rate would grow by megabytes over a session.
  const buffers = new Map<OriginalSoundId, { rateHz: number; buffer: BufferLike }>();
  let playing: PlayerSource | null = null;

  const bufferOf = (id: OriginalSoundId, rateHz: number): BufferLike | null => {
    const cached = buffers.get(id);
    if (cached?.rateHz === rateHz) return cached.buffer;
    const bytes = scaled.get(id);
    if (!bytes) return null;
    const signal = renderSample(bytes, rateHz, context.sampleRate);
    // A sample with nothing to play makes no buffer (Web Audio refuses an empty one).
    if (signal.length === 0) return null;
    const buffer = context.createBuffer(1, signal.length, context.sampleRate);
    buffer.getChannelData(0).set(signal);
    buffers.set(id, { rateHz, buffer });
    return buffer;
  };

  const stop = (atTime: number): void => {
    playing?.stop(atTime);
    playing = null;
  };

  return {
    start(id, rateHz, atTime) {
      // Every start cuts what plays, also one of a sample that is not there.
      stop(atTime);
      const buffer = bufferOf(id, rateHz);
      if (!buffer) return;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(out);
      source.start(atTime);
      playing = source;
    },
    stop,
  };
}
