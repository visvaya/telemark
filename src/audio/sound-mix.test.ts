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
    expect(soundMix(base).air.gain).toBe(0);
    expect(soundMix({ ...base, windMPerS: 4 }).wind.gain).toBeGreaterThan(soundMix(base).wind.gain);
    expect(soundMix(base).wind.gain).toBeGreaterThan(0);
  });

  it("goes quiet when paused", () => {
    const mix = soundMix({ ...base, airborne: true, airSpeedMPerS: 25, windMPerS: 4, paused: true });
    expect([mix.rumble.gain, mix.skis.gain, mix.air.gain, mix.wind.gain]).toEqual([0, 0, 0, 0]);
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
    expect(cueOf({ kind: "closing" })).toBeNull();
    expect(cueOf({ kind: "gateCue" })).toBeNull();
  });

  it("buzzes only for the sounds the phone feels, and keeps the order of the moments", () => {
    expect(
      ownCues([{ kind: "start" }, { kind: "takeoffPress" }, { kind: "closing" }, { kind: "note", counted: true }]),
    ).toEqual([
      { cue: "start", buzz: "start" },
      { cue: "push", buzz: null },
      { cue: "noteCounted", buzz: null },
    ]);
  });

  it("ticks the start time only in the last seconds", () => {
    expect(cueOf({ kind: "countdownTick", secondsLeft: 6 })).toBeNull();
    expect(cueOf({ kind: "countdownTick", secondsLeft: 5 })).toBe("countdown");
    expect(cueOf({ kind: "countdownTick", secondsLeft: 1 })).toBe("countdown");
  });
});
