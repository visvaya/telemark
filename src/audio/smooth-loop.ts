/**
 * The original's noise loops (inrun, flight, outrun) without their dirt. They are recorded so quietly that they use a
 * handful of the 256 levels: above a point the recording holds only its rounding noise, which is taken out here, and
 * the end is faded into the start, so the loop has no joint.
 */

/** The level of silence the original scales its samples around. */
const PCM_PIVOT = 127;
const PCM_FULL_SCALE = 128;
/** What the filter keeps, as a share of the sample's rate; above it there is mostly rounding noise. */
const CUTOFF_PER_RATE = 0.17;
const FILTER_HALF_SAMPLES = 24;
/** The share of the sample that fades into its start. */
const FADE_SHARE = 0.2;
/** Makes up for the loudness that the filter takes. */
const MAKE_UP_GAIN = 1.094;

/** A low-pass filter: a windowed sinc. */
const FILTER = Float32Array.from({ length: 2 * FILTER_HALF_SAMPLES + 1 }, (_, i) => {
  const n = i - FILTER_HALF_SAMPLES;
  const sinc = n === 0 ? 2 * CUTOFF_PER_RATE : Math.sin(2 * Math.PI * CUTOFF_PER_RATE * n) / (Math.PI * n);
  return sinc * (0.5 + 0.5 * Math.cos((Math.PI * n) / FILTER_HALF_SAMPLES));
});

/** The loop of the sample's `bytes` (its unplayed tail left out), `gain` times as loud as recorded. */
export function smoothLoop(bytes: Uint8Array, gain: number): Float32Array {
  const length = bytes.length;
  const mean = bytes.reduce((sum, b) => sum + b - PCM_PIVOT, 0) / length;
  const scale = (gain * MAKE_UP_GAIN) / PCM_FULL_SCALE;
  const smooth = Float32Array.from(bytes, (_, at) => {
    let sum = 0;
    for (let i = 0; i < FILTER.length; i++) {
      const from = (at + i - FILTER_HALF_SAMPLES + length * FILTER.length) % length;
      sum += (FILTER[i] ?? 0) * ((bytes[from] ?? PCM_PIVOT) - PCM_PIVOT - mean);
    }
    return sum * scale;
  });
  const fade = Math.floor(length * FADE_SHARE);
  const kept = length - fade;
  // Noise faded by equal power keeps its loudness through the joint.
  return smooth.slice(0, kept).map((sample, i) => {
    if (i >= fade) return sample;
    return sample * Math.sqrt(i / fade) + (smooth[kept + i] ?? 0) * Math.sqrt(1 - i / fade);
  });
}
