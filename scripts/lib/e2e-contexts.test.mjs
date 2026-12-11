import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Every browser context of the browser tests must stand an empty script in for the visit counter of the page
// (e2e/support/fixtures.ts, stubVisitCounter); a context made by hand that forgets it reports the test to
// Cloudflare as a visit. The `context` fixture does it; anything else calling `browser.newContext(` has to.
const E2E_DIR = fileURLToPath(new URL("../../e2e/", import.meta.url));
// Every call that makes a browser context: newContext, a page of its own straight from the browser, a profile.
const CONTEXT_CALL = /\b(?:newContext|browser\.newPage|launchPersistentContext)\(/;
const STUB_CALL = "stubVisitCounter(";
// How far after the context is made the stub may come: the statement that makes it and the next one.
const STUB_WITHIN_LINES = 3;

function sourceFiles(dir) {
  return readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((path) => /\.(?:ts|mts)$/.test(path));
}

test("every browser context a test makes by hand gets the stand-in for the visit counter", () => {
  const unstubbed = [];
  for (const path of sourceFiles(E2E_DIR)) {
    const lines = readFileSync(join(E2E_DIR, path), "utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      if (!CONTEXT_CALL.test(line)) return;
      const following = lines.slice(index, index + STUB_WITHIN_LINES).join("\n");
      if (!following.includes(STUB_CALL)) unstubbed.push(`e2e/${path.split(sep).join("/")}:${index + 1}`);
    });
  }
  assert.deepEqual(unstubbed, [], "call stubVisitCounter(context) right after browser.newContext()");
});
