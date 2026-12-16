import { describe, expect, it } from "vitest";
import type { JumpSoundFrame } from "../audio/jump-sound-events";
import { ORIGINAL_SOUND_ID, type OriginalSamples, type OriginalSoundId } from "../audio/original-sound";
import type { Mix } from "../audio/sound-mix";
import type { BufferLike, NodeLike, SoundEngine, SoundOutput } from "../audio/sound-engine";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, presentationFrame, startTrainingJump, type TrainingJump } from "../game/training-session";
import { PHASE } from "../sim/jump-logic";
import { makeBot } from "../sim/test-support/synthetic";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { stepJump } from "./jump-round";
import { createJumpSounds, originalSoundChoice, type OriginalSoundChoice } from "./jump-sounds";

/** Each sample is one byte value of its own, so a rendering tells which sample it is (at volume 40, the unit gain). */
const byteOf = (id: OriginalSoundId) => id - 300;
const SAMPLES: OriginalSamples = new Map(
  Object.values(ORIGINAL_SOUND_ID).map((id) => [id, new Uint8Array(2000).fill(byteOf(id))] as const),
);
const ORIGINAL: OriginalSoundChoice = { samples: SAMPLES, volume: 40 };
const TICK_S = 1 / 70;

/** An engine whose output records what the player starts and stops, and whose clock the test moves. */
function fakeEngine() {
  const clock = { nowS: 0, state: "running", unlocked: true };
  const starts: { id: number; atS: number }[] = [];
  const stops: number[] = [];
  const cues: string[] = [];
  const mixes: Mix[] = [];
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
        let buffer: BufferLike | null = null;
        return {
          get buffer() {
            return buffer;
          },
          set buffer(b: BufferLike | null) {
            buffer = b;
          },
          connect: (_to: NodeLike) => undefined,
          start: (atS: number) => {
            const first = buffer?.getChannelData(0)[0] ?? 0;
            starts.push({ id: Math.round(first * 128 + 128) + 300, atS });
          },
          stop: (atS: number) => void stops.push(atS),
        };
      },
    },
  };
  const engine: SoundEngine = {
    prepare: () => undefined,
    unlock: () => undefined,
    setEnabled: () => undefined,
    setHidden: () => undefined,
    update: (mix) => void mixes.push(mix),
    play: (cue) => void cues.push(cue),
    dispose: () => undefined,
    output: () => (clock.unlocked ? output : null),
  };
  return { engine, clock, starts, stops, cues, mixes };
}

const hill = OWN_HILLS[0];

/** A clean jump with a telemark by the bot of the pixel tests, one simulation frame per tick of the clock. */
function botJump() {
  if (!hill) throw new Error("no hill");
  let jump: TrainingJump = startTrainingJump(hill, 3);
  const bot = makeBot(
    hill.profile,
    { startFrame: 70, takeoffLeadM: 3, landingHeightM: 2, leanPattern: () => 0 },
    () => jump.state,
  );
  return {
    now: () => jump,
    step: () => {
      const stepped = stepJump(jump, { steps: 1, leftHeld: false, record: undefined }, (logic) => bot(logic.frame + 1));
      jump = stepped.jump;
      return stepped;
    },
  };
}

const distinct = (ids: readonly number[]) => ids.filter((id, i) => id !== ids[i - 1]);

/** The original's sounds of a bot jump on a fake engine, driven one simulation frame per tick of its clock. */
function originalJump() {
  const fake = fakeEngine();
  const sounds = createJumpSounds(
    () => fake.engine,
    () => ORIGINAL,
  );
  const jump = botJump();
  const toFrame = (frame: number) => {
    while (presentationFrame(jump.now()) < frame) {
      sounds.step(jump.step().frames);
      fake.clock.nowS += TICK_S;
    }
  };
  return { fake, sounds, jump, toFrame };
}

describe("the sounds of a jump with the original's samples", () => {
  it("play the original's channel on the clock of the context and nothing of the own set", () => {
    const fake = fakeEngine();
    const sounds = createJumpSounds(
      () => fake.engine,
      () => ORIGINAL,
    );
    const jump = botJump();
    while (!(isJumpOver(jump.now()) && jump.now().framesAfterEnd >= 300)) {
      const stepped = jump.step();
      sounds.step(stepped.frames);
      sounds.play(stepped.jump.state, stepped.touchdown?.newRecord === true, null);
      fake.clock.nowS += TICK_S;
    }
    const ids = distinct(fake.starts.map((s) => s.id));
    expect(ids.slice(0, 4)).toEqual([405, 407, 408, 404]);
    for (const id of [409, 406, 412, 410, 411]) expect(ids).toContain(id);
    // Each sound on a whole tick a moment after the frame that started it.
    for (const { atS } of fake.starts) expect(Math.abs(atS * 70 - Math.round(atS * 70))).toBeLessThan(1e-9);
    // Not a cue, not the record jingle, and the continuous layers kept silent.
    expect(fake.cues).toEqual([]);
    for (const mix of fake.mixes) {
      expect([mix.rumble.gain, mix.skis.gain, mix.air.gain, mix.wind.gain]).toEqual([0, 0, 0, 0]);
    }
  });

  it("stop the channel at the pause menu and play the loop again on the frame after it", () => {
    const fake = fakeEngine();
    const sounds = createJumpSounds(
      () => fake.engine,
      () => ORIGINAL,
    );
    const jump = botJump();
    // On the inrun, with the inrun loop playing.
    while (presentationFrame(jump.now()) < 100) {
      sounds.step(jump.step().frames);
      sounds.play(jump.now().state, false, null);
      fake.clock.nowS += TICK_S;
    }
    sounds.play(jump.now().state, false, "menu");
    expect(fake.stops.at(-1)).toBeCloseTo(Math.ceil((fake.clock.nowS + 0.01) * 70) / 70, 9);
    // A second paused frame stops nothing more.
    const stopsWhilePaused = fake.stops.length;
    fake.clock.nowS += 1;
    sounds.play(jump.now().state, false, "menu");
    expect(fake.stops).toHaveLength(stopsWhilePaused);
    // Back from the pause: the inrun loop on the very next frame, not at its next period.
    sounds.play(jump.now().state, false, null);
    const before = fake.starts.length;
    sounds.step(jump.step().frames);
    expect(fake.starts.slice(before).map((s) => s.id)).toEqual([408]);
  });

  it("stop the channel for a hidden page and for a seek in a replay", () => {
    const { fake, sounds, toFrame } = originalJump();
    // A start cuts what plays too, so the stops are counted from the moment.
    toFrame(100);
    const beforeHush = fake.stops.length;
    sounds.hush();
    expect(fake.stops).toHaveLength(beforeHush + 1);
    toFrame(130);
    const beforeSeek = fake.stops.length;
    sounds.skipTo(false, { frame: 60, rewound: true, passed: [] });
    expect(fake.stops).toHaveLength(beforeSeek + 1);
  });

  it("stop the channel for the replay's pause button and keep the loop's period", () => {
    const pauseAt = (run: ReturnType<typeof originalJump>, pause: "menu" | "toolbar") => {
      run.toFrame(101);
      const before = run.fake.stops.length;
      run.sounds.play(run.jump.now().state, false, pause);
      expect(run.fake.stops).toHaveLength(before + 1);
      run.sounds.play(run.jump.now().state, false, null);
    };
    const plain = originalJump();
    const toolbar = originalJump();
    pauseAt(toolbar, "toolbar");
    const menu = originalJump();
    pauseAt(menu, "menu");
    for (const run of [plain, toolbar, menu]) run.toFrame(160);
    // Once the loop has come back on the idle channel, it restarts when its period comes round from the loop start:
    // the one of the jump after the pause button, the frame after the menu.
    const later = (run: ReturnType<typeof originalJump>) => run.fake.starts.filter((one) => one.atS > 120 * TICK_S);
    expect(later(plain).length).toBeGreaterThan(1);
    expect(later(toolbar)).toEqual(later(plain));
    expect(later(menu)).not.toEqual(later(plain));
  });

  it("stop the channel for a new jump, so nothing of the jump before plays over it", () => {
    const { fake, sounds, toFrame } = originalJump();
    toFrame(100);
    const before = fake.stops.length;
    sounds.reset();
    expect(fake.stops.slice(before)).toEqual([Math.ceil((fake.clock.nowS + 0.01) * 70) / 70]);
  });

  it("never schedule a sound before one already scheduled, however many frames come at once", () => {
    const { fake, sounds, jump, toFrame } = originalJump();
    toFrame(90);
    // Ten picture frames of eight simulation frames each, while the clock of the context stands still.
    for (let batch = 0; batch < 10; batch++) {
      sounds.step(Array.from({ length: 8 }, () => jump.step().frames).flat());
    }
    const times = fake.starts.map((s) => s.atS);
    expect(times.length).toBeGreaterThan(3);
    expect(times).toEqual(times.toSorted((a, b) => a - b));
  });

  it("after a seek play the loop of the phase reached on the next frame, the outrun's too", () => {
    const { fake, sounds, jump, toFrame } = originalJump();
    while (jump.now().state.logic.phase < PHASE.outrun || jump.now().state.jumper.speedMPerS <= 1) {
      toFrame(presentationFrame(jump.now()) + 1);
    }
    // As a seek back from later in the replay: the jump played again in silence up to this frame.
    sounds.skipTo(false, { frame: presentationFrame(jump.now()), rewound: true, passed: [] });
    const before = fake.starts.length;
    toFrame(presentationFrame(jump.now()) + 1);
    expect(fake.starts.slice(before).map((one) => one.id)).toEqual([412]);
  });

  it("give the player nothing before a gesture, and the sound of the start once the context runs", () => {
    const { fake, sounds, toFrame } = originalJump();
    fake.clock.unlocked = false;
    toFrame(60);
    sounds.hush();
    expect([fake.starts, fake.stops]).toEqual([[], []]);
    // The tap that starts the jump asks the context to start; it runs only a moment later.
    fake.clock.unlocked = true;
    fake.clock.state = "suspended";
    toFrame(75);
    expect(fake.starts).toEqual([]);
    fake.clock.state = "running";
    toFrame(76);
    expect(fake.starts[0]?.id).toBe(407);
  });

  it("follow every frame before the first gesture, so the loop of the phase plays from it, the outrun's too", () => {
    const { fake, jump, toFrame } = originalJump();
    fake.clock.unlocked = false;
    while (jump.now().state.logic.phase < PHASE.outrun || jump.now().state.jumper.speedMPerS <= 1) {
      toFrame(presentationFrame(jump.now()) + 1);
    }
    expect(fake.starts).toEqual([]);
    fake.clock.unlocked = true;
    toFrame(presentationFrame(jump.now()) + 1);
    expect(fake.starts.map((one) => one.id)).toEqual([412]);
  });

  it("cut what the context held when it stopped, once it runs again", () => {
    const { fake, sounds, jump, toFrame } = originalJump();
    // The inrun loop plays when the context stops (an interruption), and the game pauses meanwhile.
    toFrame(100);
    fake.clock.state = "suspended";
    sounds.play(jump.now().state, false, "menu");
    sounds.play(jump.now().state, false, null);
    const before = fake.stops.length;
    fake.clock.state = "running";
    sounds.reset();
    expect(fake.stops.slice(before)).toEqual([Math.ceil((fake.clock.nowS + 0.01) * 70) / 70]);
  });

  it("hold at most one sound while the context waits to run, however many frames pass", () => {
    const { fake, toFrame } = originalJump();
    fake.clock.state = "suspended";
    toFrame(300);
    expect(fake.starts.length).toBeLessThanOrEqual(1);
  });

  it("let the lead of a batch of frames shrink back to the clock's", () => {
    const { fake, sounds, jump, toFrame } = originalJump();
    toFrame(90);
    sounds.step(Array.from({ length: 8 }, () => jump.step().frames).flat());
    toFrame(150);
    const before = fake.stops.length;
    sounds.reset();
    expect(fake.stops.slice(before)).toEqual([Math.ceil((fake.clock.nowS + 0.01) * 70) / 70]);
  });

  it("keep the ticks given when a picture frame brings no simulation frame", () => {
    const { fake, sounds, jump, toFrame } = originalJump();
    toFrame(90);
    const lastTick = Math.ceil((fake.clock.nowS + 0.01) * 70) + 2;
    sounds.step(Array.from({ length: 3 }, () => jump.step().frames).flat());
    sounds.step([]);
    const before = fake.stops.length;
    sounds.reset();
    expect(fake.stops.slice(before)).toEqual([lastTick / 70]);
  });

  it("after a seek between the two touches of a telemark play the second one", () => {
    const { fake, sounds, jump, toFrame } = originalJump();
    // The replay played again in silence up to the frame after the first touch.
    const passed: JumpSoundFrame[] = [];
    const touchdown = () =>
      passed.find((f) => f.events.some((e) => e.kind === "touchdown" && !e.fell && e.landingPrepS > 0.25));
    while (touchdown() === undefined && !isJumpOver(jump.now())) passed.push(...jump.step().frames);
    // A preparation above 0.25 s puts the second touch at least two frames after the first.
    const first = touchdown()?.frame ?? 0;
    expect(first).toBeGreaterThan(0);
    sounds.skipTo(false, { frame: first, rewound: true, passed });
    const before = fake.starts.length;
    toFrame(first + 4);
    expect(fake.starts.slice(before).map((one) => one.id)).toContain(406);
  });

  it("play the own set when the original's are not chosen", () => {
    const fake = fakeEngine();
    const sounds = createJumpSounds(
      () => fake.engine,
      () => null,
    );
    const jump = botJump();
    while (presentationFrame(jump.now()) < 80) sounds.step(jump.step().frames);
    expect(fake.cues).toEqual(["start"]);
    expect(fake.starts).toEqual([]);
  });
});

describe("the choice of the sound set", () => {
  it("is the original's only when the player chose it and its samples are there", () => {
    expect(originalSoundChoice(DEFAULT_SETTINGS, SAMPLES)).toBeNull();
    const chosen = { ...DEFAULT_SETTINGS, soundSet: "original" as const, originalVolume: 70 };
    expect(originalSoundChoice(chosen, null)).toBeNull();
    expect(originalSoundChoice(chosen, SAMPLES)).toEqual({ samples: SAMPLES, volume: 70 });
  });
});
