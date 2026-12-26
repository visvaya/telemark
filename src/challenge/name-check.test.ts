import { describe, expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import { BLOCKED_PARTS, BLOCKED_WORDS } from "./blocked-words";
import { foldName, isNameAllowed } from "./name-check";

describe("the names of the table", () => {
  it.each([...BLOCKED_PARTS, ...BLOCKED_WORDS])("refuse “%s”, alone and in capitals beside another word", (word) => {
    expect(isNameAllowed(word)).toBe(false);
    expect(isNameAllowed(`Jan ${word.toUpperCase()}`)).toBe(false);
  });

  it.each([
    "KuRwA",
    "xxkurwaxx",
    "kurwa123",
    "kuuurwaaa",
    "k u r w a",
    "k.u.r.w.a",
    "kurw4",
    "h1tler",
    "Z J E B",
    "Fück",
    "5ieg Heil",
  ])("refuse “%s”, a blocked word in disguise", (name) => {
    expect(isNameAllowed(name)).toBe(false);
  });

  it.each([
    "Łukasz",
    "Żaneta",
    "Małysz",
    "Jan Kowalski",
    "Luk Urwany",
    "Kutasi",
    "Hujer",
    "Szczepan",
    "Kutschera",
    "Peder Olsen",
    "Jan Kokot",
    "Hore",
    "Fick",
    "Kuk",
    "Négre",
    "Ćurak",
    "Pede",
    "Salopek",
    "Chujo",
    "Enculescu",
    "Jeb1",
    "Jeb!",
    "Naz1",
    "Jan 55",
    "Dick",
    "Kike",
    "Niger",
    "Nigeria",
    "Scunthorpe",
    "Kurve",
    "Maxwell",
    "McWell",
    "Therapist",
    "Pikkarainen",
    "Fan 1",
    "J A N",
    "Ø",
    "Player 5",
    "!!!",
    "1488 m",
  ])("take “%s”", (name) => {
    expect(isNameAllowed(name)).toBe(true);
  });

  it("take the name of every own hill", () => {
    expect(OWN_HILL_SPECS.map((hill) => hill.name).filter((name) => !isNameAllowed(name))).toEqual([]);
  });

  it("are compared with words written the way a name is folded", () => {
    const words = [...BLOCKED_PARTS, ...BLOCKED_WORDS];
    expect(words.filter((word) => foldName(word) !== word)).toEqual([]);
    expect(new Set(words).size).toBe(words.length);
  });
});
