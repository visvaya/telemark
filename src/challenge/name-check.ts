import { ALLOWED_NAMES, BLOCKED_PARTS, BLOCKED_WORDS } from "./blocked-words";

/** Letters that do not come apart into a plain one and its mark. */
const PLAIN: Readonly<Record<string, string>> = {
  // The Polish l with a stroke, by its code: letters of one language stand only in the texts of the interface.
  [String.fromCodePoint(0x142)]: "l",
  ø: "o",
  đ: "d",
  æ: "ae",
  œ: "oe",
  ß: "ss",
  ħ: "h",
  ŧ: "t",
  ŋ: "n",
  ĸ: "k",
  ı: "i",
  ð: "d",
  þ: "th",
};
/**
 * Letters that come apart into a plain one and a sign that is not a mark: replaced before they do, so that the same
 * sign typed on its own stays what it is.
 */
const WITH_SIGN: Readonly<Record<string, string>> = { ŀ: "l", Ŀ: "l", ŉ: "n" };
/** Digits and signs written for the letters they look like, when a letter follows: a number after a name stays one. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "!": "i",
};

const LOOKALIKE = /[013457!](?=[013457!]*[a-z])/g;

const replaced = (text: string, by: Readonly<Record<string, string>>): string =>
  Array.from(text, (ch) => by[ch] ?? ch).join("");

/**
 * A name in small letters without diacritics.
 * @internal Exported for tests; the game does not import it.
 */
export const foldName = (name: string): string =>
  replaced(replaced(name, WITH_SIGN).normalize("NFKD").toLowerCase(), PLAIN).replaceAll(/\p{M}+/gu, "");

/** The words of a folded name, one space apart; letters written one by one ("a b c") come together as a word. */
const wordsOf = (folded: string): string =>
  folded
    .replaceAll(/\P{L}+/gu, " ")
    .replaceAll(/(?:^| )\p{L}(?: \p{L})+(?= |$)/gu, (letters) => ` ${letters.replaceAll(" ", "")}`)
    .trim();

/** Finds a part also with its letters repeated. */
const PARTS = new RegExp(
  BLOCKED_PARTS.map((part) => Array.from(part, (ch) => (ch === " " ? " ?" : `${ch}+`)).join("")).join("|"),
  "u",
);

/** Whether a name may stand in the public table. It is a filter against the plain cases, not against effort. */
export function isNameAllowed(name: string): boolean {
  const folded = foldName(name);
  return [folded, folded.replaceAll(LOOKALIKE, (ch) => LOOKALIKES[ch] ?? ch)]
    .map(wordsOf)
    .map((words) => words.split(" ").filter((word) => !ALLOWED_NAMES.has(word)))
    .every((words) => !PARTS.test(words.join(" ")) && !words.some((word) => BLOCKED_WORDS.has(word)));
}
