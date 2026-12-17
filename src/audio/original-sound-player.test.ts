import { describe, expect, expectTypeOf, it } from "vitest";
import { createOriginalSoundPlayer, renderSample } from "./original-sound-player";
import type { OriginalSamples } from "./original-sound";
import type { BufferLike, NodeLike, PlayerContext } from "./sound-engine";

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
      const source: FakeSource = {
        buffer: null,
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

describe("original sound player", () => {
  it("plays on a real audio context", () => {
    expectTypeOf<AudioContext>().toExtend<PlayerContext>();
  });

  it("starts a sample at its time, cutting the one before", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, SAMPLES, 40);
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
    const player = createOriginalSoundPlayer(context, OUT, SAMPLES, 40);
    player.start(404, 1000, 2);
    player.start(410, 1000, 2.5);
    // A stop asked for before the second start: the first sample must not play on until it.
    player.stop(2.1);
    player.stop(3);
    expect(sources.map((s) => s.stops)).toEqual([[2.5, 2.1], [2.1]]);
  });

  it("keeps one rendering per sample, so a loop that changes its rate with the speed does not pile them up", () => {
    const { context, buffers } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, SAMPLES, 40);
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
    createOriginalSoundPlayer(context, OUT, SAMPLES, 100).start(404, 1000, 1);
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

  it("plays nothing for a sample it does not have or that has nothing to play", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, new Map([...SAMPLES, [406, new Uint8Array(16)]]), 40);
    player.start(405, 1000, 1);
    player.start(406, 1000, 1);
    expect(sources).toEqual([]);
  });

  it("cuts what plays when it starts a sample it cannot play, as every start of the original does", () => {
    const { context, sources } = fakeContext();
    const player = createOriginalSoundPlayer(context, OUT, SAMPLES, 40);
    player.start(404, 1000, 1);
    player.start(405, 1000, 2);
    expect(sources.map((s) => s.stops)).toEqual([[2]]);
  });
});
