import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import legacy from "@vitejs/plugin-legacy";
import react from "@vitejs/plugin-react";
import type { BuildEnvironmentOptions, Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";
import {
  BUNDLE_TARGETS,
  isCompatBundleFile,
  pageWithBundleChoice,
  withoutLegacyGuard,
} from "./scripts/lib/bundle-choice.mjs";
import { errorReportsTag } from "./scripts/lib/error-reports.mjs";

/** The version of the game has one source, package.json; the build writes it into the game (src/game/version.ts). */
function packageVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8"));
  if (typeof pkg === "object" && pkg !== null && "version" in pkg && typeof pkg.version === "string") {
    return pkg.version;
  }
  throw new Error("package.json names no version");
}

/**
 * The page, not @vitejs/plugin-legacy, chooses the bundle (scripts/lib/bundle-choice.mjs); this runs after the
 * plugin and takes its choice out of the built page and the modern entry.
 */
function bundleChoice(): Plugin {
  return {
    name: "telemark:bundle-choice",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      // The page is written once for each output; the plugin drops the one of the compatibility output.
      handler: (html, { chunk }) =>
        chunk !== undefined && isCompatBundleFile(chunk.fileName) ? html : pageWithBundleChoice(html),
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === "chunk" && output.isEntry && !isCompatBundleFile(output.fileName)) {
          output.code = withoutLegacyGuard(output.code);
        }
      }
    },
  };
}

/**
 * The single-file page fetches nothing, so it has no room or turns stylesheet of its own. The served page keeps
 * those stylesheets as files of their own, fetched when their screens open.
 */
function singleFileRoomCss(): Plugin {
  const EMPTY = "\0telemark-rooms-css";
  return {
    name: "telemark:single-file-rooms-css",
    enforce: "pre",
    resolveId(source) {
      return source.endsWith("styles/rooms.css?url") || source.endsWith("styles/turns.css?url") ? EMPTY : null;
    },
    load(id) {
      return id === EMPTY ? "export default '';" : null;
    },
  };
}

/** The address of the error reports, from the environment, into the page; the build fails on a wrong one. */
function errorReports(dsn: string): Plugin[] {
  if (dsn === "") return [];
  const tags = () => [errorReportsTag(dsn, readFileSync(new URL("public/_headers", import.meta.url), "utf8"))];
  return [{ name: "telemark:error-reports", apply: "build", transformIndexHtml: tags }];
}

/**
 * Where coverage is measured: where a wrong value does not crash anything but silently gives wrong results. The
 * simulation, the save with records and replays, the hill format with its checks, the reading of the player's files
 * of the original game, the game logic around the jump, the daily challenge with its server, and multiplayer rooms.
 */
const MEASURED_DIRS = [
  "src/sim",
  "src/storage",
  "src/hills",
  "src/original",
  "src/game",
  "src/challenge",
  "src/multiplayer",
  "src/server",
];

/**
 * `pnpm test:coverage` runs the tests in two parts, as measuring slows every test down, those of the pictures three
 * to five times, also where nothing is measured: the tests of the measured directories with coverage, then the rest
 * without it. Unset, all tests run.
 */
const TEST_PART = process.env["TEST_PART"] ?? "all";
if (!["all", "measured", "rest"].includes(TEST_PART)) throw new Error(`TEST_PART is "${TEST_PART}"`);

/** The mode of the build behind the single-file page (scripts/build-single-file.mjs). */
const SINGLE_FILE_MODE = "single-file";

/** Browserslist queries ("chrome >= 109") in the form build.target and build.cssTarget take ("chrome109"). */
const buildTargets = (queries: readonly string[]): string[] =>
  queries.map((query) => query.replace(" >= ", "").replace("ios_saf", "ios"));

/**
 * What differs for the single-file page, which has nothing else to fetch: one module with every language in it,
 * and every asset inside. Only the modern bundle, as the page has no room for two.
 */
const SINGLE_FILE_BUILD: BuildEnvironmentOptions = {
  target: buildTargets(BUNDLE_TARGETS.MODERN),
  assetsInlineLimit: () => true,
  modulePreload: false,
  rolldownOptions: { output: { codeSplitting: false } },
};

/** A room catalog is a chunk of its own, named so that it is told apart from the main catalog of its language. */
function roomCatalogChunk(id: string | null): string | null {
  const match = id === null ? null : /\/src\/text\/rooms\/([a-z]{2})\.ts$/u.exec(id);
  return match === null ? null : `assets/rooms-${match[1] ?? ""}-[hash].js`;
}

/** The game as it is served: two bundles for the page to choose from. */
const SERVED_BUILD: BuildEnvironmentOptions = {
  // The fonts go into the stylesheet instead of separate files: a font fetched on its own arrives after the
  // first screen has been laid out in the fallback font, and moves that screen when it replaces it. The Japanese
  // font stays a file: inlined, every player would download it with the stylesheet.
  assetsInlineLimit: (filePath) =>
    filePath.endsWith(".woff2") ? !filePath.endsWith("/telemark-japanese.woff2") : undefined,
  rolldownOptions: {
    output: {
      chunkFileNames: (chunk) => roomCatalogChunk(chunk.facadeModuleId) ?? "assets/[name]-[hash].js",
    },
  },
};

export default defineConfig(({ mode }) => ({
  // The plugin's warning that modernTargets leaves browsers between its own threshold and these targets
  // without a working bundle does not apply: the page chooses by the targets' built-ins instead.
  plugins:
    mode === SINGLE_FILE_MODE
      ? [react(), singleFileRoomCss()]
      : [
          react(),
          legacy({ targets: BUNDLE_TARGETS.COMPAT, modernTargets: BUNDLE_TARGETS.MODERN }),
          bundleChoice(),
          errorReports(process.env["SENTRY_DSN"] ?? ""),
        ],
  define: { "import.meta.env.GAME_VERSION": JSON.stringify(packageVersion()) },
  build: {
    // One stylesheet for both bundles. Split per chunk, the compatibility bundle would carry the CSS again and add
    // it as a <style> element, which the page's policy refuses; all the styles are the game's, which is one chunk
    // (the others are the language files, with no styles), so the split gains nothing.
    cssCodeSplit: false,
    // The stylesheet is written for the oldest browsers of the compatibility bundle; the plugin would set
    // Chrome 61, and the CSS would carry rewrites that no supported browser needs.
    cssTarget: buildTargets(BUNDLE_TARGETS.COMPAT),
    ...(mode === SINGLE_FILE_MODE ? SINGLE_FILE_BUILD : SERVED_BUILD),
  },
  test: {
    // Tests run the server's Durable Object classes in Node, where the host's module is replaced by a stand-in.
    alias: {
      "cloudflare:workers": fileURLToPath(new URL("./src/server/test-support/cloudflare-workers.ts", import.meta.url)),
    },
    include: TEST_PART === "measured" ? MEASURED_DIRS.map((dir) => `${dir}/**/*.test.ts`) : ["src/**/*.test.ts"],
    // The slow tier of the hill checks (the same verdict on three disjoint seed sets) runs only through
    // `pnpm test:hills-stability`, which sets this variable; every other run leaves it out.
    exclude: [
      ...configDefaults.exclude,
      ...(TEST_PART === "rest" ? MEASURED_DIRS.map((dir) => `${dir}/**`) : []),
      ...(process.env["HILL_STABILITY"] === "1" ? [] : ["src/hills/hill-play.stability-*.test.ts"]),
    ],
    globals: false,
    setupFiles: ["src/test-support/console-guard.ts", "src/test-support/polish-texts.ts"],
    // Tests that simulate whole jumps take 1 to 3 s alone; on a laptop shared with other work they passed 5 s and
    // failed at random (2026-10-21: six different tests, each passing alone), while a quiet run never comes close.
    // Three times the default keeps a hung test caught. Time budgets are checked by their own tests, not by this.
    testTimeout: 15_000,
    // Each directory keeps its own thresholds; tests and test helpers are not counted.
    coverage: {
      provider: "v8",
      include: MEASURED_DIRS.map((dir) => `${dir}/**`),
      exclude: ["src/**/*.test.ts", "src/**/test-support/**", "src/sim/data/**"],
      reporter: ["text-summary", "html"],
      // Two points under the values measured on 2026-10-16 without files of the original game, as in CI, where
      // the golden tests are skipped, rounded down: sim statements 96.41, branches 82.28, functions 98.75, lines
      // 97.19; storage statements 91.14, branches 89.28, functions 88.44, lines 93.18; hills statements 99.03,
      // branches 93.45, functions 100, lines 99.44.
      // The player's game files and the game logic since 2026-11-02, measured the same way before the test of the
      // MZ reader was added: original statements 88.26, branches 75, functions 89.65, lines 88.71; game statements
      // 96.73, branches 91.23, functions 97, lines 98.28.
      // The daily challenge and its server since 2026-12-25: challenge statements 98.08, branches 97.37, functions
      // 100, lines 100; server statements 84.33, branches 84.35, functions 69.57, lines 85.96, as its entry runs only
      // in the host's runtime (scripts/check-challenge-server.mjs).
      // Raise them when coverage improves; never lower them to make a run pass.
      thresholds: {
        "src/sim/**": { statements: 94, branches: 80, functions: 96, lines: 95 },
        "src/storage/**": { statements: 89, branches: 87, functions: 86, lines: 91 },
        "src/hills/**": { statements: 97, branches: 91, functions: 98, lines: 97 },
        "src/original/**": { statements: 86, branches: 73, functions: 87, lines: 86 },
        "src/game/**": { statements: 94, branches: 89, functions: 95, lines: 96 },
        "src/challenge/**": { statements: 96, branches: 95, functions: 98, lines: 98 },
        "src/multiplayer/**": { statements: 96, branches: 95, functions: 98, lines: 98 },
        "src/server/**": { statements: 82, branches: 82, functions: 67, lines: 83 },
      },
    },
  },
}));
