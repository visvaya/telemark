import { describe, expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import { fontDraws } from "../render/pixel-font";
import { BLOCKED_PARTS, BLOCKED_WORDS } from "./blocked-words";
import { findBlockedSpans, foldName, isNameAllowed } from "./name-check";

describe("the names of the table", () => {
  it.each([...BLOCKED_PARTS, ...BLOCKED_WORDS])(
    "refuse “%s”, alone, in capitals beside another word and after a middle dot",
    (word) => {
      expect(isNameAllowed(word)).toBe(false);
      expect(isNameAllowed(`Jan ${word.toUpperCase()}`)).toBe(false);
      expect(isNameAllowed(`Jan·${word}`)).toBe(false);
    },
  );

  it.each([
    "KuRwA",
    "xxkurwaxx",
    "kurwa123",
    "kuuurwaaa",
    "k u r w a",
    "k.u.r.w.a",
    "kurw4",
    "h1tler",
    "ħitler",
    "hiŧler",
    "hıtler",
    "hitŀer",
    "ŉazi",
    "Jan·Nazi",
    "nazi·x",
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

  it("keeps a name that is empty, punctuation or a digit at the end, and joins letter runs", () => {
    for (const name of ["", "!!!", "Ala!", "!Ala", "a bc", "1", "abc1", "1488 m"]) {
      expect(isNameAllowed(name)).toBe(true);
    }
  });

  it("finds blocked spans through marks, lookalike ends, empty text and spaced letters", () => {
    expect(findBlockedSpans("a\u0301")).toEqual([]);
    expect(findBlockedSpans("1")).toEqual([]);
    expect(findBlockedSpans("1488 m")).toEqual([]);
    expect(findBlockedSpans("")).toEqual([]);
    expect(findBlockedSpans("k u r w a")).toEqual([{ start: 0, end: 9 }]);
    expect(findBlockedSpans("shit")).toEqual([{ start: 0, end: 4 }]);
    expect(findBlockedSpans("sieg heil")).toEqual([{ start: 0, end: 9 }]);
  });

  it("finds separate forbidden words apart and replaces each span", () => {
    expect(findBlockedSpans("fuck kurwa")).toEqual([
      { start: 0, end: 4 },
      { start: 5, end: 10 },
    ]);
    expect(findBlockedSpans("h1tler")).toEqual([{ start: 0, end: 6 }]);
  });

  it("take the name of every own hill", () => {
    expect(OWN_HILL_SPECS.map((hill) => hill.name).filter((name) => !isNameAllowed(name))).toEqual([]);
  });

  it("fold every Latin letter the font draws to the letters a to z", () => {
    const unfolded = Array.from({ length: 0x250 }, (_, code) => String.fromCodePoint(code))
      .filter((ch) => /^\p{L}$/u.test(ch) && fontDraws(ch))
      .filter((ch) => !/^[a-z]+$/.test(foldName(ch)));
    expect(unfolded).toEqual([]);
  });

  it("are compared with words written the way a name is folded", () => {
    const words = [...BLOCKED_PARTS, ...BLOCKED_WORDS];
    expect(words.filter((word) => foldName(word) !== word)).toEqual([]);
    expect(new Set(words).size).toBe(words.length);
  });
});

/** A small seeded generator, so a failure can be replayed from its seed. */
function generator(seed: number) {
  let state = seed >>> 0;
  return (below: number): number => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

describe("the two word filters together", () => {
  it("holds isNameAllowed equal to findBlockedSpans finding nothing over generated strings", () => {
    const pieces = [...BLOCKED_WORDS, ...BLOCKED_PARTS, "k u r w a", "h1tler", "1488", "Ala", "Ola"];
    const chars = [
      "a",
      "z",
      "\u0105",
      "\u017c",
      "\u0430",
      "\u043a",
      "\u03b1",
      "\u03c9",
      "\u4e2d",
      "\u6587",
      "\u0645",
      "0",
      "1",
      "3",
      "4",
      "5",
      "7",
      "!",
      " ",
      ".",
      "-",
      "_",
      "*",
    ];
    const randomChars = (rand: (below: number) => number): string => {
      let text = "";
      const length = rand(16);
      for (let i = 0; i < length; i++) text += chars[rand(chars.length)] ?? "a";
      return text;
    };
    const randomPieces = (rand: (below: number) => number): string => {
      let text = "";
      const count = 1 + rand(4);
      for (let i = 0; i < count; i++) {
        if (rand(3) === 0) text += " ";
        text += pieces[rand(pieces.length)] ?? "kurwa";
        if (rand(3) === 0) text += " ";
      }
      return text;
    };
    for (let seed = 1; seed <= 60; seed++) {
      const rand = generator(seed);
      for (let index = 0; index < 30; index++) {
        const text = rand(3) === 0 ? randomChars(rand) : randomPieces(rand);
        expect({ text, allowed: isNameAllowed(text) }).toEqual({
          text,
          allowed: findBlockedSpans(text).length === 0,
        });
      }
    }
  });
});
