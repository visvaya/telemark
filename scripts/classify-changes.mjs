// Decides which parts of CI the checked-out change needs (rules in scripts/lib/change-rules.mjs) and writes
// `browser_tests`, `deploy_tool` and `hill_stability` (true or false) to $GITHUB_OUTPUT, and to the log.
// A pull request is checked out as its merge and a push as the new head, so the first parent is the base.
// Usage: node scripts/classify-changes.mjs  (reads GITHUB_EVENT_NAME, as set by GitHub Actions)
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { classifyChanges, onlyVersionChanged } from "./lib/change-rules.mjs";
import { acceptNoArguments } from "./lib/no-arguments.mjs";

const USAGE = "Usage: node scripts/classify-changes.mjs";

acceptNoArguments(USAGE);

/** The output of `git <args>`, or null when git fails. */
const git = (args) => {
  const result = spawnSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  return result.status === 0 ? result.stdout : null;
};

// A renamed file is listed under its old and its new name, so moving a file out of src/ counts.
const listed = git(["diff", "--name-only", "--no-renames", "HEAD^1", "HEAD"]);
const changed = listed === null ? null : listed.split("\n").filter((line) => line !== "");
const packageJsonDiff =
  changed?.includes("package.json") === true ? git(["diff", "-U0", "HEAD^1", "HEAD", "--", "package.json"]) : null;
const result = classifyChanges({
  event: process.env["GITHUB_EVENT_NAME"] ?? "",
  changed,
  versionOnlyInPackageJson: packageJsonDiff !== null && onlyVersionChanged(packageJsonDiff),
});

for (const warning of result.warnings) console.log(`::warning::${warning}`);
const lines = [
  `browser_tests=${String(result.browserTests)}`,
  `deploy_tool=${String(result.deployTool)}`,
  `hill_stability=${String(result.hillStability)}`,
];
console.log(lines.join("\n"));
const output = process.env["GITHUB_OUTPUT"];
if (output !== undefined && output !== "") appendFileSync(output, `${lines.join("\n")}\n`);
