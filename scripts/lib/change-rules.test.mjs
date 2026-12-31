import assert from "node:assert/strict";
import { test } from "node:test";

import { classifyChanges, onlyVersionChanged } from "./change-rules.mjs";

const pr = (changed, versionOnlyInPackageJson = false) =>
  classifyChanges({ event: "pull_request", changed, versionOnlyInPackageJson });

test("a pull request with documentation only skips the browser tests and the hill stability check", () => {
  assert.deepEqual(pr(["README.md", "docs/testing.md"]), {
    browserTests: false,
    deployTool: false,
    hillStability: false,
    warnings: [],
  });
});

test("game code, the page, the build setup and the Lighthouse config need the browser tests", () => {
  for (const path of [
    "src/ui/app.tsx",
    "e2e/smoke.spec.ts",
    "public/_headers",
    "index.html",
    "scripts/check-dist.mjs",
    ".github/workflows/ci.yml",
    "package.json",
    "tsconfig.json",
    "playwright.config.ts",
    "pnpm-workspace.yaml",
    "pnpm-lock.yaml",
    "vite.config.ts",
    "lighthouserc.yml",
    ".github/actions/built-package/action.yml",
    "deploy/wrangler.jsonc",
    "src/ui/rooms/room-screen.tsx",
    "e2e/two-players.rooms.ts",
  ]) {
    assert.equal(pr([path]).browserTests, true, path);
  }
});

test("unit tests and their support files do not need the browser tests", () => {
  for (const path of [
    "src/sim/jumper.test.ts",
    "src/ui/__snapshots__/a.snap",
    "src/sim/test-support/x.ts",
    "src/original/test-support/y.ts",
  ]) {
    assert.equal(pr([path]).browserTests, false, path);
  }
  assert.equal(pr(["vite.config.ts.bak"]).browserTests, false);
  assert.equal(pr(["tools/re/src/a.py"]).browserTests, false);
});

test("the deployment tool is tried only by a pull request that changes it, the server or the way it runs", () => {
  assert.equal(pr(["deploy/wrangler.jsonc"]).deployTool, true);
  assert.equal(pr(["scripts/run-wrangler.mjs"]).deployTool, true);
  assert.equal(pr([".github/workflows/ci.yml"]).deployTool, true);
  assert.equal(pr([".github/actions/gitleaks/action.yml"]).deployTool, true);
  assert.equal(pr(["src/server/worker.ts"]).deployTool, true);
  assert.equal(pr(["src/multiplayer/room.ts"]).deployTool, true);
  assert.equal(pr(["scripts/check-room-server.mjs"]).deployTool, true);
  assert.equal(pr(["scripts/lib/check-server.mjs"]).deployTool, true);
  assert.equal(pr(["src/sim/jump-logic.ts"]).deployTool, true);
  assert.equal(pr(["vite.server.config.ts"]).deployTool, true);
  assert.equal(pr(["pnpm-lock.yaml"]).deployTool, true);
  assert.equal(pr(["src/main.tsx"]).deployTool, false);
  assert.equal(
    classifyChanges({ event: "push", changed: ["deploy/x"], versionOnlyInPackageJson: false }).deployTool,
    false,
  );
});

test("the hill stability check follows the hills, the simulation, the game and the way the check runs", () => {
  for (const path of [
    "src/hills/a.ts",
    "src/sim/b.ts",
    "src/game/c.ts",
    ".github/workflows/ci.yml",
    "vite.config.ts",
    "package.json",
  ]) {
    assert.equal(pr([path]).hillStability, true, path);
  }
  assert.equal(pr(["src/ui/menu.tsx"]).hillStability, false);
});

test("a version raise alone in package.json does not run the hill stability check", () => {
  assert.equal(pr(["package.json", "src/ui/menu.tsx"], true).hillStability, false);
  assert.equal(pr(["package.json"], true).browserTests, true);
  assert.equal(pr(["package.json", "src/sim/x.ts"], true).hillStability, true);
});

test("the default branch runs everything, and a push narrows only the hill stability check", () => {
  const push = classifyChanges({ event: "push", changed: ["README.md"], versionOnlyInPackageJson: false });
  assert.equal(push.browserTests, true);
  assert.equal(push.hillStability, false);
  const manual = classifyChanges({
    event: "workflow_dispatch",
    changed: ["README.md"],
    versionOnlyInPackageJson: false,
  });
  assert.equal(manual.hillStability, true);
});

test("a change that cannot be listed runs every check that depends on it, with a warning", () => {
  const result = classifyChanges({ event: "pull_request", changed: null, versionOnlyInPackageJson: false });
  assert.equal(result.browserTests, true);
  assert.equal(result.deployTool, true);
  assert.equal(result.hillStability, true);
  assert.equal(result.warnings.length, 1);
  assert.deepEqual(classifyChanges({ event: "schedule", changed: null, versionOnlyInPackageJson: false }).warnings, []);
});

test("only the version line counts as a version-only change of package.json", () => {
  const header = "diff --git a/package.json b/package.json\n--- a/package.json\n+++ b/package.json\n@@ -3 +3 @@\n";
  assert.equal(onlyVersionChanged(`${header}-  "version": "1.0.0",\n+  "version": "1.0.1",\n`), true);
  assert.equal(
    onlyVersionChanged(
      `${header}-  "version": "1.0.0",\n+  "version": "1.0.1",\n-    "knip": "1",\n+    "knip": "2",\n`,
    ),
    false,
  );
  assert.equal(onlyVersionChanged(`${header}-    "version": "1.0.0",\n`), false);
  assert.equal(onlyVersionChanged(""), false);
});
