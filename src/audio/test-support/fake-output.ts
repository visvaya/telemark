import type { OriginalSoundId } from "../original-sound";
import type { BufferLike, ParamLike, SoundOutput } from "../sound-engine";

const SILENT_PARAM: ParamLike = {
  setValueAtTime: () => undefined,
  linearRampToValueAtTime: () => undefined,
  exponentialRampToValueAtTime: () => undefined,
  setTargetAtTime: () => undefined,
};

/** The byte a test's sample of `id` is filled with, so a rendering tells which sample it is (at volume 40). */
export const byteOf = (id: OriginalSoundId): number => id - 300;

/** An output that records what is started and stopped on it, with a clock and a state that the test moves. */
export function fakeOutput() {
  const clock = { nowS: 0, state: "running" };
  const starts: { id: number; atS: number; loop: boolean; stoppedAtS?: number }[] = [];
  const stops: number[] = [];
  const output: SoundOutput = {
    node: { connect: () => undefined },
    context: {
      get currentTime() {
        return clock.nowS;
      },
      get state() {
        return clock.state;
      },
      sampleRate: 1000,
      createBuffer: (_channels, length) => {
        const data = new Float32Array(length);
        return { getChannelData: () => data };
      },
      createBufferSource: () => {
        const started: (typeof starts)[number] = { id: 0, atS: 0, loop: false };
        let buffer: BufferLike | null = null;
        return {
          get buffer() {
            return buffer;
          },
          set buffer(b: BufferLike | null) {
            buffer = b;
          },
          loop: false,
          playbackRate: SILENT_PARAM,
          connect: () => undefined,
          start(atS: number) {
            const first = buffer?.getChannelData(0)[0] ?? 0;
            starts.push(Object.assign(started, { id: Math.round(first * 128 + 128) + 300, atS, loop: this.loop }));
          },
          stop: (atS: number) => {
            started.stoppedAtS = atS;
            stops.push(atS);
          },
        };
      },
    },
  };
  return { output, clock, starts, stops };
}
