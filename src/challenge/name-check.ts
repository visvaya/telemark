import { BLOCKED_PARTS, BLOCKED_WORDS } from "./blocked-words";

/** Letters that do not come apart into a plain one and its mark. */
const PLAIN: Readonly<Record<string, string>> = {
  // The Polish l with a stroke, by its code: letters of one language stand only in the texts of the interface.
  [String.fromCodePoint(0x142)]: "l",
  ø: "o",
  đ: "d",
  æ: "ae",
  œ: "oe",
  ß: "ss",
};
/** Digits and signs written for the letters they look like. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
  "!": "i",
};

const replaced = (text: string, by: Readonly<Record<string, string>>): string =>
  Array.from(text, (ch) => by[ch] ?? ch).join("");

/**
 * A name in small letters without diacritics; the marks of Japanese stay, as they make other sounds.
 * @internal Exported for tests; the game does not import it.
 */
export const foldName = (name: string): string =>
  replaced(name.normalize("NFKD").toLowerCase(), PLAIN)
    .replaceAll(/([a-z])\p{M}+/gu, "$1")
    .normalize("NFC");

/** The words of a folded name, one space apart; letters written one by one ("a b c") come together as a word. */
const wordsOf = (folded: string): string =>
  folded
    .replaceAll(/[^\p{L}\p{M}ー]+/gu, " ")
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
  return [folded, replaced(folded, LOOKALIKES)]
    .map(wordsOf)
    .every((words) => !PARTS.test(words) && !words.split(" ").some((word) => BLOCKED_WORDS.has(word)));
}
