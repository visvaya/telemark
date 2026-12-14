import type { Page } from "@playwright/test";
import { COMPAT_FLOOR_BUILT_INS } from "../../scripts/lib/bundle-choice.mjs";

/**
 * Plays a browser older than the oldest one the game supports: the built-ins the page's script requires
 * (COMPAT_FLOOR_BUILT_INS) are taken away before any script of the page runs, so a change of the floor changes
 * this simulation as well.
 */
export async function asBrowserBelowTheFloor(page: Page): Promise<void> {
  await page.addInitScript(
    (names) => {
      for (const name of names) Reflect.deleteProperty(globalThis, name);
    },
    [...COMPAT_FLOOR_BUILT_INS],
  );
}
