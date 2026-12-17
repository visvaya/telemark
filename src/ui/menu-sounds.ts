import {
  BASE_RATE_HZ,
  ORIGINAL_SOUND_ID,
  playedBytes,
  realRateHz,
  type OriginalSoundId,
} from "../audio/original-sound";
import { createPlayerKeeper, type OriginalSoundChoice } from "../audio/original-sound-player";
import { CUE_AHEAD_S, type SoundOutput } from "../audio/sound-engine";

const MENU_RATE_HZ = realRateHz(BASE_RATE_HZ);

export interface MenuSounds {
  /** The pointer is over `item`, or over none of them (null). */
  hover(item: object | null): void;
  /** An item was clicked. */
  click(): void;
  /** Plays the sound of the gate, as the Test of the original's sound setup does. */
  test(): void;
}

/**
 * The sounds of the original's menus, on one channel (docs/original-sound.md, section 4): a click cuts whatever
 * plays, and no hover sound starts while a click sounds. The game's own set has none, so it stays silent here.
 */
export function createMenuSounds(
  output: () => SoundOutput | null,
  original: () => OriginalSoundChoice | null,
): MenuSounds {
  const playerOn = createPlayerKeeper();
  let hovered: object | null = null;
  /** Until when, on the context's clock, the latest sound keeps hover sounds from starting. */
  let busyUntilS = 0;
  const play = (id: OriginalSoundId): void => {
    const out = output();
    const choice = original();
    if (!out || !choice) return;
    const now = out.context.currentTime;
    if (id === ORIGINAL_SOUND_ID.menuHover) {
      // A context that does not run yet would play it late, when the pointer is long elsewhere.
      if (out.context.state !== "running" || now < busyUntilS) return;
    } else {
      busyUntilS = now + CUE_AHEAD_S + playedBytes(choice.samples.get(id)?.length ?? 0) / MENU_RATE_HZ;
    }
    playerOn(out, choice).start(id, MENU_RATE_HZ, now + CUE_AHEAD_S);
  };
  return {
    hover(item) {
      if (item === hovered) return;
      hovered = item;
      if (item) play(ORIGINAL_SOUND_ID.menuHover);
    },
    click: () => play(ORIGINAL_SOUND_ID.menuSelect),
    test: () => play(ORIGINAL_SOUND_ID.gateCue),
  };
}
