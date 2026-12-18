import { describe, expect, it } from "vitest";
import { PHASE } from "../sim/jump-logic";
import type { JumpSoundEvent, JumpSoundLoop } from "./jump-sound-events";
import { BASE_RATE_HZ, realRateHz } from "./original-sound";
import { ORIGINAL_SAMPLE_LENGTHS as LENGTHS } from "./test-support/original-sample-lengths";
import {
  DIRECTOR_START,
  directorFrame,
  directorFrames,
  directorMenuStop,
  directorPassed,
  directorReset,
  directorStop,
  type DirectorCommand,
  type DirectorState,
} from "./original-sound-director";

const BASE_REAL_HZ = realRateHz(BASE_RATE_HZ);
/** In the air with the flight loop still playing. */
const FLYING: DirectorState = { ...DIRECTOR_START, idleFromTick: 700 };

interface Step {
  readonly events?: readonly JumpSoundEvent[];
  readonly loop: JumpSoundLoop;
}

/** What a seek from the start of a jump leaves after passing these events, each on its frame. */
const passed = (...events: [number, JumpSoundEvent][]) =>
  directorPassed(
    DIRECTOR_START,
    events.map(([frame, event]) => ({ frame, events: [event], loop: loop(PHASE.outrun, 25) })),
  );

/** Runs frames `from..to` at one frame per tick (live play), collecting every command. */
function run(state: DirectorState, from: number, to: number, step: (frame: number) => Step) {
  const commands: DirectorCommand[] = [];
  let s = state;
  for (let frame = from; frame <= to; frame++) {
    const { events = [], loop } = step(frame);
    const out = directorFrame(s, { frame, tick: frame, events, loop, lengths: LENGTHS });
    s = out.state;
    commands.push(...out.commands);
  }
  return { state: s, commands };
}

const loop = (phase: number, speedMPerS = 0): JumpSoundLoop => ({ phase, speedMPerS, frozen: false });
const starts = (commands: readonly DirectorCommand[]) =>
  commands.flatMap((c) => (c.kind === "start" ? [[c.id, c.tick]] : []));

/**
 * The first hill's replay as the original plays it (instrumented run): the phases, speeds and moments of the
 * jump, hand-built. Inrun speed rises by 0.1 m/s per frame, the flight holds 20.8 m/s, the outrun 25.4 m/s.
 */
function firstHill(frame: number): Step {
  const events: JumpSoundEvent[] = [];
  if (frame === 25) events.push({ kind: "gateCue" });
  if (frame === 70) events.push({ kind: "start" });
  if (frame === 340) events.push({ kind: "takeoffPress" });
  if (frame === 345) events.push({ kind: "airborne" });
  if (frame === 618) events.push({ kind: "touchdown", landingPrepS: Math.fround(0.3), fell: false });
  for (const note of [681, 694, 742, 742, 761]) if (frame === note) events.push({ kind: "note", counted: true });
  if (frame === 811) events.push({ kind: "closing", disqualified: false });
  // The loop sees the phase before this frame's logic.
  if (frame <= 70) return { events, loop: loop(PHASE.gate) };
  if (frame <= 340) return { events, loop: loop(PHASE.inrun, (frame - 70) / 10) };
  if (frame < 350) return { events, loop: loop(PHASE.takeoff, 27) };
  if (frame <= 618) return { events, loop: loop(PHASE.flight, 20.8) };
  return { events, loop: loop(PHASE.outrun, 25.4) };
}

/** A clean touchdown at frame 600 after a flight at 20 m/s, then the outrun. */
const landingAt600 =
  (landingPrepS: number) =>
  (frame: number): Step => ({
    events: frame === 600 ? [{ kind: "touchdown", landingPrepS, fell: false }] : [],
    loop: loop(frame <= 600 ? PHASE.landing : PHASE.outrun, 20),
  });

const touch = (landingPrepS: number) => run(FLYING, 600, 602, landingAt600(landingPrepS));

/** Frame 700 of the outrun at a speed, the loop start passed and the channel idle. */
const outrun = (speedMPerS: number) =>
  directorFrame(
    { ...DIRECTOR_START, loopStartFrame: 0 },
    { frame: 700, tick: 700, events: [], loop: loop(PHASE.outrun, speedMPerS), lengths: LENGTHS },
  );

describe("original sound director", () => {
  it("plays the first hill's jump as the original does", () => {
    const { commands } = run(DIRECTOR_START, 1, 830, firstHill);
    const inrun = Array.from({ length: 13 }, (_, i) => [408, 90 + 20 * i]);
    expect(starts(commands)).toEqual([
      [405, 25],
      [407, 70],
      ...inrun,
      [404, 340],
      // Forced at the loop start while 404 still plays, then once a period (184 frames at 12160).
      [409, 355],
      [409, 539],
      // A telemark: touchdown, the second touch 2 frames later, the outrun loop at the touch + 10.
      [406, 618],
      [406, 620],
      [412, 630],
      [412, 671],
      // After each note the outrun loop comes back only at its loop start, not when the note ends.
      [410, 681],
      [412, 686],
      [410, 694],
      [412, 699],
      [412, 740],
      [410, 742],
      [410, 742],
      [412, 747],
      [410, 761],
      [412, 766],
      [412, 807],
      [411, 811],
      [412, 826],
    ]);
    expect(commands.filter((c) => c.kind === "stop")).toEqual([]);
    const rate = (id: number, tick: number) => {
      const command = commands.find((c) => c.kind === "start" && c.id === id && c.tick === tick);
      return command?.kind === "start" ? command.rateHz : undefined;
    };
    for (const [id, tick] of [
      [405, 25],
      [407, 70],
      [404, 340],
      [406, 618],
      [406, 620],
      [410, 742],
      [411, 811],
    ] as const)
      expect(rate(id, tick)).toBeCloseTo(BASE_REAL_HZ, 3);
    expect(rate(408, 90)).toBeCloseTo(5780.347, 3);
    expect(rate(408, 330)).toBeCloseTo(12987.013, 3);
    expect(rate(409, 355)).toBeCloseTo(12195.122, 3);
    expect(rate(412, 630)).toBeCloseTo(12820.513, 3);
  });

  it("starts the frame's sounds one after another, the later cutting the earlier", () => {
    const notes: JumpSoundEvent[] = [
      { kind: "note", counted: true },
      { kind: "note", counted: false },
    ];
    const { commands } = directorFrame(DIRECTOR_START, {
      frame: 700,
      tick: 700,
      events: notes,
      loop: loop(PHASE.outrun, 0.5),
      lengths: LENGTHS,
    });
    expect(commands).toEqual([
      { kind: "start", id: 410, rateHz: BASE_REAL_HZ, tick: 700 },
      { kind: "start", id: 410, rateHz: BASE_REAL_HZ, tick: 700 },
    ]);
  });

  it("starts the outrun loop at once, cutting the touchdown, after a landing without a telemark", () => {
    // Loop start becomes the absolute frame 10, so the periodic rule (35 frames at 15160) is active at once.
    const { commands } = run(FLYING, 600, 606, landingAt600(Math.fround(0.05)));
    expect(starts(commands)).toEqual([
      [406, 600],
      [412, 605],
    ]);
  });

  it("treats a landing preparation of 0.1 s in float32 as a telemark", () => {
    // round(7 * 0.1) = 1: the second touch one frame later.
    expect(starts(touch(Math.fround(0.1)).commands)).toEqual([
      [406, 600],
      [406, 601],
    ]);
    expect(starts(touch(Math.fround(0.0999)).commands)).toEqual([[406, 600]]);
    // round(7 * 0.5) = round(3.5) = 4.
    expect(touch(Math.fround(0.5)).state.telemarkFrame).toBe(604);
  });

  it("plays the lowest crash contact at the touchdown of a fall, and no landing", () => {
    const { commands } = directorFrame(FLYING, {
      frame: 600,
      tick: 600,
      events: [{ kind: "touchdown", landingPrepS: 0.3, fell: true }],
      loop: loop(PHASE.flight, 25),
      lengths: LENGTHS,
    });
    expect(starts(commands)).toEqual([[413, 600]]);
  });

  it("plays the outrun loop only above 1 m/s and stops the channel below it", () => {
    expect(starts(outrun(1.01).commands)).toEqual([[412, 700]]);
    // At 1 m/s the rate is written for the next period, but nothing plays and nothing stops.
    const still = outrun(1);
    expect(still.commands).toEqual([]);
    expect(still.state.nominalRateHz).toBe(5460);
    // Below it, the channel stops every frame while something plays.
    const busy = { ...DIRECTOR_START, loopStartFrame: 0, idleFromTick: 720 };
    const slow = (tick: number) =>
      directorFrame(busy, { frame: tick, tick, events: [], loop: loop(PHASE.outrun, 0.9), lengths: LENGTHS });
    expect(slow(700).commands).toEqual([{ kind: "stop", tick: 700 }]);
    expect(slow(700).state.idleFromTick).toBe(700);
    expect(slow(720).commands).toEqual([]);
  });

  it("plays one closing sound for a time-out at the gate and nothing once the jumper stands still", () => {
    const timeOut = directorFrame(DIRECTOR_START, {
      frame: 1085,
      tick: 1085,
      events: [{ kind: "disqualified" }],
      loop: loop(PHASE.gate),
      lengths: LENGTHS,
    });
    expect(timeOut.commands).toEqual([{ kind: "start", id: 411, rateHz: BASE_REAL_HZ, tick: 1085 }]);
    expect(timeOut.state.loopStartFrame).toBe(DIRECTOR_START.loopStartFrame);
    // A frozen frame skips everything: no sound, and the 411 still playing is not stopped.
    const frozen = directorFrame(timeOut.state, {
      frame: 1105,
      tick: 1086,
      events: [{ kind: "closing", disqualified: false }],
      loop: { phase: PHASE.outrun, speedMPerS: 0, frozen: true },
      lengths: LENGTHS,
    });
    expect(frozen).toEqual({ state: timeOut.state, commands: [] });
  });

  it("starts the inrun and flight loops as soon as the channel is idle", () => {
    // 404 at 340 plays to tick 386; the flight phase begins at 400, before the next period (355 + 148).
    const takeoff = (frame: number): Step => ({
      events: frame === 340 ? [{ kind: "takeoffPress" }] : [],
      loop: loop(frame < 400 ? PHASE.afterTakeoff : PHASE.flight, 25),
    });
    expect(starts(run(DIRECTOR_START, 340, 401, takeoff).commands)).toEqual([
      [404, 340],
      [409, 400],
    ]);
    // Even before the loop start, unlike the outrun loop.
    const early = { ...DIRECTOR_START, loopStartFrame: 500 };
    for (const phase of [PHASE.inrun, PHASE.flight]) {
      const out = directorFrame(early, { frame: 400, tick: 400, events: [], loop: loop(phase, 25), lengths: LENGTHS });
      expect(starts(out.commands)).toHaveLength(1);
    }
    const outrunEarly = directorFrame(early, {
      frame: 400,
      tick: 400,
      events: [],
      loop: loop(PHASE.outrun, 25),
      lengths: LENGTHS,
    });
    expect(outrunEarly.commands).toEqual([]);
  });

  it("ignores the moments the original has no sound for", () => {
    const { commands } = directorFrame(DIRECTOR_START, {
      frame: 400,
      tick: 400,
      events: [{ kind: "greenLight" }, { kind: "airborne" }, { kind: "secondTouch" }],
      loop: loop(PHASE.takeoff, 25),
      lengths: LENGTHS,
    });
    expect(commands).toEqual([]);
  });

  it("ticks at a flash of the green light and leaves the rate and the loop start to the jump", () => {
    const flash = { events: [{ kind: "greenFlash" as const, again: false }], loop: loop(PHASE.gate) };
    const told = run(DIRECTOR_START, 910, 910, () => flash);
    expect(told.commands).toEqual([{ kind: "start", id: 410, rateHz: BASE_REAL_HZ, tick: 910 }]);
    expect({ ...told.state, idleFromTick: 0 }).toEqual({ ...DIRECTOR_START, idleFromTick: 0 });
    // The jumper leaves on the next frame: the sound of the start, and the inrun loop 20 frames after it.
    const left = run(told.state, 911, 931, (frame) =>
      frame === 911 ? { events: [{ kind: "start" }], loop: loop(PHASE.gate) } : { loop: loop(PHASE.inrun, 3) },
    );
    expect(starts(left.commands)).toEqual([
      [407, 911],
      [408, 931],
    ]);
  });

  it("plays the frames of one picture frame on consecutive ticks", () => {
    const frames = Array.from({ length: 700 }, (_, i) => {
      const { events = [], loop: frameLoop } = firstHill(i + 1);
      return { frame: i + 1, events, loop: frameLoop };
    });
    let state = DIRECTOR_START;
    const commands: DirectorCommand[] = [];
    for (let i = 0; i < frames.length; i += 3) {
      const out = directorFrames(state, frames.slice(i, i + 3), i + 1, LENGTHS);
      state = out.state;
      commands.push(...out.commands);
    }
    expect({ state, commands }).toEqual(run(DIRECTOR_START, 1, 700, firstHill));
  });

  it("after the pause menu stops the channel and forces the loop on the next frame", () => {
    // Paused right after the note of frame 681, whose loop start is 686.
    const noted = run(DIRECTOR_START, 1, 682, firstHill).state;
    const paused = directorMenuStop(noted, { frame: 682, tick: 682 });
    expect(paused.state.loopStartFrame).toBe(683);
    // Resumed 30 ticks later: the outrun loop starts on the next frame instead of waiting for frame 686.
    const resumed = directorFrame(paused.state, {
      frame: 683,
      tick: 712,
      events: [],
      loop: loop(PHASE.outrun, 25.4),
      lengths: LENGTHS,
    });
    expect(starts(resumed.commands)).toEqual([[412, 712]]);
    // A stop while something plays halts it.
    const playing = run(DIRECTOR_START, 1, 400, firstHill).state;
    expect(directorMenuStop(playing, { frame: 400, tick: 400 }).commands).toEqual([{ kind: "stop", tick: 400 }]);
  });

  it("stops the channel for the replay's toolbar and keeps the loop's start", () => {
    const playing = run(DIRECTOR_START, 1, 400, firstHill).state;
    const stopped = directorStop(playing, 400);
    expect(stopped.commands).toEqual([{ kind: "stop", tick: 400 }]);
    expect(stopped.state).toEqual({ ...playing, idleFromTick: 400 });
  });

  it("puts the start values back for a new jump or a rewind and keeps the channel", () => {
    const busy: DirectorState = { nominalRateHz: 12000, loopStartFrame: 500, telemarkFrame: 620, idleFromTick: 900 };
    expect(directorReset(busy)).toEqual({
      nominalRateHz: BASE_RATE_HZ,
      loopStartFrame: 0x7fffffff,
      telemarkFrame: 0x7fffffff,
      idleFromTick: 900,
    });
  });

  describe("the frames a seek passes in silence", () => {
    it("set the loop start at the start and at a landing, and at a telemark its second touch", () => {
      expect(passed([70, { kind: "start" }])).toEqual({ ...DIRECTOR_START, loopStartFrame: 90 });
      const telemark = passed([70, { kind: "start" }], [618, { kind: "touchdown", fell: false, landingPrepS: 0.3 }]);
      expect(telemark).toEqual({ ...DIRECTOR_START, telemarkFrame: 620, loopStartFrame: 630 });
      const twoFeet = passed([618, { kind: "touchdown", fell: false, landingPrepS: 0 }]);
      expect(twoFeet).toEqual({ ...DIRECTOR_START, loopStartFrame: 10 });
    });

    it("set nothing at a fall, a takeoff or a note, nor without frames", () => {
      expect(passed()).toEqual(DIRECTOR_START);
      expect(
        passed(
          [340, { kind: "takeoffPress" }],
          [618, { kind: "touchdown", fell: true, landingPrepS: 0.3 }],
          [681, { kind: "note", counted: true }],
        ),
      ).toEqual(DIRECTOR_START);
    });
  });

  it("plays a crash contact at 10000 Hz plus the draw and lets the outrun loop back 15 frames later", () => {
    const sliding = { ...DIRECTOR_START, idleFromTick: 0 };
    const out = directorFrame(sliding, {
      frame: 730,
      tick: 730,
      events: [{ kind: "crashContact", draw: 1500 }],
      loop: loop(PHASE.crash, 12),
      lengths: LENGTHS,
    });
    expect(out.commands).toEqual([{ kind: "start", id: 413, rateHz: realRateHz(11_500), tick: 730 }]);
    expect(out.state.nominalRateHz).toBe(11_500);
    expect(out.state.loopStartFrame).toBe(745);
  });
});
