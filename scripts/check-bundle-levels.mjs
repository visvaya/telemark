// Quarterly reminder that the modern bundle can move up to the next ECMAScript year and the language level of
// tsconfig.json to the modern bundle's year, with a note on how the compatibility floor compares to Browserslist's
// "baseline widely available". The rules are in scripts/lib/bundle-levels.mjs.
// Exit code 1 when the modern bundle or tsconfig.json can move (the workflow run fails, which is the alarm), 0
// otherwise; the compatibility floor is only printed as a note.
// Usage: node scripts/check-bundle-levels.mjs
import { readFileSync } from "node:fs";

import bcd from "@mdn/browser-compat-data" with { type: "json" };
import browserslist from "browserslist";

import { BUNDLE_TARGETS } from "./lib/bundle-choice.mjs";
import { compatFloorResult, modernLevelResult, tsconfigLevelResult } from "./lib/bundle-levels.mjs";
import { acceptNoArguments } from "./lib/no-arguments.mjs";

acceptNoArguments("Usage: node scripts/check-bundle-levels.mjs");

const results = [
  { name: "modern bundle", ...modernLevelResult({ bcd, targets: BUNDLE_TARGETS.MODERN }) },
  {
    name: "compatibility bundle",
    ...compatFloorResult({ targets: BUNDLE_TARGETS.COMPAT, baseline: browserslist("baseline widely available") }),
  },
  {
    name: "language level",
    ...tsconfigLevelResult({
      compilerOptions: JSON.parse(readFileSync(new URL("../tsconfig.json", import.meta.url), "utf8")).compilerOptions,
    }),
  },
];
const PREFIX = { ok: "", note: "NOTE: ", outdated: "CAN MOVE UP: " };
for (const { name, status, text } of results) {
  // A note shows on the run page of the workflow, which an ordinary line of the log does not.
  console.log(status === "note" ? `::notice title=${name}::${text}` : `${name}: ${PREFIX[status]}${text}`);
}
process.exitCode = results.some(({ status }) => status === "outdated") ? 1 : 0;
