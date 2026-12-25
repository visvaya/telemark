import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { posix } from "node:path";
import { test } from "node:test";

// Only a module's own imports: the canaries also hold planted import statements as text. A long list of names
// ends on its own line, after the closing brace.
const LOCAL_IMPORT = /^(?:import .*|\}) from "(\.\.?\/[^"]+)";$/gm;

/** The repository paths of the modules a script imports from beside it. */
const helpersOf = (script) =>
  [...readFileSync(script, "utf8").matchAll(LOCAL_IMPORT)].map((match) =>
    posix.join(posix.dirname(script), String(match[1])),
  );

test("the canaries workflow runs on a pull request that changes a helper of a script it watches", () => {
  const workflow = readFileSync(".github/workflows/gate-canaries.yml", "utf8");
  const watched = [...workflow.matchAll(/- "(scripts\/[^"*]+\.mjs)"/g)].map((match) => String(match[1]));
  const helpers = watched.flatMap(helpersOf);

  assert.ok(watched.includes("scripts/gate-canaries.mjs"));
  assert.notEqual(helpers.length, 0);
  for (const helper of helpers) assert.ok(watched.includes(helper), `${helper} is not watched`);
});
