import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// The deploy tool has a manifest of its own with the same Node floor and pnpm. The weekly freshness check reads
// only the root manifest, so raising the root alone would leave the deploy tool on an older floor unnoticed.
const readManifest = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

test("the deploy tool keeps the Node floor and the pnpm of the root manifest", () => {
  const root = readManifest("package.json");
  const deploy = readManifest("deploy/package.json");
  assert.equal(deploy.engines.node, root.engines.node, "set engines.node in deploy/package.json to the root's");
  assert.equal(deploy.packageManager, root.packageManager, "set packageManager in deploy/package.json to the root's");
});
