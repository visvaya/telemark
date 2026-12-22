import { originalHillChoices, type HillChoice } from "../game/hill-choice";
import { readOriginalHills } from "../original/original-hills";
import type { GameFiles, GameFilesStore } from "../storage/game-files-store";

/** What the game files kept from an earlier visit gave at startup. */
export type RestoredGameFiles =
  | { kind: "none" }
  | { kind: "loaded"; files: GameFiles; hills: HillChoice[] }
  /** The stored files could not be read and are forgotten; the player has to be told. */
  | { kind: "dropped" };

/**
 * Reads the hills of the files kept from an earlier visit. Files that cannot be read are forgotten, but only while
 * they are still the ones that were loaded (see `forgetIfStill`), so a good pair another tab stored meanwhile
 * stays. A tab closed meanwhile (`wanted` false) leaves the stored files alone. A lone Dsj.dat waits for its
 * Dsj.exe, as it does at import.
 */
export async function restoreGameFiles(store: GameFilesStore, wanted: () => boolean): Promise<RestoredGameFiles> {
  const files = await store.load();
  if (!wanted() || !files.exe) return { kind: "none" };
  try {
    return { kind: "loaded", files, hills: originalHillChoices(readOriginalHills(files.exe, files.dat)) };
  } catch {
    await store.forgetIfStill(files);
    return { kind: "dropped" };
  }
}
