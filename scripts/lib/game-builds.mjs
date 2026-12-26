// Whether a change ships a different game, decided by building it: the base and the head are each built in a
// temporary worktree under one placeholder version and the content ids of the two packages are compared. A list of
// input files cannot tell: a tsconfig.json or a development tool in the lockfile may leave the package as it was.
// The number itself cannot stay in the build either, because it goes into the bundle and, through the bundle's
// hash, into the names of its files.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { pnpmCommand } from "./pnpm-command.mjs";
import { RELEASE_FILES } from "./release-rules.mjs";
import { withVersion } from "./version-rules.mjs";

const PLACEHOLDER_VERSION = "0.0.0";
const PLACEHOLDER_SHA = "0".repeat(40);
// The steps of `scripts.build` in package.json that make the package, run here as they are listed; tsc before them
// only checks. A test keeps `scripts.build` equal to these, and a pull request that changes the build script counts
// as a change of the game.
export const PACKAGE_STEPS = [
  ["vite", "build"],
  ["vite", "build", "--config", "vite.server.config.ts"],
  ["node", "scripts/write-release.mjs"],
];
const LOCKFILE = "pnpm-lock.yaml";
// Inside the checkout, so that a worktree without dependencies of its own resolves the checkout's node_modules by
// walking up; ignored by git, the linter, the formatter and the duplication check.
const BUILDS_DIR = join(".scratch", "game-builds");

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });

// pnpm as the script was started with it (`pnpm version:bump`), else from the path; on Windows that is a .cmd
// script, which only a shell runs. The arguments are fixed here, never from input.
function pnpm(cwd, args) {
  const entry = process.env["npm_execpath"];
  if (entry !== undefined && /pnpm/.test(entry)) {
    execFileSync(...pnpmCommand(entry, args), { cwd, stdio: "inherit" });
    return;
  }
  execFileSync("pnpm", args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
}

// Installed dependencies are deleted here, where long paths work on Windows; the worktree never holds a link.
function removeWorktree(root, dir) {
  rmSync(join(dir, "node_modules"), { recursive: true, force: true });
  if (existsSync(dir) === true) git(root, "worktree", "remove", "--force", dir);
  git(root, "worktree", "prune");
}

/**
 * The content id of the game a commit builds, under the placeholder version. With the checkout's lockfile the
 * worktree uses the checkout's dependencies; else it installs its own (a pull request that changes dependencies;
 * minutes on a slow machine).
 */
function contentIdOfCommit(root, commit, dir) {
  git(root, "worktree", "add", "--detach", dir, commit);
  try {
    const packageFile = join(dir, "package.json");
    writeFileSync(packageFile, withVersion(readFileSync(packageFile, "utf8"), PLACEHOLDER_VERSION));
    const own = readFileSync(join(root, LOCKFILE), "utf8") !== readFileSync(join(dir, LOCKFILE), "utf8");
    if (own) pnpm(dir, ["install", "--frozen-lockfile", "--prefer-offline", "--ignore-scripts"]);
    const vite = join(own ? dir : root, "node_modules", "vite", "bin", "vite.js");
    const extra = { vite: ["--logLevel", "warn"], node: ["--source-sha", PLACEHOLDER_SHA] };
    for (const [tool, ...args] of PACKAGE_STEPS) {
      const entry = tool === "vite" ? [vite] : [];
      execFileSync(process.execPath, [...entry, ...args, ...extra[tool]], { cwd: dir, stdio: "inherit" });
    }
    return JSON.parse(readFileSync(join(dir, "dist", RELEASE_FILES.RELEASE_JSON), "utf8")).contentId;
  } finally {
    removeWorktree(root, dir);
  }
}

const buildScriptAt = (root, commit) => JSON.parse(git(root, "show", `${commit}:package.json`)).scripts?.build;

/** Whether `head` builds a different game than `base` (commits or refs of the repository at `root`). */
export function gameChanges(root, base, head) {
  if (buildScriptAt(root, base) !== buildScriptAt(root, head)) {
    console.log("game builds: the build script changed");
    return true;
  }
  // A directory of this run's own, so that two runs in one checkout never remove each other's worktrees.
  mkdirSync(join(root, BUILDS_DIR), { recursive: true });
  const runDir = mkdtempSync(join(root, BUILDS_DIR, "run-"));
  try {
    const baseId = contentIdOfCommit(root, base, join(runDir, "base"));
    const headId = contentIdOfCommit(root, head, join(runDir, "head"));
    console.log(`game builds: base ${baseId}, head ${headId}`);
    return baseId !== headId;
  } finally {
    rmSync(runDir, { recursive: true, force: true });
  }
}
