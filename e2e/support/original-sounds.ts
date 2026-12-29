import type { Page } from "@playwright/test";
import { ORIGINAL_SOUND_ID } from "../../src/audio/original-sound";
import { resourceFile } from "../../src/original/test-support/resource-file";
import { TEXT } from "./app";
import { expect } from "./fixtures";

/**
 * A Dsj.dat with a loud square tone for every sound of the original: louder than anything of the game's own set, so
 * the level tells which set plays. Each plays for over a second, long enough for the probe to hear it. The two menu
 * sounds are quieter, each at a level of its own (the original's full volume makes them 2.5 times louder).
 */
const MENU_SWING: ReadonlyMap<number, number> = new Map([
  [ORIGINAL_SOUND_ID.menuSelect, 19],
  [ORIGINAL_SOUND_ID.menuHover, 7],
]);
/** Between the levels of the menu sounds at full volume: 47 and 17 of 128. */
export const MENU_CLICK_LEVEL = 0.25;
/** Under the level of the hover sound. */
export const MENU_HOVER_LEVEL = 0.08;

function toneDat(): Buffer {
  const tone = (swing: number) =>
    Uint8Array.from({ length: 20_000 }, (_, i) => 128 + (Math.floor(i / 8) % 2 === 0 ? -swing : swing));
  const ids = Object.values(ORIGINAL_SOUND_ID);
  const entries = new Map(ids.map((id) => [id, tone(MENU_SWING.get(id) ?? 96)] as const));
  return Buffer.from(resourceFile(entries, ORIGINAL_SOUND_ID.lockedOption + 1));
}

/** Above this level the original's tones play: the own set never comes near it. */
export const ORIGINAL_LEVEL = 0.5;

/** Loads the Dsj.dat of tones from "More", and goes back to the main menu. */
export async function loadToneDat(page: Page): Promise<void> {
  await page.getByRole("button", { name: TEXT.more, exact: true }).click();
  await expect(page.getByRole("heading", { name: TEXT.more, exact: true })).toBeVisible();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "Dsj.dat", mimeType: "application/octet-stream", buffer: toneDat() });
  await expect(page.getByRole("status")).toHaveText(/^Wczytano Dsj.dat/);
  await page.getByRole("button", { name: TEXT.back, exact: true }).click();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
}
