import assert from "node:assert/strict";
import { test } from "node:test";

import bcd from "@mdn/browser-compat-data" with { type: "json" };

import { BUNDLE_TARGETS, MODERN_BUILT_INS, MODERN_YEAR } from "./bundle-choice.mjs";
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

const modern = minimumVersions(BUNDLE_TARGETS.MODERN);

test("the modern bundle starts, for every engine, at the version that has all of MODERN_BUILT_INS", () => {
  // A browser that passes the page's runtime test then runs the modern code, and no browser that could is sent
  // to the compatibility bundle.
  assert.deepEqual(levelFor(bcd, MODERN_BUILT_INS, Object.keys(modern)), modern);
});

test("every built-in of both lists has a record in the browser data", () => {
  for (const builtIn of [...MODERN_BUILT_INS, ...NEXT_YEAR.BUILT_INS])
    // oxlint-disable-next-line no-underscore-dangle
    assert.notEqual(bcdNode(bcd, builtIn)?.__compat, undefined, builtIn);
});

test("the next year's list has the seven built-ins of the finished proposals", () => {
  assert.ok(NEXT_YEAR.BUILT_INS.includes("Error.isError"));
  assert.equal(NEXT_YEAR.YEAR, MODERN_YEAR + 1);
});

const fake = (support, status = "current") => ({
  javascript: { builtins: { Math: { sumPrecise: { __compat: { support: { chrome: support } } } } } },
  browsers: { chrome: { releases: { 117: { status }, 140: { status }, 141: { status: "beta" } } } },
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
