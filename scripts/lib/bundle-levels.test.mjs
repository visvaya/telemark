import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import bcd from "@mdn/browser-compat-data" with { type: "json" };

import { BUNDLE_TARGETS, COMPAT_FLOOR_BUILT_INS, MODERN_BUILT_INS } from "./bundle-choice.mjs";
import {
  NEXT_YEAR,
  addedVersion,
  bcdNode,
  compatFloorResult,
  levelFor,
  minimumVersions,
  modernLevelResult,
  tsconfigLevelResult,
} from "./bundle-levels.mjs";
import { inlineScriptTexts } from "./page-scripts.mjs";

const modern = minimumVersions(BUNDLE_TARGETS.MODERN);

test("the modern bundle starts, for every engine, at the version that has all of MODERN_BUILT_INS", () => {
  // A browser that passes the page's runtime test then runs the modern code, and no browser that could is sent
  // to the compatibility bundle.
  assert.deepEqual(levelFor(bcd, MODERN_BUILT_INS, Object.keys(modern)), modern);
});

test("the compatibility bundle starts, for every engine, at the version that has all of COMPAT_FLOOR_BUILT_INS", () => {
  // The page lets exactly the browsers of BUNDLE_TARGETS.COMPAT in: a lower floor in the targets would send
  // browsers without the polyfills they need, a higher one would turn away browsers the bundle serves.
  const compat = minimumVersions(BUNDLE_TARGETS.COMPAT);
  assert.deepEqual(levelFor(bcd, COMPAT_FLOOR_BUILT_INS, Object.keys(compat)), compat);
});

test("the page's script tries a lookbehind, which every engine has from the compatibility floor on", () => {
  // No build lowers a lookbehind in a pattern of the game's code, so the page must turn away an engine without it.
  const [script] = inlineScriptTexts(readFileSync(new URL("../../index.html", import.meta.url), "utf8"));
  assert.match(script ?? "", /new RegExp\("\(\?<=a\)b"\)\.test\("ab"\)/);
  // The data keeps the lookbehind under javascript.regular_expressions, outside the roots bcdNode reads.
  const data = {
    ...bcd,
    javascript: { builtins: { lookbehind: bcd.javascript.regular_expressions.lookbehind_assertion } },
  };
  for (const [engine, floor] of Object.entries(minimumVersions(BUNDLE_TARGETS.COMPAT)))
    assert.ok(addedVersion(data, "lookbehind", engine) <= floor, engine);
});

test("every built-in of the lists has a record in the browser data", () => {
  for (const builtIn of [...MODERN_BUILT_INS, ...COMPAT_FLOOR_BUILT_INS, ...NEXT_YEAR.BUILT_INS])
    // oxlint-disable-next-line no-underscore-dangle
    assert.notEqual(bcdNode(bcd, builtIn)?.__compat, undefined, builtIn);
});

const fake = (support, status = "current") => ({
  javascript: { builtins: { Math: { sumPrecise: { __compat: { support: { chrome: support } } } } } },
  browsers: {
    chrome: {
      releases: { 117: { status }, 138: { status }, 139: { status }, 140: { status }, 141: { status: "beta" } },
    },
  },
});

test("a flagged, partial, removed or unreleased version does not count", () => {
  assert.equal(
    addedVersion(
      fake([
        { version_added: "141" },
        { version_added: "139", flags: [{}] },
        { version_added: "138", partial_implementation: true },
        { version_added: "140" },
      ]),
      "Math.sumPrecise",
      "chrome",
    ),
    140,
  );
  assert.equal(
    addedVersion(
      fake([{ version_added: "117", version_removed: "119" }, { version_added: "140" }]),
      "Math.sumPrecise",
      "chrome",
    ),
    140,
  );
  assert.equal(addedVersion(fake({ version_added: "140" }, "esr"), "Math.sumPrecise", "chrome"), 140);
  assert.equal(addedVersion(fake({ version_added: "141" }), "Math.sumPrecise", "chrome"), Infinity);
  assert.equal(addedVersion(fake({ version_added: false }), "Math.sumPrecise", "chrome"), Infinity);
});

test("the modern bundle can move up only when every engine has the next year's built-ins", () => {
  const targets = ["chrome >= 136"];
  const base = { targets, builtIns: ["Math.sumPrecise"], year: 2026 };
  assert.equal(modernLevelResult({ ...base, bcd: fake({ version_added: "140" }) }).status, "outdated");
  assert.match(modernLevelResult({ ...base, bcd: fake({ version_added: "140" }) }).text, /chrome 140/);
  assert.equal(modernLevelResult({ ...base, bcd: fake({ version_added: "141" }) }).status, "ok");
});

test("the compatibility floor is only a note, and only when baseline widely available is above it for every engine", () => {
  const targets = ["chrome >= 111", "safari >= 16.4"];
  const above = compatFloorResult({ targets, baseline: ["chrome 125", "chrome 126", "safari 17.5", "safari 18"] });
  assert.equal(above.status, "note");
  assert.match(above.text, /chrome 125, safari 17\.5/);
  assert.equal(compatFloorResult({ targets, baseline: ["chrome 125", "safari 16.4"] }).status, "ok");
});

test("the tsconfig level can move up when target or lib is below the bundles' year", () => {
  const outdated = tsconfigLevelResult({ compilerOptions: { target: "ES2023", lib: ["ES2023", "DOM"] }, year: 2025 });
  assert.equal(outdated.status, "outdated");
  assert.match(outdated.text, /tsconfig lib ES2023 can move up to ES2025/);
  assert.equal(
    tsconfigLevelResult({ compilerOptions: { target: "ES2025", lib: ["ES2025", "DOM"] }, year: 2025 }).status,
    "ok",
  );
  assert.equal(
    tsconfigLevelResult({ compilerOptions: { target: "ES2025", lib: ["ES2023"] }, year: 2025 }).status,
    "outdated",
  );
});
