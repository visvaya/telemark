import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { PACKAGE_STEPS } from "./game-builds.mjs";

test("the version check builds the game the way package.json does", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const steps = ["tsc --noEmit", ...PACKAGE_STEPS.map((step) => step.join(" "))];
  assert.equal(pkg.scripts.build, steps.join(" && "));
});

test("the browser tests build the game with the same steps", () => {
  const config = readFileSync(new URL("../../playwright.config.ts", import.meta.url), "utf8");
  const vite = /^const VITE_BUILD = "(.+)";$/m.exec(config)?.[1] ?? "";
  const build = /^const BUILD = `(.+)`;$/m.exec(config)?.[1] ?? "";
  const steps = PACKAGE_STEPS.map((step) => step.join(" ").replace(/^vite build/, vite));
  assert.equal(build.replaceAll("${VITE_BUILD}", vite), steps.join(" && "));
});
