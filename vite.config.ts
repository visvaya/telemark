import { readFileSync } from "node:fs";
import legacy from "@vitejs/plugin-legacy";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { configDefaults, defineConfig } from "vitest/config";
import { isCompatBundleFile, pageWithBundleChoice, withoutLegacyGuard } from "./scripts/lib/bundle-choice.mjs";

/** The version of the game has one source, package.json; the build writes it into the game (src/game/version.ts). */
function packageVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8"));
  if (typeof pkg === "object" && pkg !== null && "version" in pkg && typeof pkg.version === "string") {
    return pkg.version;
  }
  throw new Error("package.json names no version");
}

/**
 * Browsers of the two bundles. The modern one is for browsers with every built-in of ECMAScript 2025 (the check
 * in index.html); the compatibility one for older browsers down to those the note in index.html names.
 */
const BUNDLE_TARGETS = {
  MODERN: ["chrome >= 136", "edge >= 136", "firefox >= 134", "safari >= 18.4", "ios_saf >= 18.4"],
  COMPAT: ["chrome >= 111", "edge >= 111", "firefox >= 115", "safari >= 16.4", "ios_saf >= 16.4"],
};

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

export default defineConfig({
  // The plugin's warning that modernTargets leaves browsers between its own threshold and these targets
  // without a working bundle does not apply: the page chooses by the targets' built-ins instead.
  plugins: [react(), legacy({ targets: BUNDLE_TARGETS.COMPAT, modernTargets: BUNDLE_TARGETS.MODERN }), bundleChoice()],
  define: { "import.meta.env.GAME_VERSION": JSON.stringify(packageVersion()) },
  build: {
    // One stylesheet for both bundles. Split per chunk, the compatibility bundle would carry the CSS again and add
    // it as a <style> element, which the page's policy refuses; the game is one chunk, so the split gains nothing.
    cssCodeSplit: false,
    // The fonts go into the stylesheet instead of separate files: a font fetched on its own arrives after the
    // first screen has been laid out in the fallback font, and moves that screen when it replaces it.
    assetsInlineLimit: (filePath) => (filePath.endsWith(".woff2") ? true : undefined),
  },
  test: {
    include: ["src/**/*.test.ts"],
    // The slow tier of the hill checks (the same verdict on three disjoint seed sets) runs only through
    // `pnpm test:hills-stability`, which sets this variable; every other run leaves it out.
    exclude: [
      ...configDefaults.exclude,
      ...(process.env["HILL_STABILITY"] === "1" ? [] : ["src/hills/hill-play.stability-*.test.ts"]),
    ],
    globals: false,
    setupFiles: ["src/test-support/console-guard.ts"],
    // Tests that simulate whole jumps take 1 to 3 s alone; on a laptop shared with other work they passed 5 s and
    // failed at random (2026-10-21: six different tests, each passing alone), while a quiet run never comes close.
    // Three times the default keeps a hung test caught. Time budgets are checked by their own tests, not by this.
    testTimeout: 15_000,
    // Coverage is measured where a wrong value does not crash anything but silently gives wrong results: the
    // simulation, the save with records and replays, the hill format with its checks, the reading of the player's
    // files of the original game, and the game logic around the jump. Each directory keeps
    // its own thresholds; tests and test helpers are not counted.
    coverage: {
      provider: "v8",
      include: ["src/sim/**", "src/storage/**", "src/hills/**", "src/original/**", "src/game/**"],
      exclude: ["src/**/*.test.ts", "src/**/test-support/**", "src/sim/data/**"],
      reporter: ["text-summary", "html"],
      // Two points under the values measured on 2026-10-16 without files of the original game, as in CI, where
      // the golden tests are skipped, rounded down: sim statements 96.41, branches 82.28, functions 98.75, lines
      // 97.19; storage statements 91.14, branches 89.28, functions 88.44, lines 93.18; hills statements 99.03,
      // branches 93.45, functions 100, lines 99.44.
      // The player's game files and the game logic since 2026-11-02, measured the same way before the test of the
      // MZ reader was added: original statements 88.26, branches 75, functions 89.65, lines 88.71; game statements
      // 96.73, branches 91.23, functions 97, lines 98.28.
      // Raise them when coverage improves; never lower them to make a run pass.
      thresholds: {
        "src/sim/**": { statements: 94, branches: 80, functions: 96, lines: 95 },
        "src/storage/**": { statements: 89, branches: 87, functions: 86, lines: 91 },
        "src/hills/**": { statements: 97, branches: 91, functions: 98, lines: 97 },
        "src/original/**": { statements: 86, branches: 73, functions: 87, lines: 86 },
        "src/game/**": { statements: 94, branches: 89, functions: 95, lines: 96 },
      },
    },
  },
});
