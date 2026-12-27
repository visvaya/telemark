/**
 * The checks a translated catalog has to pass against the one it is compared with, beyond its type (messages.ts):
 * against Polish, the source, and against English. Each problem is reported as "path: what is wrong". A text
 * function is called with sample values, the same ones for both catalogs, and the texts it gives are judged like
 * any other.
 */

interface Rules {
  /** Paths whose text may stay as in the source, or without Japanese: proper names, key names, units. */
  allowSame: readonly string[];
  /** The catalog is the Japanese one: a text in Latin words alone was left untranslated. */
  japanese?: boolean;
}

/** The positions of a text function that sample values are given for: the most any function of the catalog takes. */
const POSITIONS = [0, 1, 2, 3];

/** A value of each kind for every position, distinct, so that leaving any one of them out shows. */
const FILLS: readonly (readonly unknown[])[] = [
  POSITIONS.map((at) => 7351 + at * 111),
  POSITIONS.map((at) => `Qzxv${"abcd".charAt(at)}`),
  POSITIONS.map((at) => [`Wkzj${"abcd".charAt(at)}`, `Vqxh${"abcd".charAt(at)}`]),
];

/** The counts of an export, the one object a text function takes. */
const COUNTS = { approximate: 7801, unfit: 7802, ownHills: 7803 };

/** Values that choose between the branches of a text, put over a fill at one or two positions. */
const CHOICES = [true, false, null, "mouse", "touch", "screen", "tilt", "shared", "downloaded", COUNTS];

/** Every value a text may show. */
const SHOWN = [...FILLS.flat(2), ...Object.values(COUNTS)].map((value) => String(value).toLowerCase());

/** What a text may show of the values it was given, which are no words of the catalog. */
const INPUT = new RegExp(
  [...SHOWN, "mouse", "touch", "screen", "tilt", "shared", "downloaded", "true", "false", "null"].join("|"),
  "giu",
);
/** How an object shows where a text is given one in place of a name. */
const OBJECT = /\[object Object\]/g;

const LATIN_WORD = /\p{Script=Latin}{2,}/u;
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

/** An argument list with one of the choices put over each position from `from` on, and the position after it. */
const withChoice = (args: readonly unknown[], from: number) =>
  POSITIONS.slice(from).flatMap((at) => CHOICES.map((choice) => ({ args: args.with(at, choice), next: at + 1 })));

/** The argument lists a text function is tried with: each fill, alone and with one or two choices over it. */
const ARGUMENTS: readonly (readonly unknown[])[] = FILLS.flatMap((fill) => {
  const singles = withChoice(fill, 0);
  const pairs = singles.flatMap(({ args, next }) => withChoice(args, next));
  return [fill, ...[...singles, ...pairs].map(({ args }) => args)];
});

/** What a text function gives: nothing where it gives no text for the sample values, null where it throws on them. */
function textOf(give: Function, args: readonly unknown[]): string | null | undefined {
  try {
    const text: unknown = Reflect.apply(give, undefined, args);
    return typeof text === "string" ? text : undefined;
  } catch {
    return null;
  }
}

/** What is wrong with one translated text. `words`: whether it has words of its own, not only values. */
const wordsOf = (text: string): string => text.replaceAll(OBJECT, "").replaceAll(INPUT, "");

function textProblems(polish: string, other: string, words: boolean, path: string, rules: Rules): string[] {
  if (polish === "") return [];
  if (other === "") return ["empty"];
  if (rules.allowSame.includes(path)) return [];
  const own = wordsOf(other);
  return [
    ...(polish === other && words ? ["same as the source"] : []),
    ...(rules.japanese === true && LATIN_WORD.test(own) && !JAPANESE.test(own) ? ["no Japanese"] : []),
  ];
}

function functionProblems(polish: Function, other: Function, path: string, rules: Rules): string[] {
  const problems = new Set<string>();
  let polishGives = false;
  let otherGives = false;
  for (const args of ARGUMENTS) {
    const source = textOf(polish, args);
    if (typeof source !== "string") continue;
    polishGives = true;
    const text = textOf(other, args);
    // A branch that breaks on values the Polish text takes: another branch would hide it.
    if (text === null) problems.add("gives no text");
    if (typeof text !== "string") continue;
    otherGives = true;
    const words = /\p{L}/u.test(wordsOf(source));
    for (const problem of textProblems(source, text, words, path, rules)) problems.add(problem);
    const [from, to] = [source.toLowerCase(), text.toLowerCase()];
    if (text !== "" && SHOWN.some((value) => from.includes(value) && !to.includes(value))) {
      problems.add("ignores a value");
    }
  }
  if (polishGives && !otherGives) problems.add("gives no text");
  return [...problems];
}

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

/** The problems of a translated catalog, or of the part of it at `path`, against the same part of the Polish one. */
export function catalogProblems(polish: unknown, other: unknown, rules: Rules, path = ""): string[] {
  const report = (problems: string[]) => problems.map((problem) => `${path}: ${problem}`);
  if (typeof polish === "string" && typeof other === "string") {
    return report(textProblems(polish, other, true, path, rules));
  }
  if (typeof polish === "function" && typeof other === "function") {
    return report(functionProblems(polish, other, path, rules));
  }
  if (!isObject(polish) || !isObject(other)) return report(["different kind of value"]);
  const parts = new Map(Object.entries(other));
  const keys = Object.keys(polish);
  if (keys.length !== parts.size || !keys.every((key) => parts.has(key))) return report(["different keys"]);
  return Object.entries(polish).flatMap(([key, part]) =>
    catalogProblems(part, parts.get(key), rules, path === "" ? key : `${path}.${key}`),
  );
}
