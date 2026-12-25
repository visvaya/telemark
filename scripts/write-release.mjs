// Finishes the production build in dist/: adds the font licences, release.json (with the version from
// package.json) and the service worker, and writes the checksums of the whole package next to it. The rules
// live in scripts/lib/release-rules.mjs.
//
// Usage: node scripts/write-release.mjs [--dist <dir>] [--source-sha <commit>] [--checksums <file>]
//   (run after `vite build`; `pnpm build` does both)
//
// The commit comes from --source-sha, else from GITHUB_SHA, else from the checked-out HEAD. Nothing here
// depends on the time of the run: the same source gives the same files.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  RELEASE_FILES,
  checksumText,
  contentIdOf,
  compatOf,
  precacheOf,
  releaseJsonText,
  renderServiceWorker,
  sha256Hex,
} from "./lib/release-rules.mjs";

const PROJECT_ROOT = resolve(import.meta.dirname, "..");
const WORKER_TEMPLATE_FILE = join(PROJECT_ROOT, "scripts", "lib", "service-worker-template.js");
// The fonts are distributed with the game, so their licences go out with them: file of src/ui/fonts, file of dist.
const FONT_LICENCES = [
  ["OFL.txt", "licenses/silkscreen-ofl.txt"],
  ["fusion-pixel-OFL.txt", "licenses/fusion-pixel-ofl.txt"],
];
// How the host answers for the files: a change here is a change of the deployed game, with the same files.
const HOST_CONFIGURATION_FILE = join(PROJECT_ROOT, "deploy", "wrangler.jsonc");
// The server of the daily challenge, published with the files but served to nobody.
const SERVER_DIR = join(PROJECT_ROOT, "dist-server");

function listFiles(dir, prefix = "") {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() === true ? listFiles(join(dir, entry.name), relative) : [relative];
  });
}

function describeFiles(distDir) {
  return listFiles(distDir).map((path) => ({ path, sha256: sha256Hex(readFileSync(join(distDir, path))) }));
}

function sourceShaFrom(option) {
  if (option !== undefined) return option;
  const fromCi = process.env["GITHUB_SHA"];
  if (fromCi !== undefined && fromCi !== "") return fromCi;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: PROJECT_ROOT, encoding: "utf8" }).trim();
  } catch {
    throw new Error("cannot tell which commit is being built: pass --source-sha <commit>");
  }
}

function main() {
  const { values } = parseArgs({
    options: {
      dist: { type: "string", default: "dist" },
      "source-sha": { type: "string" },
      checksums: { type: "string" },
    },
  });
  const distDir = resolve(values.dist);
  if (existsSync(join(distDir, RELEASE_FILES.START_PAGE)) !== true) {
    console.error(
      `write-release: ${values.dist}/${RELEASE_FILES.START_PAGE} does not exist; run \`vite build\` first.`,
    );
    return 1;
  }
  const sourceSha = sourceShaFrom(values["source-sha"]);
  const checksumsFile = resolve(values.checksums ?? join(dirname(distDir), `${basename(distDir)}.sha256`));

  // Left over from an earlier run on the same directory; the bundler's own output is the only input.
  for (const generated of [RELEASE_FILES.RELEASE_JSON, RELEASE_FILES.SERVICE_WORKER]) {
    rmSync(join(distDir, generated), { force: true });
  }
  for (const [source, path] of FONT_LICENCES) {
    mkdirSync(dirname(join(distDir, path)), { recursive: true });
    copyFileSync(join(PROJECT_ROOT, "src", "ui", "fonts", source), join(distDir, path));
  }

  const template = readFileSync(WORKER_TEMPLATE_FILE, "utf8");
  const contentId = contentIdOf(
    describeFiles(distDir),
    template,
    readFileSync(HOST_CONFIGURATION_FILE, "utf8"),
    readFileSync(join(SERVER_DIR, "worker.js")),
  );
  const { version } = JSON.parse(readFileSync(join(PROJECT_ROOT, "package.json"), "utf8"));
  writeFileSync(join(distDir, RELEASE_FILES.RELEASE_JSON), releaseJsonText({ version, sourceSha, contentId }));

  const built = describeFiles(distDir);
  const precache = precacheOf(built);
  writeFileSync(
    join(distDir, RELEASE_FILES.SERVICE_WORKER),
    renderServiceWorker(template, { version, sourceSha, contentId, precache, compat: compatOf(built) }),
  );

  const files = describeFiles(distDir);
  writeFileSync(
    checksumsFile,
    checksumText(files, basename(distDir)) + checksumText(describeFiles(SERVER_DIR), basename(SERVER_DIR)),
  );
  console.log(
    `write-release: ${files.length} files, ${precache.length} kept offline; version ${version}; commit ${sourceSha}; content ${contentId}`,
  );
  return 0;
}

process.exitCode = main();
