import { originalHillChoices, type HillChoice } from "../game/hill-choice";
import { readOriginalHills } from "../original/original-hills";
import type { GameFiles, GameFilesStore } from "../storage/game-files-store";
import { readHillsWithDats } from "./game-files-choice";

/** What the game files kept from an earlier visit gave at startup. */
export type RestoredGameFiles =
  | { kind: "none" }
  | { kind: "loaded"; files: GameFiles; hills: HillChoice[] }
  /** The stored files could not be read and are forgotten; the player has to be told. */
  | { kind: "dropped" };

/**
 * Reads the hills of the files kept from an earlier visit. Files that cannot be read are forgotten, but only while
 * they are still the ones that were loaded (see `forgetIfStill`), so a good pair another tab stored meanwhile
 * stays. A tab closed meanwhile (`wanted` false) leaves the stored files alone. A lone Dsj.dat comes back with no
 * hills so the app keeps it until Dsj.exe is chosen.
 */
export async function restoreGameFiles(store: GameFilesStore, wanted: () => boolean): Promise<RestoredGameFiles> {
  const files = await store.load();
  if (!wanted()) return { kind: "none" };
  if (!files.exe) return files.dat ? { kind: "loaded", files, hills: [] } : { kind: "none" };
  const read = readHillsWithDats(files.exe, [files.dat], (exe, dat) =>
    originalHillChoices(readOriginalHills(exe, dat)),
  );
  if (read === null) {
    await store.forgetIfStill(files);
    return { kind: "dropped" };
  }
  const kept: GameFiles = read.dat === undefined ? { exe: files.exe } : { exe: files.exe, dat: read.dat };
  return { kind: "loaded", files: kept, hills: read.hills };
}
