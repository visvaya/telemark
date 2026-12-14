// Guards the documentation of the repository: every relative Markdown link and every backticked path that starts
// with a directory of the repository must still exist. The rules live in scripts/lib/doc-link-rules.mjs.
// Usage: node scripts/check-doc-links.mjs  (from the repository root; reads the Markdown files git tracks)
//
// A backticked path exists when git tracks it (a file, or a directory that holds tracked files) or ignores it (the
// output of a build or a test run, which a fresh checkout does not have yet). Files on the disk that git neither
// tracks nor ignores do not count there. Links are checked by remark-validate-links on the disk, offline.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { posix } from "node:path";

import { remark } from "remark";
import remarkGfm from "remark-gfm";
import remarkValidateLinks from "remark-validate-links";
import { VFile } from "vfile";

import { findDocLinkProblems } from "./lib/doc-link-rules.mjs";

/** The hosted repository: names the host, so that a link that starts with a slash resolves from the root, as on GitHub. */
const REPOSITORY = "visvaya/telemark";

function trackedFiles(...patterns) {
  const output = execFileSync("git", ["ls-files", "-z", "--", ...patterns], { encoding: "utf8" });
  return output.split("\0").filter((path) => path !== "");
}

/** The directories above a file, nearest first. */
function directoriesOf(file) {
  const parents = [];
  for (let dir = posix.dirname(file); dir !== "."; dir = posix.dirname(dir)) parents.push(dir);
  return parents;
}

/** Every tracked file and every directory above one. */
const trackedPaths = (files) => new Set(files.flatMap((file) => [file, ...directoriesOf(file)]));

/**
 * Exit status 0 of `git check-ignore` means the path is ignored; 1 means it is not. A pattern with a trailing
 * slash matches only a directory, and git can tell a missing path is one only from that slash, so both forms
 * are asked.
 */
const ignoredAsGiven = (path) => spawnSync("git", ["check-ignore", "-q", "--no-index", "--", path]).status === 0;
const isIgnored = (path) => ignoredAsGiven(path) || ignoredAsGiven(`${path}/`);

/**
 * Parses a document and lets remark-validate-links check its relative links (files and headings of the document
 * itself; the plugin reads the disk, offline, and does not look into other documents for headings).
 * Returns the syntax tree for the rules of this repository and the problems of the links.
 */
async function readDocument(processor, file) {
  const document = new VFile({ path: file, value: readFileSync(file, "utf8") });
  const tree = processor.parse(document);
  await processor.run(tree, document);
  const problems = document.messages.map(({ line, reason }) => `${file}:${line}: ${reason}`);
  return { file, tree, problems };
}

async function main() {
  const tracked = trackedFiles();
  const known = trackedPaths(tracked);
  const roots = [...new Set(tracked.filter((path) => path.includes("/")).map((path) => path.split("/")[0]))];
  const exists = (path) => known.has(path) || isIgnored(path);
  const processor = remark().use(remarkGfm).use(remarkValidateLinks, { repository: REPOSITORY, root: process.cwd() });
  const docs = await Promise.all(trackedFiles("*.md").map((file) => readDocument(processor, file)));
  const problems = [...docs.flatMap((doc) => doc.problems), ...findDocLinkProblems(docs, { exists, roots })];
  for (const problem of problems) console.error(`check:doc-links: ${problem}`);
  if (problems.length > 0) return 1;
  console.log(`check:doc-links: ${docs.length} documents, no dead links or paths`);
  return 0;
}

process.exitCode = await main();
