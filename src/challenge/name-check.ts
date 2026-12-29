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

/** A range of the original text, in UTF-16 offsets. */
export interface TextSpan {
  start: number;
  end: number;
}

/** One folded character and the range of the original text it came from. */
interface FoldedChar {
  ch: string;
  start: number;
  end: number;
}

const isLetter = (ch: string): boolean => /^\p{L}$/u.test(ch);

/** Folds a text one original character at a time, keeping where each folded character came from. */
function foldWithPlace(text: string): FoldedChar[] {
  const folded: FoldedChar[] = [];
  let offset = 0;
  for (const original of text) {
    const end = offset + original.length;
    const withSign = WITH_SIGN[original] ?? original;
    for (const part of Array.from(withSign.normalize("NFKD").toLowerCase())) {
      if (/^\p{M}+$/u.test(part)) continue;
      const mapped = PLAIN[part] ?? part;
      for (const ch of Array.from(mapped)) folded.push({ ch, start: offset, end });
    }
    offset = end;
  }
  return folded;
}

/** The folded characters with the lookalike digits and signs written as the letters they stand for. */
function withLookalikes(chars: readonly FoldedChar[]): FoldedChar[] {
  return chars.map((entry, index) => {
    const mapped = LOOKALIKES[entry.ch];
    if (mapped === undefined) return entry;
    let next = index + 1;
    let following = chars[next];
    while (following !== undefined && LOOKALIKES[following.ch] !== undefined) {
      next += 1;
      following = chars[next];
    }
    return following !== undefined && /^[a-z]$/u.test(following.ch) ? { ...entry, ch: mapped } : entry;
  });
}

/** The chars after the fold, non-letters made single spaces, the ends trimmed; null is a space between words. */
function spacedWords(chars: readonly FoldedChar[]): (FoldedChar | null)[] {
  const spaced: (FoldedChar | null)[] = [];
  let inNonLetter = false;
  for (const entry of chars) {
    if (isLetter(entry.ch)) {
      spaced.push(entry);
      inNonLetter = false;
    } else if (!inNonLetter) {
      spaced.push(null);
      inNonLetter = true;
    }
  }
  let first = 0;
  while (first < spaced.length && spaced[first] === null) first += 1;
  let last = spaced.length;
  while (last > first && spaced[last - 1] === null) last -= 1;
  return spaced.slice(first, last);
}

/** Words of one or more letters, single-letter words joined as `wordsOf` joins them. */
function wordsWithPlaces(chars: readonly FoldedChar[]): FoldedChar[][] {
  const tokens: FoldedChar[][] = [];
  let current: FoldedChar[] = [];
  for (const entry of spacedWords(chars)) {
    if (entry === null) {
      tokens.push(current);
      current = [];
    } else {
      current.push(entry);
    }
  }
  if (current.length > 0) tokens.push(current);
  const single = (word: FoldedChar[]): boolean => word.length === 1 && isLetter(word.map((one) => one.ch).join(""));
  const merged: FoldedChar[][] = [];
  let run: FoldedChar[][] = [];
  const flush = (): void => {
    if (run.length >= 2) merged.push(run.flat());
    else merged.push(...run);
    run = [];
  };
  for (const token of tokens) {
    if (single(token)) {
      run.push(token);
      continue;
    }
    flush();
    merged.push(token);
  }
  flush();
  return merged;
}

function spanOf(chars: readonly FoldedChar[]): TextSpan {
  return chars.reduce(
    (span, entry) => ({ start: Math.min(span.start, entry.start), end: Math.max(span.end, entry.end) }),
    { start: Number.POSITIVE_INFINITY, end: Number.NEGATIVE_INFINITY },
  );
}

/** Spans of forbidden words and parts in one folded variant of a text. */
function blockedSpansIn(chars: readonly FoldedChar[]): TextSpan[] {
  const spans: TextSpan[] = [];
  const words = wordsWithPlaces(chars).filter((word) => !ALLOWED_NAMES.has(word.map((one) => one.ch).join("")));
  for (const word of words) {
    if (BLOCKED_WORDS.has(word.map((one) => one.ch).join(""))) spans.push(spanOf(word));
  }
  const textChars: string[] = [];
  const wordAtUnit: (number | null)[] = [];
  for (const [wordIndex, word] of words.entries()) {
    if (wordAtUnit.length > 0) {
      textChars.push(" ");
      wordAtUnit.push(null);
    }
    for (const entry of word) {
      textChars.push(entry.ch);
      wordAtUnit.push(...Array.from({ length: entry.ch.length }, () => wordIndex));
    }
  }
  const text = textChars.join("");
  for (const match of text.matchAll(new RegExp(PARTS.source, "gu"))) {
    let firstWord = Number.POSITIVE_INFINITY;
    let lastWord = Number.NEGATIVE_INFINITY;
    for (const wordIndex of wordAtUnit.slice(match.index, match.index + match[0].length)) {
      if (wordIndex === null) continue;
      firstWord = Math.min(firstWord, wordIndex);
      lastWord = Math.max(lastWord, wordIndex);
    }
    spans.push(spanOf(words.slice(firstWord, lastWord + 1).flat()));
  }
  return spans;
}

/** Sorts spans by their place and joins the ones that overlap or touch. */
export function mergeSpans(spans: readonly TextSpan[]): TextSpan[] {
  const ordered = [...spans].toSorted((a, b) => a.start - b.start || a.end - b.end);
  const merged: TextSpan[] = [];
  for (const span of ordered) {
    const last = merged.at(-1);
    if (last !== undefined && span.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, span.end) };
    } else {
      merged.push(span);
    }
  }
  return merged;
}

/** Forbidden words and parts in a text, as spans of its UTF-16 offsets; the daily names and chat share this. */
export function findBlockedSpans(text: string): TextSpan[] {
  const folded = foldWithPlace(text);
  return mergeSpans([...blockedSpansIn(folded), ...blockedSpansIn(withLookalikes(folded))]);
}

/** Whether a name may stand in the public table. It is a filter against the plain cases, not against effort. */
export function isNameAllowed(name: string): boolean {
  const folded = foldName(name);
  return [folded, folded.replaceAll(LOOKALIKE, (ch) => LOOKALIKES[ch] ?? ch)]
    .map(wordsOf)
    .map((words) => words.split(" ").filter((word) => !ALLOWED_NAMES.has(word)))
    .every((words) => !PARTS.test(words.join(" ")) && !words.some((word) => BLOCKED_WORDS.has(word)));
}
