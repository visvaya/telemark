import assert from "node:assert/strict";
import { test } from "node:test";

import { inlineScriptTexts } from "./page-scripts.mjs";

test("the inline classic scripts are read in order, exactly as written, and scripts with a source are not", () => {
  const html = [
    "<p>a</p><script>",
    "  one(1 < 2);",
    '</script><script type="module" src="/a.js"></script><script>two()</script>',
  ].join("\n");
  assert.deepEqual(inlineScriptTexts(html), ["\n  one(1 < 2);\n", "two()"]);
  assert.deepEqual(inlineScriptTexts("<p>none</p>"), []);
});

test("a script that is not closed is refused", () => {
  assert.throws(() => inlineScriptTexts("<script>open()"), /not closed/);
});
