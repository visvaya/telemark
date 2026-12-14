import assert from "node:assert/strict";
import { test } from "node:test";

import { remark } from "remark";
import remarkGfm from "remark-gfm";

import { findDocLinkProblems } from "./doc-link-rules.mjs";

const TREE = new Set(["README.md", "docs/testing.md", "src/sim", "src/sim/replay.ts", "e2e"]);
const ROOTS = ["docs", "e2e", "scripts", "src"];
const exists = (path) => TREE.has(path);
/** Tracked or ignored; `src/generated` stands for build output that git ignores. */
const existsOrIgnored = (path) => exists(path) || path.startsWith("src/generated");
const OPTIONS = { tracked: exists, exists: existsOrIgnored, roots: ROOTS, repository: "visvaya/telemark" };
const parse = remark().use(remarkGfm);
const check = (file, text) => findDocLinkProblems([{ file, tree: parse.parse(text) }], OPTIONS);

test("paths that exist pass", () => {
  assert.deepEqual(
    check("README.md", "The replay is read by `src/sim/replay.ts` and tested in `e2e` and `src/sim`."),
    [],
  );
});

test("a missing backticked path is named with its file and line", () => {
  assert.deepEqual(check("docs/testing.md", "intro\nThe step lives in `src/sim/jump-step.ts`."), [
    "docs/testing.md:2: `src/sim/jump-step.ts` does not exist",
  ]);
});

test("a path in a table cell is checked", () => {
  assert.deepEqual(check("README.md", "| a | b |\n| - | - |\n| x | `src/gone.ts` |"), [
    "README.md:3: `src/gone.ts` does not exist",
  ]);
});

test("a line number or trailing punctuation after a path is not part of it", () => {
  assert.deepEqual(check("README.md", "`src/sim/replay.ts:12`, `src/sim/replay.ts:3-9`; (`src/sim`)."), []);
});

test("tokens outside the repository directories, with spaces or placeholders are not paths", () => {
  const text = [
    "`pnpm build` `dist/` `node_modules/x` `index.html` `src/**/*.test.ts` `e2e/<name>.spec.ts`",
    "`telemark-dist-${sha}` `src/{a,b}.ts` `docs/[id].md` `src/gone.ts and more`",
  ].join("\n");
  assert.deepEqual(check("README.md", text), []);
});

test("paths in fenced code blocks are not checked", () => {
  const text = ["```sh", "node scripts/missing.mjs `src/missing.ts`", "```", "~~~", "`src/gone.ts`", "~~~"].join("\n");
  assert.deepEqual(check("README.md", text), []);
});

test("an escaped backtick opens no code span, so the span after it is read", () => {
  assert.deepEqual(check("README.md", String.raw`a \` ` + "`src/sim/replay.ts` `src/gone.ts`"), [
    "README.md:1: `src/gone.ts` does not exist",
  ]);
});

test("problems of several documents keep their order", () => {
  const docs = [
    { file: "README.md", tree: parse.parse("`src/a.ts`") },
    { file: "docs/testing.md", tree: parse.parse("`src/b.ts`") },
  ];
  assert.deepEqual(findDocLinkProblems(docs, OPTIONS), [
    "README.md:1: `src/a.ts` does not exist",
    "docs/testing.md:1: `src/b.ts` does not exist",
  ]);
});

const checkLinks = (docs) =>
  findDocLinkProblems(
    docs.map(([file, text]) => ({ file, tree: parse.parse(text) })),
    OPTIONS,
  );

test("links to existing files and headings pass; external links and line anchors are not checked", () => {
  const text = [
    "# Replay format",
    "[a](docs/testing.md) [b](./src/sim/) [c](/e2e) [d](#replay-format) [e](docs/testing.md#steps)",
    "[f](https://example.com/gone) [g](mailto:x@example.com) [h](src/sim/replay.ts#L10-L20) [i](//cdn.example/x)",
  ].join("\n");
  assert.deepEqual(
    checkLinks([
      ["README.md", text],
      ["docs/testing.md", "## Steps"],
    ]),
    [],
  );
});

test("a dead file, a dead heading of the document and of another document are named with file and line", () => {
  const text = "[a](docs/gone.md)\n[b](#nowhere)\n[c](testing.md#gone)\n[d](../../outside.md)";
  assert.deepEqual(
    checkLinks([
      ["docs/a.md", "x"],
      ["docs/b.md", text],
      ["docs/testing.md", "# Steps"],
    ]),
    [
      "docs/b.md:1: link to `docs/gone.md` is dead",
      "docs/b.md:2: link to `#nowhere` is dead",
      "docs/b.md:3: link to `testing.md#gone` is dead",
      "docs/b.md:4: link to `../../outside.md` is dead",
    ],
  );
});

test("headings get GitHub's anchors, repeated ones a number", () => {
  const text = "# Faza `lądowania`, noty!\n## Steps\n## Steps\n[a](#faza-lądowania-noty) [b](#steps-1) [c](#steps-2)";
  assert.deepEqual(checkLinks([["README.md", text]]), ["README.md:4: link to `#steps-2` is dead"]);
});

test("a link to a path git ignores is dead, while a backticked one is not", () => {
  assert.deepEqual(
    checkLinks([["README.md", "[r](src/generated/report.html) [g](src/generated) `src/generated/report.html`"]]),
    ["README.md:1: link to `src/generated/report.html` is dead", "README.md:1: link to `src/generated` is dead"],
  );
});

test("a full URL of a file in this repository is checked like a link from the root", () => {
  const text = [
    "[a](https://github.com/visvaya/telemark/blob/master/docs/testing.md#steps)",
    "[b](https://github.com/visvaya/telemark/tree/v1.0/src/sim)",
    "[c](https://github.com/visvaya/telemark/blob/master/docs/gone.md)",
    "[d](https://github.com/visvaya/telemark/issues/1) [e](https://github.com/other/repo/blob/master/gone.md)",
  ].join("\n");
  assert.deepEqual(
    checkLinks([
      ["README.md", text],
      ["docs/testing.md", "## Steps"],
    ]),
    ["README.md:3: link to `https://github.com/visvaya/telemark/blob/master/docs/gone.md` is dead"],
  );
});

test("anchors ignore HTML in headings, match without case, keep a second hash and skip line anchors", () => {
  const text = [
    "# Press <kbd>Ctrl</kbd>",
    "## Steps",
    "[a](#press-ctrl) [b](#Steps) [c](#steps#gone) [d](#l10) [e](#L5C2)",
  ];
  assert.deepEqual(checkLinks([["README.md", text.join("\n")]]), ["README.md:3: link to `#steps#gone` is dead"]);
});
