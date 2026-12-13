#!/usr/bin/env node
// Fails when a tracked text file holds an em dash or an emoji: the sources and the documentation use an en dash
// or a middle dot instead, and no emoji. `git grep` searches every tracked text file; it exits 1 when nothing
// matches, which is the passing result, so any other exit (a match, or a failed search) fails the check.
// Usage: node scripts/check-characters.mjs
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";

import { FORBIDDEN_CHARACTER_RANGES } from "./lib/commit-rules.mjs";

const USAGE = "Usage: node scripts/check-characters.mjs";
const codePoint = (code) => String.raw`\x{${code.toString(16)}}`;
const FORBIDDEN = FORBIDDEN_CHARACTER_RANGES.map(([low, high]) =>
  low === high ? codePoint(low) : `[${codePoint(low)}-${codePoint(high)}]`,
).join("|");
const NO_MATCH = 1;

try {
  const { values } = parseArgs({ options: { help: { type: "boolean", short: "h" } } });
  if (values.help === true) {
    console.log(USAGE);
    process.exit(0);
  }
} catch (error) {
  console.error(`${error instanceof Error ? error.message : String(error)}\n${USAGE}`);
  process.exit(2);
}

const search = spawnSync("git", ["grep", "-nIP", FORBIDDEN], {
  encoding: "utf8",
  env: { ...process.env, LC_ALL: "C.UTF-8" },
  maxBuffer: 64 * 1024 * 1024,
});
if (search.status === NO_MATCH) process.exit(0);
process.stdout.write(search.stdout ?? "");
process.stderr.write(search.stderr ?? "");
console.error(
  search.status === 0
    ? "Em dashes or emoji found: use an en dash or a middle dot, and no emoji."
    : `The search itself failed (exit ${String(search.status)}${search.error === undefined ? "" : `, ${search.error.message}`}).`,
);
process.exit(1);
