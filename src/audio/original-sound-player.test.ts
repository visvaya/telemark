import { describe, expect, expectTypeOf, it } from "vitest";
import {
  createOriginalSoundPlayer,
  createPlayerKeeper,
  renderSample,
  withThud,
  type OriginalSoundChoice,
} from "./original-sound-player";
import type { OriginalSamples } from "./original-sound";
import { smoothLoop } from "./smooth-loop";
import type { BufferLike, NodeLike, ParamLike, PlayerContext } from "./sound-engine";

/** A sample with `played` bytes to play and the 16-byte tail the card never plays (filled with 255). */
const withTail = (played: readonly number[]) => Uint8Array.from([...played, ...Array.from({ length: 16 }, () => 255)]);

describe("rendering an original sample", () => {
  it("holds each byte for the output samples it lasts, centred at 128", () => {
    // 4 bytes at 1000 Hz into 3000 Hz: each byte held for 3 output samples.
    const out = renderSample(withTail([0, 128, 192, 255]), 1000, 3000);
    expect([...out]).toEqual([-1, -1, -1, 0, 0, 0, 0.5, 0.5, 0.5, 127 / 128, 127 / 128, 127 / 128]);
  });

  it("plays only the bytes before the tail, for their duration at the rate", () => {
    const sample = withTail([128, 128, 128, 128, 128, 128, 128]);
    // 7 bytes at 15384.6 Hz into 48 kHz: 21.84 output samples, rounded up.
    expect(renderSample(sample, 1_000_000 / 65, 48_000)).toHaveLength(22);
    expect(renderSample(sample, 1000, 3000).every((v) => v === 0)).toBe(true);
    // A rate that does not divide the output rate still holds bytes in order.
    expect([...renderSample(withTail([0, 255]), 2000, 3000)]).toEqual([-1, -1, 127 / 128]);
  });
});

interface FakeSource extends NodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  readonly playbackRate: ParamLike;
  readonly rates: number[];
  readonly starts: number[];
  readonly stops: number[];
  start(when: number): void;
  stop(when: number): void;
}

function fakeContext() {
  const sources: FakeSource[] = [];
  const buffers: Float32Array[] = [];
  const context: PlayerContext = {
    currentTime: 0,
    sampleRate: 3000,
    createBuffer: (_channels, length) => {
      const data = new Float32Array(length);
      buffers.push(data);
      return { getChannelData: () => data };
    },
    createBufferSource: () => {
      const starts: number[] = [];
      const stops: number[] = [];
      const rates: number[] = [];
      const follow = (rate: number) => rates.push(rate);
      const source: FakeSource = {
        buffer: null,
        loop: false,
        rates,
        playbackRate: {
          setValueAtTime: follow,
          linearRampToValueAtTime: follow,
          exponentialRampToValueAtTime: follow,
          setTargetAtTime: follow,
        },
        starts,
        stops,
        connect: () => undefined,
        start: (when) => starts.push(when),
        stop: (when) => stops.push(when),
      };
      sources.push(source);
      return source;
    },
  };
  return { context, sources, buffers };
}

const OUT: NodeLike = { connect: () => undefined };
const SAMPLES: OriginalSamples = new Map([
  [404, withTail([100, 127, 154])],
  [410, withTail([128])],
]);
const at = (volume: number): OriginalSoundChoice => ({ samples: SAMPLES, volume, improved: false });

/** Noise of a few levels around the middle, as the original's loops are recorded: the same every time. */
function hiss(length: number): number[] {
  let s = 1;
  return Array.from({ length }, () => {
    s = (Math.imul(s, 1_664_525) + 1_013_904_223) >>> 0;
    return 124 + (s >>> 29);
  });
}

const loudnessOf = (x: Float32Array) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0) / x.length);
/** A recorded tone of so many turns per sample, 40 steps high. */
const tone = (turnsPerSample: number) =>
  Uint8Array.from({ length: 4000 }, (_, i) => 127 + Math.round(40 * Math.sin(2 * Math.PI * turnsPerSample * i)));

describe("a cleaned noise loop", () => {
  it("takes the quick steps of a quiet recording out and keeps its slow part", () => {
    expect(loudnessOf(smoothLoop(tone(0.05)))).toBeCloseTo((1.094 * 40) / 128 / Math.SQRT2, 1);
    expect(loudnessOf(smoothLoop(tone(0.35)))).toBeLessThan(0.01);
  });

  it("joins its end to its start without a jump and without a steady offset", () => {
    // The level climbs all the way, so the raw end is far from the start.
    const loop = smoothLoop(Uint8Array.from({ length: 4000 }, (_, i) => 100 + Math.round(i / 80)));
    const steps = loop.slice(1).map((v, i) => Math.abs(v - (loop[i] ?? 0)));
    expect(Math.abs((loop[0] ?? 0) - (loop.at(-1) ?? 0))).toBeLessThanOrEqual(Math.max(...steps));
    const hissing = smoothLoop(Uint8Array.from(hiss(4000)));
    expect(Math.abs(hissing.reduce((sum, v) => sum + v, 0) / hissing.length)).toBeLessThan(0.001);
  });
});

describe("the player kept for an output", () => {
  it("stays while the choice does, and gives way to a new one when the improvements are switched", () => {
    const { context, sources } = fakeContext();
    const playerOn = createPlayerKeeper();
    const output = { context: { ...context, state: "running" }, node: OUT };
    const faithful = playerOn(output, at(40));
    expect(playerOn(output, at(40))).toBe(faithful);
    faithful.start(404, 1000, 2);
    expect(playerOn(output, { ...at(40), improved: true })).not.toBe(faithful);
    expect(sources[0]?.stops).toEqual([0]);
  });
});

describe("original sound player", () => {
  it("plays on a real audio context", () => {
    expectTypeOf<AudioContext>().toExtend<PlayerContext>();
  });

  it("starts a sample at its time, cutting the one before", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, at(40));
    player.start(404, 1000, 2);
    player.start(410, 1000, 2.5);
    expect(sources.map((s) => [s.starts, s.stops])).toEqual([
      [[2], [2.5]],
      [[2.5], []],
    ]);
    player.stop(3);
    expect(sources[1]?.stops).toEqual([3]);
    // Nothing plays any more: a second stop has nothing to cut.
    player.stop(4);
    expect(sources[1]?.stops).toEqual([3]);
  });

  it("stops at once every sample still to come or playing, never later than asked before", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, at(40));
    player.start(404, 1000, 2);
    player.start(410, 1000, 2.5);
    // A stop asked for before the second start: the first sample must not play on until it.
    player.stop(2.1);
    player.stop(3);
    expect(sources.map((s) => s.stops)).toEqual([[2.5, 2.1], [2.1]]);
  });

  it("keeps one rendering per sample, so a loop that changes its rate with the speed does not pile them up", () => {
    const { context, buffers } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, at(40));
    player.start(410, 1000, 0);
    player.start(410, 1000, 0);
    expect(buffers).toHaveLength(1);
    // A loop restarted at 200 speeds, then at the same 200 again: had a rendering per rate been kept, the second
    // round would find them all and render nothing.
    const rates = Array.from({ length: 200 }, (_, i) => 5160 + 3 * i);
    for (const round of [1, 2]) {
      for (const rate of rates) player.start(404, rate, round);
      expect(buffers).toHaveLength(1 + round * rates.length);
    }
    // The other sample's rendering is still the one kept for it.
    player.start(410, 1000, 3);
    expect(buffers).toHaveLength(1 + 2 * rates.length);
  });

  it("plays the samples scaled to the volume, as the original does when it loads them", () => {
    const { context, buffers } = fakeContext();
    createOriginalSoundPlayer(context, OUT, at(100)).start(404, 1000, 1);
    // 100 -> (100 - 127) * 2.5 = -67.5 -> -67 -> 60; 154 -> 194.
    expect([...(buffers[0] ?? [])]).toEqual([
      -68 / 128,
      -68 / 128,
      -68 / 128,
      -1 / 128,
      -1 / 128,
      -1 / 128,
      66 / 128,
      66 / 128,
      66 / 128,
    ]);
  });

  it("plays a contact of a fall twice as loud over a thud in the improved set, and nothing else otherwise", () => {
    const contact = withTail(Array.from({ length: 2512 }, () => 137));
    const samples = new Map([...SAMPLES, [413, contact] as const]);
    const played = (id: 404 | 413, improved: boolean) => {
      const { context, buffers } = fakeContext();
      createOriginalSoundPlayer(context, OUT, { samples, volume: 40, improved }).start(id, 10_000, 1);
      return buffers[0] ?? new Float32Array();
    };
    expect(played(404, true)).toEqual(played(404, false));
    // At volume 40 a sample plays as recorded: 137 is 9 steps above the middle, and 10 steps louder twice as loud.
    expect(new Set(played(413, false))).toEqual(new Set([9 / 128]));
    const improved = played(413, true);
    const thud = improved.map((sample) => sample - 19 / 128);
    expect(Math.max(...thud)).toBeGreaterThan(0.08);
    expect(Math.max(...thud)).toBeLessThanOrEqual(0.14);
    // It has died away by the end of the sample.
    expect(Math.max(...thud.slice(-100).map(Math.abs))).toBeLessThan(0.001);
  });

  it("plays the end of the scoring at two fifths of the volume in the improved set only", () => {
    const samples = new Map([...SAMPLES, [411, withTail([227])] as const]);
    const played = (improved: boolean) => {
      const { context, buffers } = fakeContext();
      createOriginalSoundPlayer(context, OUT, { samples, volume: 40, improved }).start(411, 1000, 1);
      return buffers[0]?.[0];
    };
    // 100 steps above the middle (127) as recorded, and 40.
    expect(played(false)).toBe(99 / 128);
    expect(played(true)).toBe(39 / 128);
  });

  describe("with the noise loops", () => {
    // 800 bytes played at 8000 Hz last 0.1 s; a cleaned loop sounds 0.1 s longer.
    const samples = new Map([...SAMPLES, [408, withTail(hiss(800))] as const, [409, withTail(hiss(800))] as const]);
    const playing = (improved: boolean) => {
      const { context, sources } = fakeContext();
      return { sources, player: createOriginalSoundPlayer(context, OUT, { samples, volume: 40, improved }) };
    };

    it("keeps one source going at a new pitch in the improved set, and starts it again in the faithful one", () => {
      const improved = playing(true);
      improved.player.start(408, 8000, 1);
      improved.player.start(408, 16_000, 1.1);
      expect(improved.sources).toHaveLength(1);
      expect(improved.sources[0]).toMatchObject({ loop: true, starts: [1], rates: [8000 / 3000, 16_000 / 3000] });
      expect(improved.sources[0]?.stops[0]).toBeCloseTo(1.2);
      expect(improved.sources[0]?.stops[1]).toBeCloseTo(1.25);
      const faithful = playing(false);
      faithful.player.start(408, 8000, 1);
      faithful.player.start(408, 16_000, 1.1);
      expect(faithful.sources.map((s) => [s.loop, s.starts, s.stops])).toEqual([
        [false, [1], [1.1]],
        [false, [1.1], []],
      ]);
    });

    it("cuts a cleaned loop for any other sound and starts it anew after it, or after it ran out", () => {
      const { player, sources } = playing(true);
      player.start(408, 8000, 1);
      player.start(404, 8000, 1.05);
      player.start(408, 8000, 1.08);
      player.start(409, 8000, 1.1);
      player.start(409, 8000, 2);
      expect(sources.map((s) => s.starts)).toEqual([[1], [1.05], [1.08], [1.1], [2]]);
      expect(sources[0]?.stops.at(-1)).toBe(1.05);
      expect(sources[2]?.stops.at(-1)).toBe(1.1);
    });
  });

  it("never drives the sum of a loud contact and its thud past full scale", () => {
    const loud = withThud(new Float32Array(2000).fill(0.99), 13_000, 10_000, 2.5);
    expect(Math.max(...loud)).toBe(1);
  });

  it("plays nothing for a sample it does not have or that has nothing to play", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, {
      ...at(40),
      samples: new Map([...SAMPLES, [406, new Uint8Array(16)]]),
    });
    player.start(405, 1000, 1);
    player.start(406, 1000, 1);
    expect(sources).toEqual([]);
  });

  it("cuts what plays when it starts a sample it cannot play, as every start of the original does", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, at(40));
    player.start(404, 1000, 1);
    player.start(405, 1000, 2);
    expect(sources.map((s) => s.stops)).toEqual([[2]]);
  });
});
