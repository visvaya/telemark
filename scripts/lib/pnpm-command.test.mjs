import assert from "node:assert/strict";
import { test } from "node:test";

import { pnpmCommand } from "./pnpm-command.mjs";

test("a JavaScript entry of pnpm runs on Node", () => {
  for (const entry of ["/opt/pnpm/bin/pnpm.cjs", "/opt/pnpm/bin/pnpm.mjs", "C:/pnpm/bin/pnpm.js"]) {
    assert.deepEqual(pnpmCommand(entry, ["install"]), [process.execPath, [entry, "install"]]);
  }
});

test("pnpm's native executable runs by itself", () => {
  for (const entry of ["/cache/pnpm/12.30.1/pnpm-native", "C:/pnpm/pnpm.exe"]) {
    assert.deepEqual(pnpmCommand(entry, ["install"]), [entry, ["install"]]);
  }
});
