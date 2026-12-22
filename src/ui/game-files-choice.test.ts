import { describe, expect, it } from "vitest";
import { OWN_HILLS, originalHillChoices } from "../game/hill-choice";
import { readOriginalHills } from "../original/original-hills";
import { buildImage, mzExecutable } from "../original/test-support/hill-table-image";
import { gameFilesOutcome } from "./game-files-choice";

const exe = new Uint8Array([1, 2, 3]);
const dat = new Uint8Array([4, 5]);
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
    const outcome = gameFilesOutcome({ dat }, twoHills);
    expect(outcome.keep).toEqual({ dat });
    expect(outcome.hills).toBeNull();
    expect(outcome.message).toEqual({
      text: "Wczytano Dsj.dat. Skocznie są w Dsj.exe: wystarczy wybrać jeszcze ten plik.",
      error: false,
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
    const outcome = gameFilesOutcome({ exe, dat }, (_exe, givenDat) => {
      seen.push(givenDat);
      return twoHills();
    });
    expect(seen).toEqual([dat]);
    expect(outcome.keep).toEqual({ exe, dat });
    expect(outcome.message.text).toBe("Wczytano skocznie: 2 (nazwy z Dsj.dat).");
  });

  it("loads the hills without a Dsj.dat that cannot be read and says it was not used", () => {
    const outcome = gameFilesOutcome({ exe, dat }, (_exe, givenDat) => {
      if (givenDat) throw new Error("not a resource file");
      return twoHills();
    });
    expect(outcome.hills).toHaveLength(2);
    expect(outcome.keep).toEqual({ exe });
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 2. Dsj.dat nie został użyty.", error: false });
  });

  it("loads the hills of a valid Dsj.exe even when the chosen Dsj.dat is not a game file", () => {
    const gameExe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));
    const notADat = new Uint8Array(16);
    const outcome = gameFilesOutcome({ exe: gameExe, dat: notADat }, (exeBytes, datBytes) =>
      originalHillChoices(readOriginalHills(exeBytes, datBytes)),
    );
    expect(outcome.hills?.map((choice) => choice.kPointM)).toEqual([105]);
    expect(outcome.keep).toEqual({ exe: gameExe });
    expect(outcome.message).toEqual({ text: "Wczytano skocznie: 1. Dsj.dat nie został użyty.", error: false });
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
