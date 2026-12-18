import {
  BASE_RATE_HZ,
  ORIGINAL_SOUND_ID,
  playedBytes,
  realRateHz,
  type OriginalSoundId,
} from "../audio/original-sound";
import { createPlayerKeeper, type OriginalSoundChoice } from "../audio/original-sound-player";
import { CUE_AHEAD_S, type SoundEngine } from "../audio/sound-engine";

const MENU_RATE_HZ = realRateHz(BASE_RATE_HZ);
/** How long the own set's click keeps hover sounds from starting. */
const OWN_CLICK_S = 0.1;

export interface MenuSounds {
  /** The pointer is over `item`, or over none of them (null). */
  hover(item: object | null): void;
  /** An item was clicked. */
  click(): void;
  /** Plays the chosen set's sound of the gate, as the Test of the original's sound setup does. */
  test(): void;
}

/**
 * The sounds of the menus, from the own set or the original's samples while `original` gives them. The original's
 * play on one channel (docs/original-sound.md, section 4): a click cuts whatever plays. In both sets no hover sound
 * starts while a click sounds.
 */
export function createMenuSounds(
  engine: () => SoundEngine | null,
  original: () => OriginalSoundChoice | null,
): MenuSounds {
  const playerOn = createPlayerKeeper();
  let hovered: object | null = null;
  /** Until when the latest sound keeps hover sounds from starting, on the clock of the context it plays on. */
  let busy: { readonly context: object; readonly untilS: number } | null = null;
  const play = (id: OriginalSoundId): void => {
    const out = engine()?.output();
    const choice = original();
    if (!out) return;
    const now = out.context.currentTime;
    if (id === ORIGINAL_SOUND_ID.menuHover) {
      // A context that does not run yet would play it late, when the pointer is long elsewhere.
      if (out.context.state !== "running" || (busy?.context === out.context && now < busy.untilS)) return;
    } else {
      const soundsS = choice ? playedBytes(choice.samples.get(id)?.length ?? 0) / MENU_RATE_HZ : OWN_CLICK_S;
      busy = { context: out.context, untilS: now + CUE_AHEAD_S + soundsS };
    }
    if (choice) playerOn(out, choice).start(id, MENU_RATE_HZ, now + CUE_AHEAD_S);
    else engine()?.play(id === ORIGINAL_SOUND_ID.menuHover ? "menuHover" : "menuClick");
  };
  return {
    hover(item) {
      if (item === hovered) return;
      hovered = item;
      if (item) play(ORIGINAL_SOUND_ID.menuHover);
    },
    click: () => play(ORIGINAL_SOUND_ID.menuSelect),
    test: () => {
      if (original()) play(ORIGINAL_SOUND_ID.gateCue);
      else engine()?.play("greenLight");
    },
  };
}
