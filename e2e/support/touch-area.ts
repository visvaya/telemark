import type { Page } from "@playwright/test";
import { button, TEXT } from "./app";
import { expect } from "./fixtures";

export const ZONES = "Dotyk: dwa pola";
export const WHOLE_SCREEN = "Dotyk: cały ekran";

/** Switches a jump on the screen from the two touch areas to steering on the whole screen. */
export async function steerOnTheWholeScreen(page: Page): Promise<void> {
  await button(page, TEXT.pause).tap();
  await button(page, ZONES).tap();
  await expect(button(page, WHOLE_SCREEN)).toBeVisible();
  const resume = page.locator(".resume-button");
  await resume.tap();
  await expect(resume).toBeHidden();
}
