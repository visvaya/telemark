import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { PACKAGE_STEPS } from "./game-builds.mjs";

test("the version check builds the game the way package.json does", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const steps = ["tsc --noEmit", ...PACKAGE_STEPS.map((step) => step.join(" "))];
  assert.equal(pkg.scripts.build, steps.join(" && "));
});
