import assert from "node:assert/strict";
import { test } from "node:test";

import { remark } from "remark";
import remarkGfm from "remark-gfm";

import { findDocLinkProblems } from "./doc-link-rules.mjs";

const TREE = new Set(["README.md", "docs/testing.md", "src/sim", "src/sim/replay.ts", "e2e"]);
const ROOTS = ["docs", "e2e", "scripts", "src"];
const exists = (path) => TREE.has(path);
const parse = remark().use(remarkGfm);
const check = (file, text) => findDocLinkProblems([{ file, tree: parse.parse(text) }], { exists, roots: ROOTS });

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
  assert.deepEqual(findDocLinkProblems(docs, { exists, roots: ROOTS }), [
    "README.md:1: `src/a.ts` does not exist",
    "docs/testing.md:1: `src/b.ts` does not exist",
  ]);
});
