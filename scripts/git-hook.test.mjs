import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const run = (...args) => spawnSync(process.execPath, ["scripts/git-hook.mjs", ...args], { encoding: "utf8" });

test("a title after -- is checked as a title, even one that looks like an option", () => {
  assert.equal(run("title", "--", "fix(ui): keep the focus").status, 0);
  assert.equal(run("title", "--", "--help").status, 1);
  assert.equal(run("title", "--", "Fix the menu").status, 1);
});

test("an unknown command or option stops with the usage", () => {
  assert.equal(run("bogus").status, 2);
  assert.equal(run("--bogus").status, 2);
});
