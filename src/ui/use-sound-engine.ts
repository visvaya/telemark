import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { OriginalSamples } from "../audio/original-sound";
import type { OriginalSoundChoice } from "../audio/original-sound-player";
import { createSoundEngine, type SoundEngine } from "../audio/sound-engine";
import { VOLUME_MAX, type Settings } from "../storage/save-data";
import { originalSoundChoice } from "./jump-sounds";
import { createMenuSounds, type MenuSounds } from "./menu-sounds";
import { listenToMenus } from "./menu-sound-listeners";

/** Stops the engine's context while the page is hidden; returns what ends it. */
function followPageVisibility(engine: SoundEngine): () => void {
  const onVisibility = () => engine.setHidden(document.hidden);
  document.addEventListener("visibilitychange", onVisibility);
  return () => document.removeEventListener("visibilitychange", onVisibility);
}

/**
 * The page's one sound engine while something on the screen may sound (`wanted`); it only listens to the game. Its
 * context is made by the first gesture, or before one where the screen sounds by itself (`early`) and when the sound
 * is switched on again. Not when the page loads: the sound counts as on until the save is read.
 */
function useSoundEngine(wanted: boolean, early: boolean, volume: number): RefObject<SoundEngine | null> {
  const soundRef = useRef<SoundEngine | null>(null);
  const volumeRef = useRef(volume);
  useLayoutEffect(() => {
    volumeRef.current = volume;
    soundRef.current?.setVolume(volume);
  }, [volume]);
  useLayoutEffect(() => {
    if (!wanted) return undefined;
    const engine = createSoundEngine();
    engine.setVolume(volumeRef.current);
    soundRef.current = engine;
    const unlock = () => engine.unlock();
    // Browsers start audio only after a gesture. On iOS a touch counts when the finger lifts (touchend,
    // pointerup), not when it lands, so all of these are listened to.
    const gestures = ["pointerdown", "pointerup", "touchend", "click", "keydown"] as const;
    for (const g of gestures) globalThis.addEventListener(g, unlock, { capture: true });
    const unfollow = followPageVisibility(engine);
    return () => {
      unfollow();
      for (const g of gestures) globalThis.removeEventListener(g, unlock, { capture: true });
      soundRef.current = null;
      engine.dispose();
    };
  }, [wanted]);
  // In the layout phase, so before the effect of the jump screen starts the clock of its loop: creating the context
  // later, inside the first press, stalled the jump.
  const wasOff = useRef(false);
  useLayoutEffect(() => {
    if (!wanted) wasOff.current = true;
    // The switch may come from another window of the game; a hidden one would run its context unheard.
    else if (early || (wasOff.current && !document.hidden)) soundRef.current?.prepare();
  }, [wanted, early]);
  return soundRef;
}

/** The sounds of the page, for its screens. */
export interface PageSounds {
  /** The engine the jumps play on; on a jump screen it is there before the jump loop starts. */
  readonly soundRef: RefObject<SoundEngine | null>;
  /** The original's sounds when the player chose them and their samples are there; null for the own set. */
  readonly original: OriginalSoundChoice | null;
  /** Plays the chosen set's sound of the gate at the volume chosen. */
  readonly onTest: () => void;
}

/**
 * One sound engine for the page: on a jump screen, and on every screen while the sound is on, since the menus sound too.
 */
export function usePageSounds(
  screen: string,
  settings: Pick<Settings, "sound" | "soundSet" | "ownVolume" | "originalVolume" | "originalImproved">,
  samples: OriginalSamples | null,
  roomJump = false,
): PageSounds {
  const onJumpScreen = screen === "jump" || screen === "contest-jump" || screen === "challenge-jump" || roomJump;
  const original = originalSoundChoice(settings, samples);
  // The original's samples carry their own volume.
  const masterVolume = original ? 1 : settings.ownVolume / VOLUME_MAX;
  const soundRef = useSoundEngine(onJumpScreen || settings.sound, onJumpScreen, settings.sound ? masterVolume : 0);
  const choiceRef = useRef(original);
  useEffect(() => {
    choiceRef.current = original;
  });
  const menuRef = useRef<MenuSounds | null>(null);
  useEffect(() => {
    const menu = createMenuSounds(
      () => soundRef.current,
      () => choiceRef.current,
    );
    menuRef.current = menu;
    const stop = listenToMenus(document, menu);
    return () => {
      stop();
      menuRef.current = null;
    };
  }, [soundRef]);
  return { soundRef, original, onTest: () => menuRef.current?.test() };
}
