import { describe, expect, it } from "vitest";
import { ORIGINAL_SOUND_ID, type OriginalSamples } from "../audio/original-sound";
import type { OriginalSoundChoice } from "../audio/original-sound-player";
import { byteOf, fakeOutput } from "../audio/test-support/fake-output";
import { createMenuSounds } from "./menu-sounds";

const { menuSelect, menuHover, gateCue } = ORIGINAL_SOUND_ID;
/** One second of sound each. */
const SAMPLES: OriginalSamples = new Map(
  [menuSelect, menuHover, gateCue].map((id) => [id, new Uint8Array(15_160).fill(byteOf(id))] as const),
);

function setup(choice: OriginalSoundChoice | null = { samples: SAMPLES, volume: 40, improved: true }) {
  const { output, clock, starts } = fakeOutput();
  const sounds = createMenuSounds(
    () => output,
    () => choice,
  );
  return { sounds, clock, starts, ids: () => starts.map((s) => s.id) };
}

describe("the original's menu sounds", () => {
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

  it("keeps a click for a context that is about to run, but no hover", () => {
    const { sounds, clock, ids } = setup();
    clock.state = "suspended";
    sounds.hover({});
    expect(ids()).toEqual([]);
    sounds.click();
    expect(ids()).toEqual([menuSelect]);
  });

  it("is silent with the game's own sounds", () => {
    const { sounds, starts } = setup(null);
    sounds.hover({});
    sounds.click();
    sounds.test();
    expect(starts).toEqual([]);
  });
});
