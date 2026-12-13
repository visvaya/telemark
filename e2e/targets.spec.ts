import type { Page } from "@playwright/test";
import { button, onEveryScreen, openJumpControls, openJumpFromStart, TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";
import { focusReport } from "./support/focus";
import { targetProblems } from "./support/layout-audit";

test("every control is a large enough target and nothing covers it", async ({ page, traits }) => {
  const checked: string[] = [];
  await onEveryScreen(page, traits, async (screen) => {
    expect(await targetProblems(page), `targets on "${screen}"`).toEqual([]);
    checked.push(screen);
  });
  expect(checked.length).toBe(12);
});

/**
 * Waits until the open menu stops scrolling. WebKit on Linux scrolls to the focused button smoothly, so measured
 * at once the button can still be on its way, under the edge of the menu or outside the screen.
 */
async function scrollingStopped(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const menu = document.querySelector(".game-toolbar");
    if (menu === null) return;
    const frame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));
    let last = Number.NaN;
    // Two frames in a row at the same place: a smooth scroll moves on every frame while it runs.
    while (menu.scrollTop !== last) {
      last = menu.scrollTop;
      await frame();
      await frame();
    }
  });
}

/** Presses Tab through the open controls `presses` times; which buttons took the focus and which were covered. */
async function tabAround(page: Page, presses: number): Promise<{ visited: Set<string>; hiddenBehind: string[] }> {
  const visited = new Set<string>();
  const hiddenBehind: string[] = [];
  for (let i = 0; i < presses; i++) {
    // The first button has the focus as the controls open; it counts without waiting for the focus to come
    // round again, which takes a browser with a window of its own more presses than there are to spare.
    if (i > 0) await page.keyboard.press("Tab");
    // The open menu scrolls when it does not fit, and Firefox (with Playwright 1.65) gives a scrolling box a stop
    // of its own after its last button. The box is the menu itself, on top of everything, so it is not a control
    // underneath and not one of the buttons counted here.
    if (await page.evaluate(() => document.activeElement?.matches(".game-toolbar") === true)) continue;
    await scrollingStopped(page);
    const focus = await focusReport(page);
    if (focus.onBody) continue;
    visited.add(focus.name);
    if (!focus.unobscured) hiddenBehind.push(focus.name);
  }
  return { visited, hiddenBehind };
}

test.describe("the controls behind the pause button", () => {
  // A keyboard on any device: the open controls cover the picture, the zones and the pause button, so the
  // focus must stay on the controls and never go to an element underneath them.
  test("keep the keyboard focus on top while they are open", async ({ page, traits }) => {
    await openJumpFromStart(page, traits);
    await openJumpControls(page, traits);
    const controls = await page.locator(".game-toolbar button").count();
    expect(controls).toBeGreaterThanOrEqual(4);

    const { visited, hiddenBehind } = await tabAround(page, controls + 4);
    expect(hiddenBehind, "focused while covered by the controls").toEqual([]);
    expect(visited.size).toBe(controls);

    // Closing with the keyboard returns the focus to the pause button.
    await button(page, TEXT.resume).focus();
    await page.keyboard.press("Enter");
    await expect(button(page, TEXT.resume)).toBeHidden();
    await expect(button(page, TEXT.pause)).toBeFocused();
  });
});
