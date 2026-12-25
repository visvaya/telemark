import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the canaries workflow runs on a pull request that changes a helper of the canaries", () => {
  const script = readFileSync("scripts/gate-canaries.mjs", "utf8");
  const workflow = readFileSync(".github/workflows/gate-canaries.yml", "utf8");
  // Only the script's own imports: the canaries also hold planted import statements as text.
  const helpers = [...script.matchAll(/^import .* from "\.\/([^"]+)";$/gm)].map((match) => String(match[1]));

  assert.notEqual(helpers.length, 0);
  for (const path of helpers) assert.ok(workflow.includes(`"scripts/${path}"`), `scripts/${path} is not watched`);
});
