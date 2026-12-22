import { describe, expect, it } from "vitest";
import { OWN_HILLS, originalHillChoices } from "../game/hill-choice";
import { ORIGINAL_SOUND_ID } from "../audio/original-sound";
import { readOriginalHills } from "../original/original-hills";
import { buildImage, mzExecutable } from "../original/test-support/hill-table-image";
import { resourceFile } from "../original/test-support/resource-file";
import { gameFilesOutcome } from "./game-files-choice";

const exe = new Uint8Array([1, 2, 3]);
const dat = new Uint8Array([4, 5]);
const brokenDat = new Uint8Array([9, 9]);
const textsDat = resourceFile(new Map([[220, Uint8Array.from([1])]]), 221);
const soundEntries = Object.values(ORIGINAL_SOUND_ID).map((id): [number, Uint8Array] => [id, new Uint8Array(32)]);
const soundDat = resourceFile(new Map(soundEntries), 415);
/** A resource file with good sounds and a text resource that declares a length past the end of the file. */
function damagedTextsDat(): Uint8Array {
  const damaged = resourceFile(new Map([...soundEntries, [220, Uint8Array.from([1])]]), 415);
  const view = new DataView(damaged.buffer);
  view.setUint16(view.getUint32(220 * 4, true), 0xffff, true);
  return damaged;
}
const [hill] = OWN_HILLS;
if (hill === undefined) throw new Error("no own hill");
const twoHills = () => [hill, hill];
const unreadable = () => {
  throw new Error("not an MZ executable");
};

describe("choosing the files of the original game", () => {
  it("refuses a choice without the game files and keeps nothing", () => {
    const outcome = gameFilesOutcome({}, twoHills);
    expect(outcome.keep).toBeNull();
    expect(outcome.hills).toBeNull();
    expect(outcome.message).toEqual({ text: "Wśród wybranych plików nie ma Dsj.exe.", error: true });
  });

  it("keeps a lone Dsj.dat and asks for Dsj.exe", () => {
    const outcome = gameFilesOutcome({ dat: textsDat }, twoHills);
    expect(outcome.keep).toEqual({ dat: textsDat });
    expect(outcome.hills).toBeNull();
    expect(outcome.message).toEqual({
      text: "Wczytano Dsj.dat. Skocznie są w Dsj.exe: wystarczy wybrać jeszcze ten plik.",
      error: false,
    });
  });

  it("keeps nothing new for a lone Dsj.dat that gives neither texts nor sounds", () => {
    const outcome = gameFilesOutcome({ dat: brokenDat }, twoHills);
    expect(outcome.keep).toBeNull();
    expect(outcome.hills).toBeNull();
    expect(outcome.message).toEqual({
      text: "Nie udało się odczytać plików: to nie są pliki DSJ2 w wersji 2.10P albo są uszkodzone.",
      error: true,
    });
  });

  it("reads the hills from Dsj.exe and keeps it", () => {
    const outcome = gameFilesOutcome({ exe }, twoHills);
    expect(outcome.keep).toEqual({ exe });
    expect(outcome.hills).toHaveLength(2);
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 2.", error: false });
  });

  it("passes Dsj.dat to the reader and says where the names come from", () => {
    const seen: (Uint8Array | undefined)[] = [];
    const outcome = gameFilesOutcome({ exe, dat: textsDat }, (_exe, givenDat) => {
      seen.push(givenDat);
      return twoHills();
    });
    expect(seen).toEqual([textsDat]);
    expect(outcome.keep).toEqual({ exe, dat: textsDat });
    expect(outcome.message.text).toBe("Wczytano skocznie: 2 (nazwy z Dsj.dat).");
  });

  it("keeps a Dsj.dat with sounds but no texts and loads the hills without names", () => {
    const gameExe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));
    expect(readOriginalHills(gameExe, soundDat)[0]?.name).toBeNull();
    const outcome = gameFilesOutcome({ exe: gameExe, dat: soundDat }, (exeBytes, datBytes) =>
      originalHillChoices(readOriginalHills(exeBytes, datBytes)),
    );
    expect(outcome.keep).toEqual({ exe: gameExe, dat: soundDat });
    expect(outcome.hills?.map((choice) => choice.kPointM)).toEqual([105]);
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 1.", error: false });
  });

  it("keeps a Dsj.dat with good sounds when its text resource is damaged", () => {
    const gameExe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));
    const damaged = damagedTextsDat();
    const outcome = gameFilesOutcome({ exe: gameExe, dat: damaged }, (exeBytes, datBytes) =>
      originalHillChoices(readOriginalHills(exeBytes, datBytes)),
    );
    expect(outcome.keep).toEqual({ exe: gameExe, dat: damaged });
    expect(outcome.hills?.map((choice) => choice.kPointM)).toEqual([105]);
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 1.", error: false });
  });

  it("keeps the previously kept Dsj.dat when the chosen one gives neither texts nor sounds", () => {
    const seen: (Uint8Array | undefined)[] = [];
    const outcome = gameFilesOutcome(
      { exe, dat: brokenDat },
      (_exe, givenDat) => {
        seen.push(givenDat);
        return twoHills();
      },
      { exe, dat: textsDat },
    );
    expect(seen).toEqual([textsDat]);
    expect(outcome.keep).toEqual({ exe, dat: textsDat });
    expect(outcome.hills).toHaveLength(2);
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 2. Wybrany Dsj.dat nie został użyty.", error: false });
  });

  it("loads the hills from Dsj.exe alone when neither Dsj.dat can be used", () => {
    const seen: (Uint8Array | undefined)[] = [];
    const outcome = gameFilesOutcome(
      { exe, dat: brokenDat },
      (_exe, givenDat) => {
        seen.push(givenDat);
        return twoHills();
      },
      { exe, dat: new Uint8Array([8, 8]) },
    );
    expect(seen).toEqual([undefined]);
    expect(outcome.keep).toEqual({ exe });
    expect(outcome.hills).toHaveLength(2);
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 2. Wybrany Dsj.dat nie został użyty.", error: false });
  });

  it("loads the hills of a valid Dsj.exe even when the chosen Dsj.dat is not a game file", () => {
    const gameExe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));
    const notADat = new Uint8Array(16);
    const outcome = gameFilesOutcome({ exe: gameExe, dat: notADat }, (exeBytes, datBytes) =>
      originalHillChoices(readOriginalHills(exeBytes, datBytes)),
    );
    expect(outcome.hills?.map((choice) => choice.kPointM)).toEqual([105]);
    expect(outcome.keep).toEqual({ exe: gameExe });
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 1. Wybrany Dsj.dat nie został użyty.", error: false });
  });

  it("keeps nothing of files that cannot be read and says so in Polish", () => {
    const outcome = gameFilesOutcome({ exe, dat }, unreadable);
    expect(outcome.keep).toBeNull();
    expect(outcome.hills).toBeNull();
    expect(outcome.message).toEqual({
      text: "Nie udało się odczytać plików: to nie są pliki DSJ2 w wersji 2.10P albo są uszkodzone.",
      error: true,
    });
  });
});
