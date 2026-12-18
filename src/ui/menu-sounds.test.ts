import { describe, expect, it } from "vitest";
import { ORIGINAL_SOUND_ID, type OriginalSamples } from "../audio/original-sound";
import type { OriginalSoundChoice } from "../audio/original-sound-player";
import { byteOf, fakeOutput } from "../audio/test-support/fake-output";
import type { SoundEngine } from "../audio/sound-engine";
import { createMenuSounds } from "./menu-sounds";

const { menuSelect, menuHover, gateCue } = ORIGINAL_SOUND_ID;
/** One second of sound each. */
const SAMPLES: OriginalSamples = new Map(
  [menuSelect, menuHover, gateCue].map((id) => [id, new Uint8Array(15_160).fill(byteOf(id))] as const),
);

function setup(choice: OriginalSoundChoice | null = { samples: SAMPLES, volume: 40, improved: true }) {
  const { output, clock, starts } = fakeOutput();
  const onEngine = { output };
  const cues: string[] = [];
  const engine: SoundEngine = {
    prepare: () => undefined,
    unlock: () => undefined,
    setVolume: () => undefined,
    setHidden: () => undefined,
    update: () => undefined,
    play: (cue) => void cues.push(cue),
    dispose: () => undefined,
    output: () => onEngine.output,
  };
  const sounds = createMenuSounds(
    () => engine,
    () => choice,
  );
  return { sounds, onEngine, clock, starts, cues, ids: () => starts.map((s) => s.id) };
}

describe("the menu sounds", () => {
  it("plays the hover sound when the pointer comes to another item, and again after it left all of them", () => {
    const { sounds, ids } = setup();
    const [first, second] = [{}, {}];
    sounds.hover(first);
    sounds.hover(first);
    expect(ids()).toEqual([menuHover]);
    sounds.hover(second);
    expect(ids()).toEqual([menuHover, menuHover]);
    sounds.hover(null);
    expect(ids()).toHaveLength(2);
    sounds.hover(second);
    expect(ids()).toHaveLength(3);
  });

  it("cuts the hover sound with a click, and starts none while the click sounds", () => {
    const { sounds, clock, starts, ids } = setup();
    sounds.hover({});
    clock.nowS = 0.5;
    sounds.click();
    expect(ids()).toEqual([menuHover, menuSelect]);
    expect(starts[0]?.stoppedAtS).toBe(starts[1]?.atS);
    clock.nowS = 1;
    sounds.hover({});
    expect(ids()).toHaveLength(2);
    clock.nowS = 1.6;
    sounds.hover({});
    expect(ids()).toEqual([menuHover, menuSelect, menuHover]);
  });

  it("plays the sound of the gate for the volume test in place of the click that asked for it", () => {
    const { sounds, starts, ids } = setup();
    sounds.click();
    sounds.test();
    expect(ids()).toEqual([menuSelect, gateCue]);
    expect(starts[0]?.stoppedAtS).toBe(starts[1]?.atS);
  });

  it("does not hold a click on a closed context against the hover sounds of a new one, whose clock starts again", () => {
    const { sounds, onEngine, clock, cues } = setup(null);
    clock.nowS = 300;
    sounds.click();
    onEngine.output = fakeOutput().output;
    sounds.hover({});
    expect(cues).toEqual(["menuClick", "menuHover"]);
  });

  it("keeps a click for a context that is about to run, but no hover", () => {
    const { sounds, clock, ids } = setup();
    clock.state = "suspended";
    sounds.hover({});
    expect(ids()).toEqual([]);
    sounds.click();
    expect(ids()).toEqual([menuSelect]);
  });

  it("come from the own set without the original's, with no hover sound during a click, and the gong for the volume test", () => {
    const { sounds, clock, starts, cues } = setup(null);
    sounds.hover({});
    sounds.click();
    expect(cues).toEqual(["menuHover", "menuClick"]);
    sounds.hover({});
    sounds.test();
    expect(cues).toEqual(["menuHover", "menuClick", "greenLight"]);
    clock.nowS = 0.2;
    sounds.hover({});
    expect(cues.slice(3)).toEqual(["menuHover"]);
    expect(starts).toEqual([]);
  });
});
