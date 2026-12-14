// Whether a change ships a different game, decided by building it: the base and the head are each built in a
// temporary worktree under one placeholder version and the content ids of the two packages are compared. A list of
// input files cannot tell: a tsconfig.json or a development tool in the lockfile may leave the package as it was.
// The number itself cannot stay in the build either, because it goes into the bundle and, through the bundle's
// hash, into the names of its files.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

import { RELEASE_FILES } from "./release-rules.mjs";

const PLACEHOLDER_VERSION = "0.0.0";
const PLACEHOLDER_SHA = "0".repeat(40);
const VERSION_FIELD = /"version": "[^"]*"/;
const LOCKFILE = "pnpm-lock.yaml";
// Ignored by git, the linter, the formatter and the duplication check.
const BUILDS_DIR = join(".scratch", "game-builds");

const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });

// pnpm as the script was started with it (`pnpm version:bump`), else from the path; on Windows that is a .cmd
// script, which only a shell runs. The arguments are fixed here, never from input.
function pnpm(cwd, args) {
  const entry = process.env["npm_execpath"];
  if (entry !== undefined && entry !== "" && /pnpm/.test(entry)) {
    execFileSync(process.execPath, [entry, ...args], { cwd, stdio: "inherit" });
    return;
  }
  execFileSync("pnpm", args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
}

/**
 * Dependencies for a worktree: the checkout's own when the commit has the same lockfile (a link, seconds), else an
 * install from the commit's lockfile (a pull request that changes dependencies; minutes on a slow machine). pnpm
 * never runs in a linked worktree: it would relink the checkout's packages to the worktree's path, and they would
 * dangle once the worktree is gone (seen 2026-12-14 with `pnpm exec`).
 */
function provideDependencies(root, dir) {
  if (readFileSync(join(root, LOCKFILE), "utf8") === readFileSync(join(dir, LOCKFILE), "utf8")) {
    symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "junction");
    return;
  }
  pnpm(dir, ["install", "--frozen-lockfile", "--prefer-offline", "--ignore-scripts"]);
}

/**
 * Removes a build worktree. The link to the checkout's dependencies goes first, so that deleting the worktree never
 * reaches into them; dependencies installed in the worktree are deleted here, where long paths work on Windows.
 */
function removeWorktree(root, dir) {
  const modules = join(dir, "node_modules");
  if (existsSync(modules) === true) {
    if (lstatSync(modules).isSymbolicLink() === true) unlinkSync(modules);
    else rmSync(modules, { recursive: true, force: true });
  }
  if (existsSync(dir) === true) git(root, "worktree", "remove", "--force", dir);
  git(root, "worktree", "prune");
}

/** The content id of the game a commit builds, under the placeholder version. */
function contentIdOfCommit(root, commit, name) {
  const dir = join(root, BUILDS_DIR, name);
  removeWorktree(root, dir);
  mkdirSync(join(root, BUILDS_DIR), { recursive: true });
  git(root, "worktree", "add", "--detach", dir, commit);
  try {
    const packageFile = join(dir, "package.json");
    writeFileSync(
      packageFile,
      readFileSync(packageFile, "utf8").replace(VERSION_FIELD, `"version": "${PLACEHOLDER_VERSION}"`),
    );
    provideDependencies(root, dir);
    const vite = join(dir, "node_modules", "vite", "bin", "vite.js");
    execFileSync(process.execPath, [vite, "build", "--logLevel", "warn"], { cwd: dir, stdio: "inherit" });
    execFileSync(process.execPath, ["scripts/write-release.mjs", "--source-sha", PLACEHOLDER_SHA], {
      cwd: dir,
      stdio: "inherit",
    });
    return JSON.parse(readFileSync(join(dir, "dist", RELEASE_FILES.RELEASE_JSON), "utf8")).contentId;
  } finally {
    removeWorktree(root, dir);
  }
}

/** Whether `head` builds a different game than `base` (commits or refs of the repository at `root`). */
export function gameChanges(root, base, head) {
  const baseId = contentIdOfCommit(root, base, "base");
  const headId = contentIdOfCommit(root, head, "head");
  console.log(`game builds: base ${baseId}, head ${headId}`);
  return baseId !== headId;
}
