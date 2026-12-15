import { describe, expect, it } from "vitest";
import { ORIGINAL_SOUND_ID, type OriginalSamples, type OriginalSoundId } from "../audio/original-sound";
import type { Mix } from "../audio/sound-mix";
import type { BufferLike, NodeLike, SoundEngine, SoundOutput } from "../audio/sound-engine";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, presentationFrame, startTrainingJump, type TrainingJump } from "../game/training-session";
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
  const clock = { nowS: 0 };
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
    output: () => output,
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
      sounds.play(stepped.jump.state, stepped.touchdown?.newRecord === true, false);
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

  it("stop the channel when the game pauses and play the loop again on the frame after it", () => {
    const fake = fakeEngine();
    const sounds = createJumpSounds(
      () => fake.engine,
      () => ORIGINAL,
    );
    const jump = botJump();
    // On the inrun, with the inrun loop playing.
    while (presentationFrame(jump.now()) < 100) {
      sounds.step(jump.step().frames);
      sounds.play(jump.now().state, false, false);
      fake.clock.nowS += TICK_S;
    }
    sounds.play(jump.now().state, false, true);
    expect(fake.stops.at(-1)).toBeCloseTo(Math.ceil((fake.clock.nowS + 0.01) * 70) / 70, 9);
    // A second paused frame stops nothing more.
    const stopsWhilePaused = fake.stops.length;
    fake.clock.nowS += 1;
    sounds.play(jump.now().state, false, true);
    expect(fake.stops).toHaveLength(stopsWhilePaused);
    // Back from the pause: the inrun loop on the very next frame, not at its next period.
    sounds.play(jump.now().state, false, false);
    const before = fake.starts.length;
    sounds.step(jump.step().frames);
    expect(fake.starts.slice(before).map((s) => s.id)).toEqual([408]);
  });

  it("stop the channel for a hidden page and for a seek in a replay", () => {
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
    // A start cuts what plays too, so the stops are counted from the moment.
    toFrame(100);
    const beforeHush = fake.stops.length;
    sounds.hush();
    expect(fake.stops).toHaveLength(beforeHush + 1);
    toFrame(130);
    const beforeSeek = fake.stops.length;
    sounds.skipTo(false, { frame: 60, rewound: true });
    expect(fake.stops).toHaveLength(beforeSeek + 1);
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
