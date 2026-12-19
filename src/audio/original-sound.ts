/**
 * The original game's sound hardware model: one 8-bit mono channel, samples from its data file by resource id.
 */

/** Resource ids of the original's samples, by role. */
export const ORIGINAL_SOUND_ID = {
  introFirst: 400,
  introSecond: 401,
  menuSelect: 402,
  menuHover: 403,
  takeoff: 404,
  gateCue: 405,
  touchdown: 406,
  start: 407,
  inrunLoop: 408,
  flightLoop: 409,
  note: 410,
  closing: 411,
  outrunLoop: 412,
  crashContact: 413,
  lockedOption: 414,
} as const;

export type OriginalSoundId = (typeof ORIGINAL_SOUND_ID)[keyof typeof ORIGINAL_SOUND_ID];

/** Length of each sample in bytes as stored, the unplayed tail included. */
export type SampleLengths = Readonly<Record<OriginalSoundId, number>>;

/** Unsigned 8-bit samples as stored (1 byte per sample, mono, silence at 128), the unplayed tail included. */
export type OriginalSamples = ReadonlyMap<OriginalSoundId, Uint8Array>;

/** The rate every one-shot sets before it plays, and the rate at the start of a jump. */
export const BASE_RATE_HZ = 15160;
/** The sound card's time constant counts microseconds. */
const MICROSECONDS_PER_S = 1_000_000;
/** The last bytes of every sample are never played. */
const UNPLAYED_TAIL_BYTES = 16;
/** The game's clock: one tick per vertical retrace. */
export const TICKS_PER_S = 70;

/** The rate the card really plays for a requested rate: its period is a whole number of microseconds. */
export function realRateHz(rateHz: number): number {
  return MICROSECONDS_PER_S / microsecondsPerByte(rateHz);
}

function microsecondsPerByte(rateHz: number): number {
  return Math.floor(MICROSECONDS_PER_S / rateHz);
}

/** The lengths of the samples as stored; a sample that is not there has none. */
export function sampleLengths(samples: OriginalSamples): SampleLengths {
  const of = (id: OriginalSoundId) => samples.get(id)?.length ?? 0;
  // oxfmt-ignore
  return {
    400: of(400), 401: of(401), 402: of(402), 403: of(403), 404: of(404), 405: of(405), 406: of(406), 407: of(407),
    408: of(408), 409: of(409), 410: of(410), 411: of(411), 412: of(412), 413: of(413), 414: of(414),
  };
}

/** The first whole tick at least `aheadS` after `nowS` on a clock that counts seconds. */
export function tickAfter(nowS: number, aheadS: number): number {
  return Math.ceil((nowS + aheadS) * TICKS_PER_S);
}

export function playedBytes(lengthBytes: number): number {
  return lengthBytes - UNPLAYED_TAIL_BYTES;
}

/** Whole ticks from a start until the channel is idle again, the sample played to its end at the real rate. */
export function busyTicks(lengthBytes: number, rateHz: number): number {
  return Math.ceil((TICKS_PER_S * playedBytes(lengthBytes) * microsecondsPerByte(rateHz)) / MICROSECONDS_PER_S);
}

/** Unsigned 8-bit silence; also the distance from it to either end of the -1..1 signal. */
export const PCM_SILENCE = 128;

/** The volume that leaves the samples at their recorded level; 100 (the default) is x2.5. */
const UNIT_GAIN_VOLUME = 40;
/** How many times louder than recorded the samples play at a volume. */
export const volumeGain = (volume: number) => volume / UNIT_GAIN_VOLUME;
const PCM_PIVOT = 127;
const PCM_MAX = 255;

/**
 * The original's volume scaling of unsigned 8-bit samples (volume 0..100), on a copy: the original computes
 * (s - 127) * volume * 25 div 1000 in integers, rounded toward zero, then clips.
 */
export function scaleVolume(samples: Uint8Array, volume: number): Uint8Array {
  return samples.map((s) => {
    const scaled = Math.trunc(((s - PCM_PIVOT) * volume) / UNIT_GAIN_VOLUME) + PCM_PIVOT;
    return Math.min(PCM_MAX, Math.max(0, scaled));
  });
}
