import { SOFT_HYPHEN } from "./typeset";

/** Letters that form the vowels of the languages the game's names come from. */
const VOWEL =
  /[aeiouy\u00e0\u00e1\u00e2\u00e3\u00e4\u00e5\u00e6\u00e8\u00e9\u00ea\u00eb\u00ec\u00ed\u00ee\u00ef\u00f2\u00f3\u00f4\u00f5\u00f6\u00f8\u00f9\u00fa\u00fb\u00fc\u00fd\u00ff\u0153\u0105\u0119]/iu;
/** A word of Latin letters that may carry soft hyphens. */
const LATIN_WORD = /^\p{Script=Latin}+$/u;
/** Longer words may not fit a narrow column, so they receive places where they may be divided. */
const HYPHENATE_ABOVE = 8;
/** Places between letters of a long word with no syllable to divide. */
const UNBREAKABLE_CHUNK = 3;
/** Two letters that stand for one consonant in names of these languages. */
const DIGRAPHS = new Set(["ch", "cz", "sz", "rz", "dz", "d\u017a", "d\u017c"]);

/** One Latin word with a soft hyphen before the start of each syllable after the first. */
function hyphenatedWord(word: string): string {
  const chars = Array.from(word);
  if (chars.length <= HYPHENATE_ABOVE || !LATIN_WORD.test(word)) return word;
  const breaks = new Set<number>();
  for (let i = 1; i < chars.length; i++) {
    if (!VOWEL.test(chars[i - 1] ?? "") || VOWEL.test(chars[i] ?? "")) continue;
    const units: number[] = [];
    let at = i;
    while (at < chars.length && !VOWEL.test(chars[at] ?? "")) {
      const pair = `${chars[at] ?? ""}${chars[at + 1] ?? ""}`.toLowerCase();
      const width = DIGRAPHS.has(pair) ? 2 : 1;
      units.push(at);
      at += width;
    }
    if (at === chars.length) break;
    // A single consonant opens the next syllable; a group of them leaves its first with this one.
    const first = units[0] ?? i;
    const breakAt =
      units.length === 1
        ? first
        : first + (DIGRAPHS.has(`${chars[first] ?? ""}${chars[first + 1] ?? ""}`.toLowerCase()) ? 2 : 1);
    breaks.add(breakAt);
  }
  // A long word with no division between its syllables still gets a place to break, so it can wrap instead of
  // being cut in the middle of its letters.
  if (breaks.size === 0) {
    for (let at = UNBREAKABLE_CHUNK; at < chars.length; at += UNBREAKABLE_CHUNK) breaks.add(at);
  }
  return chars.map((ch, i) => (breaks.has(i) ? `${SOFT_HYPHEN}${ch}` : ch)).join("");
}

/**
 * A name with soft hyphens at the places its words may be divided: a long word in a narrow column breaks there
 * rather than in the middle of a syllable. Short words, other scripts and the spaces between words stay as they are.
 */
export function hyphenateName(name: string): string {
  return name.replaceAll(/\p{Script=Latin}+/gu, hyphenatedWord);
}
