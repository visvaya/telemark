import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

import { inlineScriptTexts } from "./page-scripts.mjs";

// The inline script of index.html that adds Cloudflare's visit counter, run here against a stand-in page: the
// browser tests serve the game from another address, where the script must do nothing.
const COUNTER_SCRIPT = inlineScriptTexts(readFileSync(new URL("../../index.html", import.meta.url), "utf8")).find(
  (text) => text.includes("cloudflareinsights") === true,
);
const PUBLISHED_HOSTNAME = "telemark.visvaya.workers.dev";

function runOn(hostname) {
  const appended = [];
  const document = {
    createElement: (tagName) => ({
      tagName,
      attributes: {},
      setAttribute(name, value) {
        this.attributes[name] = value;
      },
    }),
    body: { appendChild: (element) => appended.push(element) },
  };
  runInNewContext(COUNTER_SCRIPT ?? "", { document, location: { hostname } });
  return appended;
}

test("the published game adds Cloudflare's counter as a module with the site's token", () => {
  const [counter, ...more] = runOn(PUBLISHED_HOSTNAME);
  assert.deepEqual(more, []);
  assert.equal(counter?.tagName, "script");
  assert.equal(counter?.type, "module");
  assert.equal(counter?.src, "https://static.cloudflareinsights.com/beacon.min.js");
  assert.deepEqual(JSON.parse(counter?.attributes["data-cf-beacon"] ?? "null"), {
    token: "a4ffe9422e08431d883abd2b2c99cfd1",
  });
});

test("a copy anywhere else adds nothing, so tests and development never report a visit", () => {
  for (const hostname of ["localhost", "127.0.0.1", "example.workers.dev", `${PUBLISHED_HOSTNAME}.example`]) {
    assert.deepEqual(runOn(hostname), [], hostname);
  }
});
