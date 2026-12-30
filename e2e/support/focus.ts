import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";
import { SOFT_HYPHEN } from "./typeset-text";

interface FocusReport {
  /** Accessible text of the focused element, for the failure message. */
  name: string;
  /** The focus fell back to the page body (or left the document). */
  onBody: boolean;
  /** The middle of the element is inside the viewport. */
  inViewport: boolean;
  /** Nothing else lies on top of the middle of the element. */
  unobscured: boolean;
  /** The element looks different with the focus than without it. */
  indicator: boolean;
}

/**
 * Waits until the page and every box around the focused element stop scrolling. WebKit on Linux scrolls to a
 * newly focused element smoothly, so measured at once the element can still be on its way, under the edge of its
 * box or outside the screen.
 */
function scrollingStopped(page: Page): Promise<void> {
  return page.evaluate(async () => {
    const boxes: Element[] = [];
    for (let box = document.activeElement?.parentElement ?? null; box !== null; box = box.parentElement) {
      boxes.push(box);
    }
    const positions = (): string =>
      [scrollX, scrollY, ...boxes.flatMap((box) => [box.scrollLeft, box.scrollTop])].join();
    const frame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve));
    // Two frames in a row at the same place: a smooth scroll moves on every frame while it runs.
    let last = "";
    let now = positions();
    while (now !== last) {
      last = now;
      await frame();
      await frame();
      now = positions();
    }
  });
}

/**
 * Describes the element that has the keyboard focus, once scrolling to it has stopped. A file input and the radio
 * buttons of the outfit screen are visually hidden inside their label, which carries the focus ring, so for them
 * the label is measured.
 */
export async function focusReport(page: Page): Promise<FocusReport> {
  await scrollingStopped(page);
  const report = await page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === document.body) {
      return { name: "", onBody: true, inViewport: false, unobscured: false, indicator: false };
    }
    const shown = active.closest("label") ?? active;
    const look = (): string => {
      const style = getComputedStyle(shown);
      return [
        style.outlineStyle,
        style.outlineWidth,
        style.outlineColor,
        style.borderTopColor,
        style.borderTopWidth,
        style.boxShadow,
      ].join(" ");
    };
    const rect = shown.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    const focused = look();
    active.blur();
    const blurred = look();
    active.focus();
    return {
      // A list's own text is its options; it is named by its label.
      name: (
        active.getAttribute("aria-label") ??
        (active instanceof HTMLSelectElement ? active.labels[0]?.textContent : null) ??
        shown.textContent
      ).trim(),
      onBody: false,
      inViewport: rect.width > 0 && rect.height > 0 && x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight,
      unobscured: hit !== null && shown.contains(hit),
      indicator: focused !== blurred,
    };
  });
  return { ...report, name: report.name.replaceAll(SOFT_HYPHEN, "") };
}

/** The focus is on a visible, unobscured element with a visible focus indicator; returns that element's name. */
export async function expectVisibleFocus(page: Page): Promise<string> {
  const report = await focusReport(page);
  expect(report, `focus on "${report.name}"`).toMatchObject({
    onBody: false,
    inViewport: true,
    unobscured: true,
    indicator: true,
  });
  return report.name;
}

/** Presses Tab `count` times and returns the names of the elements the focus visited, each checked on the way. */
/**
 * Presses Tab (or Shift+Tab, backwards) until the target has the focus, at most 20 times. Safari by default leaves links out of the order
 * of Tab, and the WebKit builds differ in it, so a count of presses past a link would hold in one of them only.
 */
export async function tabTo(page: Page, target: Locator, key: "Tab" | "Shift+Tab" = "Tab"): Promise<void> {
  const limit = 20;
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press(key);
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab did not reach the target in ${limit} presses`);
}

export async function tabThrough(page: Page, count: number): Promise<string[]> {
  const visited: string[] = [];
  for (let i = 0; i < count; i++) {
    await page.keyboard.press("Tab");
    visited.push(await expectVisibleFocus(page));
  }
  return visited;
}
