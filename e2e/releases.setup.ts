import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { BUNDLE_META } from "../scripts/lib/bundle-choice.mjs";
import {
  DIST_DIR,
  PROJECT_ROOT,
  RELEASE_A,
  RELEASE_B,
  RELEASE_COMPAT,
  RELEASES_DIR,
  SINGLE_FILE_DIR,
  SINGLE_FILE_NAME,
  type TestRelease,
} from "./releases/paths";

/** Name of the script in release B: the same code under another content hash, as a real rebuild gives. */
const SCRIPT_B = "index-RELEASEB.js";

function run(script: string, args: readonly string[]): void {
  execFileSync(process.execPath, [join("scripts", script), ...args], { cwd: PROJECT_ROOT, stdio: "pipe" });
}

/** Gives the release another modern entry and a page that points to it; the compatibility bundle stays. */
function changeScript(release: TestRelease): void {
  const assets = join(release.dir, "assets");
  const page = join(release.dir, "index.html");
  const html = readFileSync(page, "utf8");
  // The entry, not the first script of the folder: the chunks of the languages are beside it.
  const script = new RegExp(`<meta name="${BUNDLE_META.MODERN_ENTRY}" content="/assets/([^"]+)"`).exec(html)?.[1];
  if (script === undefined) throw new Error("The build has no script to change");
  const code = readFileSync(join(assets, script), "utf8");
  renameSync(join(assets, script), join(assets, SCRIPT_B));
  writeFileSync(join(assets, SCRIPT_B), `${code}\n// release b\n`);
  writeFileSync(page, html.replaceAll(script, SCRIPT_B));
}

// Both releases are copies of the build under test, finished by the project's own release step, so the tests
// switch between two packages made exactly as the deployed one is. Neither replaces dist/.
test("prepare two releases and the single-file page", () => {
  rmSync(RELEASES_DIR, { recursive: true, force: true });
  for (const release of [RELEASE_A, RELEASE_B]) cpSync(DIST_DIR, release.dir, { recursive: true });
  changeScript(RELEASE_B);
  for (const release of [RELEASE_A, RELEASE_B]) {
    run("write-release.mjs", ["--dist", release.dir, "--source-sha", release.sourceSha]);
  }
  cpSync(RELEASE_A.dir, RELEASE_COMPAT.dir, { recursive: true });
  const compatWorker = join(RELEASE_COMPAT.dir, "sw.js");
  const worker = readFileSync(compatWorker, "utf8");
  expect(worker).toContain('"RegExp.escape"');
  writeFileSync(compatWorker, worker.replace('"RegExp.escape"', '"RegExp.noSuchBuiltIn"'));
  run("build-single-file.mjs", [join(SINGLE_FILE_DIR, SINGLE_FILE_NAME)]);

  const workerOf = (release: TestRelease): string => readFileSync(join(release.dir, "sw.js"), "utf8");
  expect(workerOf(RELEASE_A)).not.toBe(workerOf(RELEASE_B));
  expect(workerOf(RELEASE_B)).toContain(SCRIPT_B);
  const pageOf = (release: TestRelease): string => readFileSync(join(release.dir, "index.html"), "utf8");
  expect(pageOf(RELEASE_B)).toContain(`<meta name="${BUNDLE_META.MODERN_ENTRY}" content="/assets/${SCRIPT_B}"`);
  expect(existsSync(join(SINGLE_FILE_DIR, SINGLE_FILE_NAME))).toBe(true);
});
