import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const run = (...args) => spawnSync(process.execPath, ["scripts/git-hook.mjs", ...args], { encoding: "utf8" });

test("a title after -- is checked as a title, even one that looks like an option", () => {
  assert.equal(run("title", "--", "fix(ui): keep the focus").status, 0);
  assert.equal(run("title", "--", "--help").status, 1);
  assert.equal(run("title", "--", "Fix the menu").status, 1);
});

test("a title of the dependency bot may be longer", () => {
  const title = `build(deps): ${"a".repeat(90)}`;
  assert.equal(run("title", "--", title, "visvaya").status, 1);
  assert.equal(run("title", "--", title, "dependabot[bot]").status, 0);
});

test("CI passes the pull request title and its author after --", () => {
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
  assert.match(workflow, /node scripts\/git-hook\.mjs title -- "\$PR_TITLE" "\$PR_AUTHOR"/u);
});

test("an unknown command or option stops with the usage", () => {
  assert.equal(run("bogus").status, 2);
  assert.equal(run("--bogus").status, 2);
});
