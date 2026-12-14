// Sets `version` in package.json for a pull request about to be opened: the next version after the one on the
// default branch, by the step the title names, when the change gives a different game; the same version
// otherwise. The same rules check the pull request in CI (scripts/check-version.mjs).
//
// Usage: node scripts/bump-version.mjs "<pull request title>" [--base <ref>]   (default base: origin/master)
//   Builds the committed HEAD and the point where it left <ref> (scripts/lib/game-builds.mjs), so commit the
//   change first; uncommitted changes other than package.json stop it.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { gameChanges } from "./lib/game-builds.mjs";
import { onlyVersionChanged } from "./lib/change-rules.mjs";
import { bumpOfTitle, nextVersion, withVersion } from "./lib/version-rules.mjs";

const PACKAGE_FILE = "package.json";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { base: { type: "string", default: "origin/master" } },
  });
  const title = positionals[0];
  if (title === undefined) {
    console.error('bump-version: give the title of the pull request, for example "feat(ui): show the version"');
    return 1;
  }
  const uncommitted = git("status", "--porcelain", "--untracked-files=no")
    .split("\n")
    .filter((line) => line !== "")
    // An earlier run's own edit may stay; any other change of package.json would not be built.
    .filter(
      (line) => line.slice(3) !== PACKAGE_FILE || onlyVersionChanged(git("diff", "HEAD", "--", PACKAGE_FILE)) !== true,
    );
  if (uncommitted.length > 0) {
    console.error("bump-version: commit the change first; the version follows what the committed HEAD builds");
    return 1;
  }
  const fork = git("merge-base", values.base, "HEAD").trim();
  const basePackage = JSON.parse(git("show", `${fork}:${PACKAGE_FILE}`));
  const text = readFileSync(PACKAGE_FILE, "utf8");
  const version = gameChanges(git("rev-parse", "--show-toplevel").trim(), fork, "HEAD")
    ? nextVersion(basePackage.version, bumpOfTitle(title))
    : basePackage.version;
  writeFileSync(PACKAGE_FILE, withVersion(text, version));
  console.log(`bump-version: ${basePackage.version} on ${values.base}, ${version} here`);
  return 0;
}

process.exitCode = main();
