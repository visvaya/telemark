// Usage:
//   node scripts/git-hook.mjs commit-msg -- <message file>   the commit-msg hook
//   node scripts/git-hook.mjs pre-commit                  the pre-commit hook
//   node scripts/git-hook.mjs title -- <title> [<author>]    the pull request title check in CI
//   node scripts/git-hook.mjs install                     point git at .githooks (the prepare script)
// Exits 1 with the problems when a check fails. The `--` keeps a value that starts with a dash (a title
// such as "--help") from being read as an option.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkIdentity, checkMessage, checkTitle, identityEmail } from "./lib/commit-rules.mjs";

const USAGE =
  "usage: node scripts/git-hook.mjs commit-msg -- <file> | pre-commit | title -- <title> [<author>] | install";
const HOOKS_PATH = ".githooks";

/** Files that oxfmt and oxlint read; the rest of a commit is left to the gate. */
const FORMATTED = /\.(c|m)?(j|t)sx?$|\.(json|jsonc|css|md|ya?ml)$/u;
const LINTED = /\.(c|m)?(j|t)sx?$/u;

const gitRaw = (...args) => execFileSync("git", args, { encoding: "utf8" });
const git = (...args) => gitRaw(...args).trim();
/** A git answer that may be missing (an unset key, no git at all): empty then. */
const gitOptional = (...args) => spawnSync("git", args, { encoding: "utf8" }).stdout?.trim() ?? "";

/** Runs a project tool's command line on the files, with no shell between; its own output says what is wrong. */
const tool = ([name, ...options], files) => {
  if (files.length === 0) return true;
  const result = spawnSync(process.execPath, [`node_modules/${name}/bin/${name}`, ...options, ...files], {
    stdio: "inherit",
  });
  if (result.error !== undefined) console.error(`${name} did not start: ${result.error.message}`);
  return result.status === 0;
};

/** The file names a git diff lists, kept whole (names may start or end with a space). */
const names = (...args) =>
  gitRaw(...args, "--name-only", "-z")
    .split("\0")
    .filter((name) => name !== "");

/**
 * Identity, then format and lint of the staged files as they are in the working tree. A file with changes that
 * are not staged is checked in its working copy, which may differ from the commit either way; the hook names such
 * files, and CI checks the commit itself.
 */
const preCommit = () => {
  const problems = checkIdentity({
    allowed: gitOptional("config", "hooks.ownerEmail"),
    author: identityEmail(gitOptional("var", "GIT_AUTHOR_IDENT")),
    committer: identityEmail(gitOptional("var", "GIT_COMMITTER_IDENT")),
  });
  const staged = names("diff", "--cached", "--diff-filter=ACMR");
  const unstaged = new Set(names("diff"));
  for (const file of staged.filter((name) => unstaged.has(name)))
    console.log(`${file}: checked as in the working tree, which holds changes that are not staged.`);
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

/** Points git at .githooks, unless the clone already uses hooks of its own (a path it set); then says so. */
const install = () => {
  if (gitOptional("rev-parse", "--is-inside-work-tree") !== "true") return [];
  const current = gitOptional("config", "core.hooksPath");
  if (current === "" || current === HOOKS_PATH) git("config", "core.hooksPath", HOOKS_PATH);
  else console.log(`core.hooksPath is ${current}; the hooks in ${HOOKS_PATH} are not installed.`);
  return [];
};

/**
 * git's comment string (`core.commentString`, else `core.commentChar`); "auto" picks one per message, which a hook
 * cannot know, so it counts as the default.
 */
const commentChar = () => {
  const commentString = gitOptional("config", "core.commentString");
  const configured = commentString === "" ? gitOptional("config", "core.commentChar") : commentString;
  return configured === "" || configured === "auto" ? "#" : configured;
};

const run = ([command, argument, author, ...rest]) => {
  if (rest.length > 0 || (author !== undefined && command !== "title")) return null;
  if (command === "commit-msg" && argument !== undefined)
    return checkMessage(readFileSync(argument, "utf8"), commentChar());
  if (command === "title" && argument !== undefined) return checkTitle(argument, author);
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
