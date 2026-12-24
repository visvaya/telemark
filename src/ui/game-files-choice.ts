import type { HillChoice } from "../game/hill-choice";
import { readPolishTexts } from "../original/dsj-dat";
import { readOriginalSounds } from "../original/dsj-sounds";
import type { GameFiles } from "../storage/game-files-store";
import { UI_TEXT } from "../text/ui-text";

const T = () => UI_TEXT.gameFiles;

/** What follows from the files the player has chosen so far. */
export interface GameFilesOutcome {
  /** Files to keep for the next visit; null keeps what was kept before. */
  keep: GameFiles | null;
  /** Hills read from the files; null when there is nothing to read them from. */
  hills: HillChoice[] | null;
  message: { text: string; error: boolean };
}

type HillReader = (exe: Uint8Array, dat: Uint8Array | undefined) => HillChoice[];

/** Hills read from Dsj.exe together with the Dsj.dat that was of use, if any. */
export interface HillsRead {
  hills: HillChoice[];
  /** The Dsj.dat used, or undefined when the hills came from Dsj.exe alone. */
  dat: Uint8Array | undefined;
  /** Whether the used Dsj.dat gave the Polish texts (hill names). */
  names: boolean;
}

/** Whether a Dsj.dat gives the Polish texts or only the original sounds; null when it gives neither. */
function datUse(dat: Uint8Array): { names: boolean } | null {
  try {
    if (readPolishTexts(dat) !== null) return { names: true };
  } catch {
    // A damaged text resource leaves only the sounds to try.
  }
  return readOriginalSounds(dat).ok ? { names: false } : null;
}

/**
 * Reads the hills of Dsj.exe with the first usable Dsj.dat among `dats`, or with Dsj.exe alone. A dat that gives
 * neither the Polish texts nor the original sounds is skipped. Only a dat with readable texts is passed to
 * `readHills`; a dat with only sounds still counts as used. Null when the hills cannot be read.
 */
export function readHillsWithDats(
  exe: Uint8Array,
  dats: readonly (Uint8Array | undefined)[],
  readHills: HillReader,
): HillsRead | null {
  let chosen: { dat: Uint8Array; names: boolean } | null = null;
  for (const dat of dats) {
    if (dat === undefined) continue;
    const use = datUse(dat);
    if (use !== null) {
      chosen = { dat, names: use.names };
      break;
    }
  }
  try {
    return {
      hills: readHills(exe, chosen?.names === true ? chosen.dat : undefined),
      dat: chosen?.dat,
      names: chosen?.names === true,
    };
  } catch {
    return null;
  }
}

function loadedMessage(read: HillsRead, chosenDat: Uint8Array | undefined): { text: string; error: boolean } {
  const count = read.hills.length;
  if (chosenDat !== undefined && read.dat !== chosenDat) {
    return { text: T().loadedWithoutDat(count), error: false };
  }
  if (read.dat !== undefined && read.names) return { text: T().loadedWithNames(count), error: false };
  return { text: T().loaded(count), error: false };
}

/**
 * Decides what to keep and what to tell the player. Only files that were read as the game are kept: a file that
 * merely has the right name must not come back on the next visit. A lone Dsj.dat is kept when it gives the
 * texts or the sounds, because files may be chosen one at a time and it is checked together with Dsj.exe once
 * that arrives. A Dsj.dat that gives neither texts nor sounds does not block Dsj.exe: the hills load without it,
 * a kept Dsj.dat is used instead when it gives something. `keep` holds only a dat that was used; a stored one of no
 * use stays stored (see importGameFiles).
 */
export function gameFilesOutcome(files: GameFiles, readHills: HillReader, kept: GameFiles = {}): GameFilesOutcome {
  const { exe, dat } = files;
  if (!exe) {
    if (!dat) return { keep: null, hills: null, message: { text: T().noExe, error: true } };
    if (datUse(dat) === null) return { keep: null, hills: null, message: { text: T().unreadable, error: true } };
    return { keep: { dat }, hills: null, message: { text: T().datOnly, error: false } };
  }
  const read = readHillsWithDats(exe, [dat, kept.dat], readHills);
  if (read === null) {
    // The reader's own message is in English and names file structures; the player needs the conclusion.
    return { keep: null, hills: null, message: { text: T().unreadable, error: true } };
  }
  return {
    keep: read.dat === undefined ? { exe } : { exe, dat: read.dat },
    hills: read.hills,
    message: loadedMessage(read, dat),
  };
}
