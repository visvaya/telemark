// Usage:
//   node scripts/git-hook.mjs commit-msg <message file>   the commit-msg hook
//   node scripts/git-hook.mjs pre-commit                  the pre-commit hook
//   node scripts/git-hook.mjs title <title>               the pull request title check in CI
//   node scripts/git-hook.mjs install                     point git at .githooks (the prepare script)
// Exits 1 with the problems when a check fails.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkIdentity, checkMessage, checkTitle, identityEmail } from "./lib/commit-rules.mjs";

const USAGE = "usage: node scripts/git-hook.mjs commit-msg <file> | pre-commit | title <title> | install";

/** Files that oxfmt and oxlint read; the rest of a commit is left to the gate. */
const FORMATTED = /\.(c|m)?(j|t)sx?$|\.(json|jsonc|css|md|ya?ml)$/u;
const LINTED = /\.(c|m)?(j|t)sx?$/u;

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const gitOptional = (...args) => spawnSync("git", args, { encoding: "utf8" }).stdout.trim();

/** Runs a project tool's command line on the files, with no shell between; its own output says what is wrong. */
const tool = ([name, ...options], files) =>
  files.length === 0 ||
  spawnSync(process.execPath, [`node_modules/${name}/bin/${name}`, ...options, ...files], { stdio: "inherit" })
    .status === 0;

/**
 * Identity, then format and lint of the staged files as they are in the working tree: a file staged only in part
 * is checked whole, which can only report more than the commit holds.
 */
const preCommit = () => {
  const problems = checkIdentity({
    allowed: gitOptional("config", "hooks.ownerEmail"),
    author: identityEmail(gitOptional("var", "GIT_AUTHOR_IDENT")),
    committer: identityEmail(gitOptional("var", "GIT_COMMITTER_IDENT")),
  });
  const staged = git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0").filter(Boolean);
  const formatted = tool(
    ["oxfmt", "--check", "--no-error-on-unmatched-pattern"],
    staged.filter((file) => FORMATTED.test(file)),
  );
  const linted = tool(
    ["oxlint", "--deny-warnings"],
    staged.filter((file) => LINTED.test(file)),
  );
  return [
    ...problems,
    ...(formatted ? [] : ["Format the files above: corepack pnpm format."]),
    ...(linted ? [] : ["Fix the lint problems above."]),
  ];
};

const install = () => {
  if (gitOptional("rev-parse", "--is-inside-work-tree") !== "true") return [];
  git("config", "core.hooksPath", ".githooks");
  return [];
};

const run = ([command, argument, ...rest]) => {
  if (rest.length > 0) return null;
  if (command === "commit-msg" && argument !== undefined) return checkMessage(readFileSync(argument, "utf8"));
  if (command === "title" && argument !== undefined) return checkTitle(argument);
  if (command === "pre-commit" && argument === undefined) return preCommit();
  if (command === "install" && argument === undefined) return install();
  return null;
};

const parsed = (() => {
  try {
    return parseArgs({ allowPositionals: true, options: { help: { type: "boolean" } } });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return null;
  }
})();
if (parsed === null) {
  console.error(USAGE);
  process.exit(2);
}
const { values, positionals } = parsed;
if (values.help === true) {
  console.log(USAGE);
  process.exit(0);
}
const problems = run(positionals);
if (problems === null) {
  console.error(USAGE);
  process.exit(2);
}
for (const problem of problems) console.error(problem);
process.exitCode = problems.length === 0 ? 0 : 1;
