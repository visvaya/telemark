// Quarterly reminder that the two bundles can move up: the modern bundle to the next ECMAScript year, the
// compatibility bundle to Browserslist's "baseline widely available". The rules are in scripts/lib/bundle-levels.mjs.
// Exit code 1 when either can move (the workflow run fails, which is the alarm), 0 otherwise.
// Usage: node scripts/check-bundle-levels.mjs
import bcd from "@mdn/browser-compat-data" with { type: "json" };
import browserslist from "browserslist";

import { BUNDLE_TARGETS } from "./lib/bundle-choice.mjs";
import { compatFloorResult, modernLevelResult } from "./lib/bundle-levels.mjs";
import { acceptNoArguments } from "./lib/no-arguments.mjs";

acceptNoArguments("Usage: node scripts/check-bundle-levels.mjs");

const results = [
  { name: "modern bundle", ...modernLevelResult({ bcd, targets: BUNDLE_TARGETS.MODERN }) },
  {
    name: "compatibility bundle",
    ...compatFloorResult({ targets: BUNDLE_TARGETS.COMPAT, baseline: browserslist("baseline widely available") }),
  },
];
for (const { name, status, text } of results) console.log(`${name}: ${status === "ok" ? "" : "CAN MOVE UP, "}${text}`);
process.exitCode = results.some(({ status }) => status !== "ok") ? 1 : 0;
