import { describe, expect, it } from "vitest";
import type { JumpSoundEvent } from "./jump-sound-events";
import { ownCues, soundMix, type MixInput } from "./sound-mix";

/** The one sound the own set plays for a moment, or null. */
const cueOf = (event: JumpSoundEvent) => ownCues([event])[0]?.cue ?? null;

const base: MixInput = {
  airborne: false,
  onTrack: true,
  groundSpeedMPerS: 0,
  airSpeedMPerS: 0,
  windMPerS: 0,
  paused: false,
};

describe("sound mix", () => {
  it("lets the skis rumble and sing louder and higher with speed, only on the ground", () => {
    const slow = soundMix({ ...base, groundSpeedMPerS: 8 });
    const fast = soundMix({ ...base, groundSpeedMPerS: 24 });
    const still = soundMix(base);
    expect([still.rumble.gain, still.skis.gain]).toEqual([0, 0]);
    expect(fast.rumble.gain).toBeGreaterThan(slow.rumble.gain);
    expect(fast.rumble.freqHz).toBeGreaterThan(slow.rumble.freqHz);
    expect(fast.skis.gain).toBeGreaterThan(slow.skis.gain);
    expect(fast.skis.freqHz).toBeGreaterThan(slow.skis.freqHz);
    const flying = soundMix({ ...base, airborne: true, groundSpeedMPerS: 24 });
    expect([flying.rumble.gain, flying.skis.gain]).toEqual([0, 0]);
  });

  it("makes the inrun track chatter faster with speed and keeps the snow of the outrun smooth", () => {
    const slow = soundMix({ ...base, groundSpeedMPerS: 8 });
    const fast = soundMix({ ...base, groundSpeedMPerS: 24 });
    expect(slow.flutter.depth).toBeGreaterThan(0);
    expect(fast.flutter.rateHz).toBeGreaterThan(slow.flutter.rateHz);
    const snow = soundMix({ ...base, onTrack: false, groundSpeedMPerS: 24 });
    expect(snow.flutter.depth).toBe(0);
    // Snow hisses: a wider, higher band than the narrow note of skis on the icy track, over a softer rumble.
    expect(snow.skis.q).toBeLessThan(fast.skis.q);
    expect(snow.skis.freqHz).toBeGreaterThan(fast.skis.freqHz);
    expect(snow.rumble.gain).toBeLessThan(fast.rumble.gain);
    expect(snow.skis.gain).toBeGreaterThan(0);
  });

  it("brings in the rushing air in flight and keeps a faint wind that grows with the wind", () => {
    const flying = soundMix({ ...base, airborne: true, airSpeedMPerS: 25 });
    expect(flying.air.gain).toBeGreaterThan(0);
    expect(flying.whistle.gain).toBeGreaterThan(0);
    const faster = soundMix({ ...base, airborne: true, airSpeedMPerS: 27 });
    expect(faster.whistle.freqHz).toBeGreaterThan(flying.whistle.freqHz);
    expect([soundMix(base).air.gain, soundMix(base).whistle.gain]).toEqual([0, 0]);
    expect(soundMix({ ...base, windMPerS: 4 }).wind.gain).toBeGreaterThan(soundMix(base).wind.gain);
    expect(soundMix(base).wind.gain).toBeGreaterThan(0);
  });

  it("goes quiet when paused", () => {
    const mix = soundMix({ ...base, airborne: true, airSpeedMPerS: 25, windMPerS: 4, paused: true });
    const gains = [mix.rumble.gain, mix.skis.gain, mix.air.gain, mix.whistle.gain, mix.wind.gain];
    expect(gains).toEqual([0, 0, 0, 0, 0]);
    const sliding = soundMix({ ...base, groundSpeedMPerS: 24, paused: true });
    expect([sliding.rumble.gain, sliding.skis.gain]).toEqual([0, 0]);
  });

  it("plays a sound of its own for the moments of the jump that it has one for", () => {
    expect(cueOf({ kind: "start" })).toBe("start");
    expect(cueOf({ kind: "takeoffPress" })).toBe("push");
    expect(cueOf({ kind: "airborne" })).toBe("takeoff");
    expect(cueOf({ kind: "touchdown", landingPrepS: 0.3, fell: false })).toBe("landing");
    expect(cueOf({ kind: "touchdown", landingPrepS: 0.3, fell: true })).toBe("crash");
    expect(cueOf({ kind: "disqualified" })).toBe("disqualified");
    expect(cueOf({ kind: "note", counted: true })).toBe("noteCounted");
    expect(cueOf({ kind: "note", counted: false })).toBe("noteDropped");
    expect(cueOf({ kind: "closing", disqualified: false })).toBe("closing");
    expect(cueOf({ kind: "closing", disqualified: true })).toBe("disqualified");
    expect(cueOf({ kind: "gateCue" })).toBeNull();
    expect(cueOf({ kind: "greenLight" })).toBe("greenLight");
    expect(cueOf({ kind: "secondTouch" })).toBe("secondTouch");
  });

  it("buzzes only for the sounds the phone feels, and keeps the order of the moments", () => {
    expect(
      ownCues([
        { kind: "start" },
        { kind: "takeoffPress" },
        { kind: "closing", disqualified: false },
        { kind: "note", counted: true },
      ]),
    ).toEqual([
      { cue: "start", pitch: 1, buzz: "start" },
      { cue: "push", pitch: 1, buzz: null },
      { cue: "closing", pitch: 1, buzz: null },
      { cue: "noteCounted", pitch: 1, buzz: null },
    ]);
  });

  it("sounds each contact of a fall at the height its draw gives", () => {
    const pitches = ownCues([0, 1500, 2999].map((draw) => ({ kind: "crashContact", draw }))).map((c) => c.pitch);
    expect(pitches[0]).toBe(0.85);
    expect(pitches[1]).toBeCloseTo(1.05, 3);
    expect(pitches[2]).toBe(1.25);
  });

  it("tells a flash of the green light, and its second telling apart", () => {
    expect(cueOf({ kind: "greenFlash", again: false })).toBe("greenFlash");
    expect(cueOf({ kind: "greenFlash", again: true })).toBe("greenFlashAgain");
  });
});
