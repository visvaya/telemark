#!/usr/bin/env node
// Rejects code comments written in Polish: code comments are in English (CONTRIBUTING.md), while Polish
// belongs only in the interface texts. The word list is scripts/comment-language.json; the parser is
// `oxc-parser`.
// A comment counts as Polish when it holds at least `minWords` different words of the list, compared after
// folding Polish letters to ASCII, so a comment typed without them is caught too.
// Only JavaScript and TypeScript files are read; comments in Python, YAML and CSS are not checked.
// Usage: node scripts/check-comment-language.mjs
// Exit codes: 0 no Polish comments, 1 Polish comments found, a file the parser cannot read or an invalid
// word list, 2 an unknown argument.
import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const DEFAULT_CONFIG = "scripts/comment-language.json";
const CODE_FILE = /[.](?:[cm]?[jt]s|[jt]sx)$/;

/** The word list as data: { ok: true, value: { minWords, words, ignore } } or { ok: false, error }. */
export const parseConfig = (value) => {
  const { minWords, words, ignore = [] } = value ?? {};
  if (!Number.isInteger(minWords) || minWords < 1) return { ok: false, error: "minWords must be a positive integer" };
  if (!Array.isArray(words) || !words.every((word) => typeof word === "string" && /^[a-z]+$/.test(word))) {
    return { ok: false, error: "words must be lower-case ASCII words" };
  }
  if (!Array.isArray(ignore) || !ignore.every((prefix) => typeof prefix === "string")) {
    return { ok: false, error: "ignore must list path prefixes" };
  }
  return { ok: true, value: { minWords, words, ignore } };
};

/**
 * Comments with the line they start on, given the parser's comments ({ start, value }; start is a UTF-16
 * offset, as oxc-parser reports it). A regex tokenizer is no substitute for the parser: one lost every
 * comment after a backtick inside a regular expression literal.
 */
export const commentsWithLines = (source, comments) => {
  const lineStarts = [0, ...Array.from(source.matchAll(/\n/g), (match) => match.index + 1)];
  // Comments arrive in source order, so one pointer walks the lines once.
  let line = 0;
  return comments.map(({ start, value }) => {
    while (line + 1 < lineStarts.length && lineStarts[line + 1] <= start) line += 1;
    return { line: line + 1, text: value };
  });
};

/** Lower-case text with Polish letters folded to ASCII (the stroked l does not decompose under NFD). */
export const foldToAscii = (text) =>
  text
    .normalize("NFD")
    .replaceAll(/\p{M}/gu, "")
    .replaceAll(String.fromCodePoint(0x142), "l")
    .replaceAll(String.fromCodePoint(0x141), "L")
    .toLowerCase();

/** Words of the list that a text holds, in order of appearance, compared as whole words after folding. */
export const polishWordsIn = (text, words) => {
  const listed = new Set(words);
  return foldToAscii(text)
    .split(/[^a-z]+/)
    .filter((word) => listed.has(word));
};

/** Messages for the comments of one file that look Polish; each names the fix. */
export const languageProblems = (file, comments, config) =>
  comments.flatMap(({ line, text }) => {
    const found = [...new Set(polishWordsIn(text, config.words))];
    return found.length >= config.minWords
      ? [`${file}:${line}: the comment looks Polish (${found.join(", ")}). Comments in English; translate it.`]
      : [];
  });

const main = async (configPath) => {
  let json;
  try {
    json = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (error) {
    console.error(`${configPath}: not readable as JSON (${error.message})`);
    return 1;
  }
  const parsed = parseConfig(json);
  if (!parsed.ok) {
    console.error(`${configPath}: ${parsed.error}`);
    return 1;
  }
  const { parseSync } = await import("oxc-parser");
  // The script has no type information, so the comparison gives the type-aware linter a boolean.
  const ignored = (file) => parsed.value.ignore.some((prefix) => file.startsWith(prefix) === true);
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((file) => CODE_FILE.test(file) && !ignored(file));
  const problems = files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    const result = parseSync(file, source);
    // After a syntax error the parser stops early, so later comments would go unchecked without a word.
    const broken =
      result.errors.length === 0
        ? []
        : [`${file}: not parsable (${result.errors[0].message}); fix it or add it to ignore.`];
    return [...broken, ...languageProblems(file, commentsWithLines(source, result.comments), parsed.value)];
  });
  for (const problem of problems) console.error(problem);
  return problems.length === 0 ? 0 : 1;
};

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
/** The parsed command line: "run", "help", or an error message. */
const command = (args) => {
  try {
    const { values } = parseArgs({ args, options: { help: { type: "boolean", short: "h" } } });
    return values.help === true ? "help" : "run";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

if (isMain) {
  const USAGE = "Usage: node scripts/check-comment-language.mjs";
  const parsed = command(process.argv.slice(2));
  if (parsed === "run") process.exitCode = await main(DEFAULT_CONFIG);
  else if (parsed === "help") console.log(USAGE);
  else {
    console.error(`${parsed}\n${USAGE}`);
    process.exitCode = 2;
  }
}
