import assert from "node:assert/strict";
import { test } from "node:test";

import { readBuildRecord } from "./font-build-record.mjs";

test("the committed Japanese font, glyph table and licences were built by the script and the font tools of today", () => {
  const { written, today } = readBuildRecord("tools/font/telemark-japanese.build.sha256", {});
  assert.deepEqual(Object.keys(written), [
    "tools/font/make_japanese_font.py",
    "tools/font/make_screen_font.py",
    "src/render/japanese-glyphs.ts",
    "src/ui/fonts/fusion-pixel-OFL.txt",
    "src/ui/fonts/telemark-japanese.woff2",
    "font-tools",
  ]);
  assert.deepEqual(
    today,
    written,
    "src/ui/fonts/telemark-japanese.woff2 is out of date: run tools/font/make_japanese_font.py " +
      "(see the header of that script)",
  );
});
