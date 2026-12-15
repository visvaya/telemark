import { describe, expect, it } from "vitest";
import { BASE_RATE_HZ, busyTicks, playedBytes, realRateHz, scaleVolume } from "./original-sound";

describe("original sound hardware model", () => {
  it.each([
    [BASE_RATE_HZ, 15384.615],
    [10000, 10000],
    [12160, 12195.122],
    [12780, 12820.513],
    [5760, 5780.347],
  ])("plays the rate %i at the real rate %f Hz", (rate, real) => {
    expect(realRateHz(rate)).toBeCloseTo(real, 3);
  });

  it("never plays the last 16 bytes of a sample", () => {
    expect(playedBytes(233)).toBe(217);
    expect(playedBytes(2664)).toBe(2648);
  });

  it.each([
    ["410, a judge's note", 233, BASE_RATE_HZ, 1],
    ["411, the closing sound", 2664, BASE_RATE_HZ, 13],
    ["404, the takeoff", 10079, BASE_RATE_HZ, 46],
    ["406, the touchdown", 2528, BASE_RATE_HZ, 12],
    ["412 at 12780", 8638, 12780, 48],
  ])("keeps the channel busy for whole 70 Hz ticks: %s", (_name, length, rate, ticks) => {
    expect(busyTicks(length, rate)).toBe(ticks);
  });
});

describe("original volume scaling", () => {
  const samples = Uint8Array.of(0, 1, 100, 126, 127, 128, 129, 200, 255);

  it.each([
    [0, [127, 127, 127, 127, 127, 127, 127, 127, 127]],
    // Volume 40 is the level of the recorded data.
    [40, [0, 1, 100, 126, 127, 128, 129, 200, 255]],
    // Volume 100 is x2.5: clipped at both ends, the fractions rounded toward zero on both sides of 127.
    [100, [0, 0, 60, 125, 127, 129, 132, 255, 255]],
    [41, [0, 0, 100, 126, 127, 128, 129, 201, 255]],
    [30, [32, 33, 107, 127, 127, 127, 128, 181, 223]],
  ])("scales to volume %i", (volume, expected) => {
    expect([...scaleVolume(samples, volume)]).toEqual(expected);
  });

  it("returns a copy and leaves the loaded sample as it was", () => {
    const copy = Uint8Array.from(samples);
    const scaled = scaleVolume(copy, 100);
    expect(scaled).not.toBe(copy);
    expect([...copy]).toEqual([...samples]);
  });
});
