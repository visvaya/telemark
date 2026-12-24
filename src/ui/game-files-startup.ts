import { originalHillChoices, type HillChoice } from "../game/hill-choice";
import { readOriginalHills } from "../original/original-hills";
import type { GameFiles, GameFilesStore } from "../storage/game-files-store";
import { gameFilesOutcome, readHillsWithDats } from "./game-files-choice";

/** What the game files kept from an earlier visit gave at startup. */
export type RestoredGameFiles =
  | { kind: "none" }
  | { kind: "loaded"; files: GameFiles; hills: HillChoice[] }
  /** The stored Dsj.exe could not be read and is forgotten; the player has to be told. `files` is what stays. */
  | { kind: "dropped"; files: GameFiles };

const hillsOfFiles = (exe: Uint8Array, dat: Uint8Array | undefined): HillChoice[] =>
  originalHillChoices(readOriginalHills(exe, dat));

/**
 * Reads the hills of the files kept from an earlier visit. A Dsj.exe that cannot be read is forgotten, but only
 * while it is still the one that was loaded (see `forgetExeIfStill`), so a good one another tab stored meanwhile
 * stays. A tab closed meanwhile (`wanted` false) leaves the stored files alone. A lone Dsj.dat comes back with no
 * hills so the app keeps it until Dsj.exe is chosen. A Dsj.dat of no use stays among the files, as it stays stored.
 */
export async function restoreGameFiles(store: GameFilesStore, wanted: () => boolean): Promise<RestoredGameFiles> {
  const files = await store.load();
  if (!wanted()) return { kind: "none" };
  if (!files.exe) return files.dat ? { kind: "loaded", files, hills: [] } : { kind: "none" };
  const read = readHillsWithDats(files.exe, [files.dat], hillsOfFiles);
  if (read === null) {
    await store.forgetExeIfStill(files.exe);
    return { kind: "dropped", files: files.dat ? { dat: files.dat } : {} };
  }
  return { kind: "loaded", files, hills: read.hills };
}

/**
 * Takes in the files the player has just chosen. They join what is stored now rather than what the window holds:
 * the startup load may not be over, and another window may have stored newer files. Only the chosen files that
 * were read are written. `files` is what the window holds from now on, null when nothing was taken; `held` is
 * what it holds so far. What is told follows what is stored once written, as another window or another choice may
 * have stored or removed files since the read. Null when the player removed the files meanwhile (`wanted` false):
 * nothing more is written and nothing is left to tell.
 */
export async function importGameFiles(
  store: GameFilesStore,
  chosen: GameFiles,
  held: GameFiles,
  wanted: () => boolean,
) {
  // Other files only: what is stored says nothing about this choice.
  if (!chosen.exe && !chosen.dat) {
    return { files: null, hills: null, message: gameFilesOutcome(chosen, hillsOfFiles).message };
  }
  const restored = await restoreGameFiles(store, wanted);
  if (!wanted()) return null;
  const stored = restored.kind === "none" ? {} : restored.files;
  // A store that has fallen back to memory may lack what the window loaded before.
  const kept = store.name === "memory" ? { ...held, ...stored } : stored;
  const exe = chosen.exe ?? kept.exe;
  const checked = gameFilesOutcome({ ...chosen, ...(exe ? { exe } : {}) }, hillsOfFiles, kept);
  const { keep } = checked;
  if (keep === null) return { files: null, hills: checked.hills, message: checked.message };
  // Every chosen exe was read by now; a chosen dat only when it is the one to keep.
  const dat = keep.dat === chosen.dat ? chosen.dat : undefined;
  const written = await store.save({ ...(chosen.exe ? { exe: chosen.exe } : {}), ...(dat ? { dat } : {}) });
  if (!wanted()) return null;
  const files = store.name === "memory" ? { ...kept, ...written } : written;
  const read = { ...(files.exe ? { exe: files.exe } : {}), ...(chosen.dat ? { dat: chosen.dat } : {}) };
  const { hills, message } = gameFilesOutcome(read, hillsOfFiles, files);
  return { files, hills, message };
}
