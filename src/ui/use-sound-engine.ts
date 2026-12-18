import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { OriginalSamples } from "../audio/original-sound";
import type { OriginalSoundChoice } from "../audio/original-sound-player";
import { createSoundEngine, type SoundEngine } from "../audio/sound-engine";
import type { Settings } from "../storage/save-data";
import { originalSoundChoice } from "./jump-sounds";
import { createMenuSounds, type MenuSounds } from "./menu-sounds";
import { listenToMenus } from "./menu-sound-listeners";

/** Stops the engine's context while the page is hidden; returns what ends it. */
function followPageVisibility(engine: SoundEngine): () => void {
  const onVisibility = () => engine.setHidden(document.hidden);
  document.addEventListener("visibilitychange", onVisibility);
  return () => document.removeEventListener("visibilitychange", onVisibility);
}

/** The page's one sound engine while something on the screen may sound (`wanted`); it only listens to the game. */
function useSoundEngine(wanted: boolean, enabled: boolean): RefObject<SoundEngine | null> {
  const soundRef = useRef<SoundEngine | null>(null);
  const enabledRef = useRef(enabled);
  useLayoutEffect(() => {
    enabledRef.current = enabled;
    soundRef.current?.setEnabled(enabled);
  }, [enabled]);
  // In the layout phase, so before the effect of the jump screen starts the clock of its loop: creating the context
  // later, inside the first press, stalled the jump.
  useLayoutEffect(() => {
    if (!wanted) return undefined;
    const engine = createSoundEngine();
    engine.setEnabled(enabledRef.current);
    engine.prepare();
    soundRef.current = engine;
    const unlock = () => engine.unlock();
    // Browsers start audio only after a gesture. On iOS a touch counts when the finger lifts (touchend,
    // pointerup), not when it lands, so all of these are listened to.
    const gestures = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;
    for (const g of gestures) window.addEventListener(g, unlock, { capture: true });
    const unfollow = followPageVisibility(engine);
    return () => {
      unfollow();
      for (const g of gestures) window.removeEventListener(g, unlock, { capture: true });
      soundRef.current = null;
      engine.dispose();
    };
  }, [wanted]);
  return soundRef;
}

/** The sounds of the page, for its screens. */
export interface PageSounds {
  /** The engine the jumps play on; on a jump screen it is there before the jump loop starts. */
  readonly soundRef: RefObject<SoundEngine | null>;
  /** The original's sounds when the player chose them and their samples are there; null for the own set. */
  readonly original: OriginalSoundChoice | null;
  /** Plays the original's sound of the gate at the volume chosen. */
  readonly onTest: () => void;
}

/**
 * One sound engine for the page: on a jump screen, and with the original's sounds on every screen, since its menus
 * sound too.
 */
export function usePageSounds(
  screen: string,
  settings: Pick<Settings, "sound" | "soundSet" | "originalVolume" | "originalImproved">,
  samples: OriginalSamples | null,
): PageSounds {
  const onJumpScreen = screen === "jump" || screen === "contest-jump";
  const original = originalSoundChoice(settings, samples);
  const menusSound = original !== null;
  const soundRef = useSoundEngine(onJumpScreen || menusSound, settings.sound);
  const choiceRef = useRef(original);
  useEffect(() => {
    choiceRef.current = original;
  });
  const menuRef = useRef<MenuSounds | null>(null);
  useEffect(() => {
    if (!menusSound) return undefined;
    const menu = createMenuSounds(
      () => soundRef.current?.output() ?? null,
      () => choiceRef.current,
    );
    menuRef.current = menu;
    const stop = listenToMenus(document, menu);
    return () => {
      stop();
      menuRef.current = null;
    };
  }, [menusSound, soundRef]);
  return { soundRef, original, onTest: () => menuRef.current?.test() };
}
