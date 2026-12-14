import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "check-doc-links.mjs");
const directories = [];

/** Runs the check in a new git repository that tracks the given files. */
function checkRepository(files) {
  const cwd = mkdtempSync(join(tmpdir(), "doc-links-"));
  directories.push(cwd);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, name)), { recursive: true });
    writeFileSync(join(cwd, name), text);
  }
  spawnSync("git", ["init", "-q"], { cwd });
  spawnSync("git", ["add", "."], { cwd });
  const { status, stderr, stdout } = spawnSync(process.execPath, [SCRIPT], { cwd, encoding: "utf8" });
  return { status, stderr, stdout };
}

after(() => {
  for (const directory of directories) rmSync(directory, { recursive: true, force: true });
});

test("links and paths that exist pass", () => {
  const { status, stdout } = checkRepository({
    "README.md": "[a](docs/a.md#top) [self](#intro) `docs/a.md`\n\n# Intro\n",
    "docs/a.md": "# Top\n\n[home](../README.md)\n",
  });
  assert.equal(status, 0);
  assert.match(stdout, /2 documents, no dead links or paths/);
});

test("dead links are reported with file and line, wherever the Markdown parser finds them", () => {
  const { status, stderr } = checkRepository({
    "README.md": [
      String.raw`a \` ` + "`b` [escaped](gone-escaped.md) `c`",
      "| x | y |",
      "| - | - |",
      "| [cell](gone-cell.md) | `docs/gone.md` |",
      "[dead anchor](#nowhere)",
      "Example `[x](gone-code.md)` and",
      "```md",
      "[y](gone-fence.md) `docs/gone-fence.md`",
      "```",
    ].join("\n"),
    "docs/a.md": "x",
  });
  assert.equal(status, 1);
  const lines = stderr.trim().split("\n");
  assert.match(lines.join("\n"), /README\.md:1:.*gone-escaped\.md/);
  assert.match(lines.join("\n"), /README\.md:4:.*gone-cell\.md/);
  assert.match(lines.join("\n"), /README\.md:4: `docs\/gone\.md` does not exist/);
  assert.match(lines.join("\n"), /README\.md:5:.*nowhere/);
  assert.equal(lines.length, 4, stderr);
  assert.ok(lines.every((line) => line.startsWith("check:doc-links: ")));
});
