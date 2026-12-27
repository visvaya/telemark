/**
 * A typed name in the letters the game's font draws. A letter with a glyph stays; one without becomes its base
 * letter; Cyrillic and Greek are written in Latin letters, as passports and the result lists of sports have them.
 *
 * Cyrillic: ICAO Doc 9303, Part 3, section 6.B, "Transliteration of Cyrillic Characters". The exceptions it gives
 * one language are left out, as a name does not say its language; only Є and Ї, which Ukrainian alone writes,
 * start a word with a y, as the document has it (an apostrophe inside a word starts none). The document has no row
 * for қ, ң, ү, ұ, ө and ә: each is written as ISO 9:1995 writes it, without the mark it adds (k, n, u, u, o, a).
 * For һ the document has C; h is taken from ISO 9 (an h with a dot).
 *
 * Greek: the transcription of ELOT 743 (ISO 843), but for υ after ω, written as after ο ("ou"), and after ι, written
 * as after η ("v" or "f"): the rule works on the letters already written.
 *
 * The letters are read from the first to the last and each is decided by what is already written, so a name typed
 * letter by letter comes out as the same name pasted whole.
 */

export type NameDraws = (ch: string) => boolean;

/** What a letter the font lacks is written as, by its small form. */
// oxfmt-ignore
const SPELLED: Readonly<Record<string, string>> = {
  // Cyrillic; the soft sign is left out.
  а: "a", б: "b", в: "v", г: "g", ґ: "g", ғ: "g", д: "d", ђ: "d", е: "e", ё: "e", є: "ie", ж: "zh", з: "z",
  ѕ: "dz", и: "i", і: "i", ї: "i", й: "i", ј: "j", к: "k", л: "l", љ: "lj", м: "m", н: "n", њ: "nj", о: "o",
  п: "p", р: "r", с: "s", т: "t", ћ: "c", у: "u", ў: "u", ѫ: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", џ: "dz",
  ш: "sh", щ: "shch", ъ: "ie", ы: "y", ь: "", э: "e", ю: "iu", я: "ia", ѵ: "y",
  қ: "k", ң: "n", ү: "u", ұ: "u", ө: "o", ә: "a", һ: "h",
  // Greek.
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m", ν: "n",
  ξ: "x", ο: "o", π: "p", ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", ϋ: "y", ΰ: "y", φ: "f", χ: "ch", ψ: "ps",
  ω: "o",
  // Latin letters Unicode does not take apart, and the apostrophes that phones type.
  ə: "a", ɓ: "b", ɗ: "d", ɖ: "d", ɛ: "e", ǥ: "g", ƙ: "k", ɔ: "o", "‘": "'", "’": "'", "ʼ": "'",
};

/** Greek letters before which the υ of αυ, ευ and ηυ is an f. */
const VOICELESS = "θκξπστςφχψ";

/** `written` with its last letter exchanged for `letter`, in the same case. */
const relettered = (written: string, letter: string): string =>
  written.slice(0, -1) + (/\p{Lu}$/u.test(written) ? letter.toUpperCase() : letter);

/**
 * How a letter and the ones before it are written together: what was written, changed where the two are written
 * as one, and what the letter adds.
 */
function joined(written: string, letter: string, spelling: string): [before: string, added: string] {
  if ("єї".includes(letter) && !/\p{L}'?$/u.test(written)) return [written, letter === "є" ? "ye" : "yi"];
  if (letter === "υ" && /[aeio]$/i.test(written)) return [written, /o$/i.test(written) ? "u" : "v"];
  if ("γξχ".includes(letter) && /g$/i.test(written)) return [relettered(written, "n"), spelling];
  // μπ is a b at the start of a word.
  if (letter === "π" && /(?<!\p{L})m$/iu.test(written)) return [relettered(written, "b"), ""];
  if (VOICELESS.includes(letter) && /[aei]v$/i.test(written)) return [relettered(written, "f"), spelling];
  return [written, spelling];
}

/** `written` with what stands for `ch` after it; null when the game has nothing for it. */
function withLetter(written: string, ch: string, draws: NameDraws): string | null {
  if (draws(ch)) return written + ch;
  // A mark that joined no letter.
  if (/^\p{M}$/u.test(ch)) return written;
  // The capital sharp s: the font has the small one, whose own capital is two letters.
  if (ch === "ẞ") return `${written}ß`;
  const letter = ch.toLowerCase();
  const spelling = SPELLED[letter];
  if (spelling !== undefined) {
    const [before, added] = joined(written, letter, spelling);
    return before + (ch === letter ? added : added.charAt(0).toUpperCase() + added.slice(1));
  }
  // The base letter and its marks, or the letters a sign stands for: all of them, or none.
  const parts = ch.normalize("NFKD");
  if (parts === ch) return null;
  return Array.from(parts).reduce<string | null>(
    (read, part) => (read === null ? null : withLetter(read, part, draws)),
    written,
  );
}

/** The text in the game's letters, and whether it had any that the game has nothing for. */
export function latinLetters(text: string, draws: NameDraws): { text: string; missing: boolean } {
  return Array.from(text.normalize("NFC")).reduce<{ text: string; missing: boolean }>(
    (read, ch) => {
      const written = withLetter(read.text, ch, draws);
      return written === null ? { text: read.text, missing: true } : { text: written, missing: read.missing };
    },
    { text: "", missing: false },
  );
}
