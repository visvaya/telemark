import { stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test } from "@playwright/test";
import legacy from "@vitejs/plugin-legacy";
import { build } from "vite";
import { BUNDLE_TARGETS } from "../scripts/lib/bundle-choice.mjs";
import {
  HARNESS_BUNDLE,
  HARNESS_COMPAT_OUT_DIR,
  HARNESS_COMPAT_PAGE,
  HARNESS_ENTRY,
  HARNESS_FILE,
  HARNESS_OUT_DIR,
} from "./sim-harness/paths";

// The simulation is bundled with the project's own Vite, with the defaults of a production build, into one
// script that every engine then runs. The bundle goes to an ignored directory and never into dist/.
test("bundle the simulation harness", async () => {
  await build({
    configFile: false,
    logLevel: "warn",
    build: {
      outDir: HARNESS_OUT_DIR,
      emptyOutDir: true,
      lib: { entry: HARNESS_ENTRY, formats: ["iife"], name: "simHarness", fileName: () => HARNESS_FILE },
    },
  });
  expect((await stat(HARNESS_BUNDLE)).size).toBeGreaterThan(0);
});

// Older browsers play the simulation after Babel and the core-js polyfills of the compatibility build; this is
// the same plugin with the same targets, building only that bundle.
test("bundle the simulation harness as the compatibility build", async () => {
  await build({
    configFile: false,
    logLevel: "warn",
    root: dirname(HARNESS_COMPAT_PAGE),
    plugins: [legacy({ targets: BUNDLE_TARGETS.COMPAT, renderModernChunks: false })],
    build: { outDir: HARNESS_COMPAT_OUT_DIR, emptyOutDir: true },
  });
  expect((await stat(join(HARNESS_COMPAT_OUT_DIR, "index.html"))).size).toBeGreaterThan(0);
});
