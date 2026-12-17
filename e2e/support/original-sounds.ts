import type { Page } from "@playwright/test";
import { ORIGINAL_SOUND_ID } from "../../src/audio/original-sound";
import { resourceFile } from "../../src/original/test-support/resource-file";
import { expect } from "./fixtures";

/**
 * A Dsj.dat with a loud square tone for every sound of the original: louder than anything of the game's own set, so
 * the level tells which set plays. Each plays for over a second, long enough for the probe to hear it.
 */
function toneDat(): Buffer {
  const tone = (length: number) => Uint8Array.from({ length }, (_, i) => (Math.floor(i / 8) % 2 === 0 ? 32 : 224));
  const ids = Object.values(ORIGINAL_SOUND_ID);
  const entries = new Map(ids.map((id) => [id, tone(20_000)] as const));
  return Buffer.from(resourceFile(entries, ORIGINAL_SOUND_ID.lockedOption + 1));
}

/** Loads the Dsj.dat of tones from the main menu. */
export async function loadToneDat(page: Page): Promise<void> {
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "Dsj.dat", mimeType: "application/octet-stream", buffer: toneDat() });
  await expect(page.getByRole("status")).toHaveText(/^Wczytano Dsj.dat/);
}
