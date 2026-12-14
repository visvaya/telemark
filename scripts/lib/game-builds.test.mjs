import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { BUILD_SCRIPT } from "./game-builds.mjs";

test("the version check builds the game the way package.json does", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.scripts.build, BUILD_SCRIPT);
});
