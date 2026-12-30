import type { Locator, Page } from "@playwright/test";
import {
  TEXT,
  backToMenu,
  button,
  onEachMenuScreen,
  openCompetitionSetup,
  openPastChallengeDay,
  press,
  replayRows,
  settingSwitch,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { focusReport } from "./support/focus";
import { layoutProblems } from "./support/layout-audit";
import { foldAllGroups, openSeededReplays } from "./support/replays";

/** The three desktop engines and one phone. */
const PROJECTS = ["desktop-chromium", "desktop-firefox", "desktop-webkit", "android-portrait"];
/** WCAG 1.4.10: content reflows at a width of 320 CSS pixels. */
const NARROW_VIEWPORT = { width: 320, height: 640 };
/** A 1280 by 720 window zoomed to 200% lays the page out in half as many CSS pixels each way. */
const ZOOMED_VIEWPORT = { width: 640, height: 360 };
/** WCAG 1.4.12: the spacing a reader may set without losing content. */
const TEXT_SPACING_CSS = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }
`;
const SCREEN_COUNT = 13;

test.skip(({ traits }) => !PROJECTS.includes(traits.project), `reflow is checked on ${PROJECTS.join(", ")}`);

/** Walks the menu, the outfit screen and the hill list and expects a sound layout on each. */
async function expectSoundLayouts(page: Page, traits: DeviceTraits, prepare?: () => Promise<void>): Promise<void> {
  const checked: string[] = [];
  await onEachMenuScreen(page, traits, async (screen) => {
    await prepare?.();
    expect(await layoutProblems(page), `layout of "${screen}"`).toEqual([]);
    checked.push(screen);
  });
  expect(checked.length).toBe(SCREEN_COUNT);
}

test("at a width of 320 CSS pixels nothing scrolls sideways, is cut off or overlaps", async ({ page, traits }) => {
  await page.setViewportSize(NARROW_VIEWPORT);
  await expectSoundLayouts(page, traits);
});

test("at a width of 320 CSS pixels the replay groups, open and folded, do not scroll sideways or overlap", async ({
  page,
  traits,
}) => {
  await page.setViewportSize(NARROW_VIEWPORT);
  await openSeededReplays(page, traits);
  expect(await layoutProblems(page), "layout with the groups open").toEqual([]);
  await foldAllGroups(page, traits);
  expect(await layoutProblems(page), "layout with the groups folded").toEqual([]);
});

test("at a width of 320 CSS pixels a past day of the daily challenge does not scroll sideways or overlap", async ({
  page,
  traits,
}) => {
  await page.setViewportSize(NARROW_VIEWPORT);
  await openPastChallengeDay(page, traits);
  expect(await layoutProblems(page), "layout of a past day").toEqual([]);
});

test("at 200% zoom nothing scrolls sideways, is cut off or overlaps", async ({ page, traits }) => {
  test.skip(!traits.desktop, "browser zoom is a desktop setting");
  await page.setViewportSize(ZOOMED_VIEWPORT);
  await expectSoundLayouts(page, traits);
});

test("with the text spacing of WCAG 1.4.12 no text is cut off", async ({ page, traits }) => {
  await expectSoundLayouts(page, traits, async () => {
    // A style sheet made through the style object model, as a reader's own style sheet or an extension adds
    // one. The page's content security policy refuses a <style> element put into the document.
    await page.evaluate((css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    }, TEXT_SPACING_CSS);
  });
});

/**
 * What forced colours leave of the controls: for each one, whether its text or its border still stands out from
 * what is behind it; and the fill colours of the outfit swatches, which are the choice itself.
 */
function forcedColourReport(page: Page): Promise<{ invisible: string[]; swatchColours: string[] }> {
  return page.evaluate(() => {
    const backdrop = (element: Element): string => {
      for (let node: Element | null = element; node; node = node.parentElement) {
        const colour = getComputedStyle(node).backgroundColor;
        if (colour !== "rgba(0, 0, 0, 0)" && colour !== "transparent") return colour;
      }
      return "canvas";
    };
    const controls = Array.from(document.querySelectorAll("button, label")).filter((control) => {
      const rect = control.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1;
    });
    const invisible = controls
      .filter((control) => {
        const style = getComputedStyle(control);
        const behind = control.parentElement ? backdrop(control.parentElement) : "canvas";
        const hasText = control.textContent.trim() !== "" && control.querySelector(".sr-only") === null;
        const textShows = hasText && style.color !== backdrop(control);
        const borderShows = style.borderTopStyle !== "none" && style.borderTopColor !== behind;
        const fillShows = style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== behind;
        return !textShows && !borderShows && !fillShows;
      })
      .map((control) => (control.getAttribute("aria-label") ?? control.textContent).trim());
    const swatchColours = Array.from(document.querySelectorAll("fieldset:first-of-type .swatch")).map(
      (swatch) => getComputedStyle(swatch).backgroundColor,
    );
    return { invisible, swatchColours };
  });
}

/** Whether the focused element is drawn differently from the same element without the focus. */
async function focusChangesPixels(page: Page): Promise<boolean> {
  const clip = await page.evaluate(() => {
    const active = document.activeElement;
    // Some controls carry the focus frame on their row or label, which may stand around a hidden input.
    const shown = active?.closest(".row") ?? active?.closest("label") ?? active;
    const rect = shown?.getBoundingClientRect() ?? new DOMRect();
    const MARGIN_PX = 8;
    return {
      x: Math.max(0, rect.x - MARGIN_PX),
      y: Math.max(0, rect.y - MARGIN_PX),
      width: rect.width + 2 * MARGIN_PX,
      height: rect.height + 2 * MARGIN_PX,
    };
  });
  const focused = await page.screenshot({ clip });
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  const blurred = await page.screenshot({ clip });
  return !focused.equals(blurred);
}

/** Turns forced colours on and loads the game; the engines that cannot show them skip the test. */
async function openWithForcedColours(page: Page, browserName: string): Promise<void> {
  // WebKit has no forced colours of its own. The test runner imitates them there with a style element put into
  // the page, which the page's content security policy refuses, so nothing would be checked.
  test.skip(browserName === "webkit", "forced colours are imitated in WebKit by a style element the policy refuses");
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  const forced = await page.evaluate(() => matchMedia("(forced-colors: active)").matches);
  test.skip(!forced, "this engine does not emulate forced colours");
}

test("with forced colours every control is still visible", async ({ page, traits, browserName }) => {
  await openWithForcedColours(page, browserName);
  const checked: string[] = [];
  await onEachMenuScreen(page, traits, async (screen) => {
    const report = await forcedColourReport(page);
    expect(report.invisible, `controls lost in forced colours on "${screen}"`).toEqual([]);
    // The swatches are told apart by their colour alone, so every one keeps its own.
    expect(new Set(report.swatchColours).size, `distinct swatch colours on "${screen}"`).toBe(
      report.swatchColours.length,
    );
    checked.push(screen);
  });
  expect(checked.length).toBe(SCREEN_COUNT);
});

/** A check box's appearance and whether it is ticked. */
const boxState = (box: Locator) =>
  box.evaluate((element) => {
    if (!(element instanceof HTMLInputElement)) return null;
    return { appearance: getComputedStyle(element).appearance, checked: element.checked };
  });

test("with forced colours a chosen check box shows its mark in the replays and in the list of hills", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(!traits.desktop, "the check boxes are checked on a desktop");
  await openWithForcedColours(page, browserName);
  await openSeededReplays(page, traits);
  const replayBox = replayRows(page, "Zachowane").first().getByRole("checkbox");
  await replayBox.check();
  expect(await boxState(replayBox)).toEqual({ appearance: "auto", checked: true });
  await backToMenu(page, traits);
  await openCompetitionSetup(page, traits);
  const hillBox = page.locator(".contest-hill-group input[type='checkbox']").first();
  await hillBox.check();
  expect(await boxState(hillBox)).toEqual({ appearance: "auto", checked: true });
});

/** The controls of the screen that the keyboard can reach: shown, enabled and not behind a dialog. */
const FOCUSABLE =
  ".screen-frame :is(button, a[href], input:not([type='hidden']), select, textarea, summary, [tabindex])";

/** Marks the controls of the screen the keyboard can reach and gives their count. */
function markFocusableControls(page: Page): Promise<number> {
  return page.evaluate((selector) => {
    const controls: HTMLElement[] = [];
    for (const element of document.querySelectorAll(selector)) {
      if (!(element instanceof HTMLElement)) continue;
      if (element.tabIndex < 0 || element.closest("[inert]") !== null) continue;
      if (element instanceof HTMLButtonElement && element.disabled) continue;
      if (element.getClientRects().length === 0) continue;
      const style = getComputedStyle(element);
      if (style.visibility === "hidden" || style.display === "none") continue;
      controls.push(element);
    }
    for (const [index, control] of controls.entries()) control.dataset["focusOrder"] = String(index);
    return controls.length;
  }, FOCUSABLE);
}

/** Focuses the marked control at `index`, the way the keyboard would. */
async function focusControlAt(page: Page, index: number): Promise<boolean> {
  // A key first, so the browser treats the focus put on the control as the keyboard's.
  await page.keyboard.press("Tab");
  return page.evaluate((at) => {
    const control = document.querySelector(`[data-focus-order="${at}"]`);
    if (!(control instanceof HTMLElement)) return false;
    control.focus();
    return document.activeElement === control;
  }, index);
}

test("with forced colours the focus is still visible on every control of every menu screen", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(!traits.desktop, "the focus is moved with the keyboard, on a desktop");
  await openWithForcedColours(page, browserName);
  const checked: string[] = [];
  await onEachMenuScreen(page, traits, async (screen) => {
    const controls = await markFocusableControls(page);
    expect(controls, `controls on "${screen}"`).toBeGreaterThan(0);
    for (let index = 0; index < controls; index++) {
      expect(await focusControlAt(page, index), `control ${index} takes the focus on "${screen}"`).toBe(true);
      const focus = await focusReport(page);
      expect(focus.onBody, `a control keeps the focus on "${screen}"`).toBe(false);
      expect(await focusChangesPixels(page), `focus on "${focus.name}" is visible on "${screen}"`).toBe(true);
    }
    checked.push(screen);
  });
  expect(checked.length).toBe(SCREEN_COUNT);
});

test("with forced colours the focus shows on a checkbox and on a number field", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(!traits.desktop, "the focus is moved with the keyboard, on a desktop");
  await openWithForcedColours(page, browserName);
  await press(button(page, TEXT.settings), traits);
  const toggle = settingSwitch(page, "Podpowiedzi");
  // A key pressed first, so that the focus put on the box by the test is shown as the keyboard's.
  await page.keyboard.press("Tab");
  await toggle.focus();
  expect(await focusChangesPixels(page), "focus on the checkbox").toBe(true);
  // Switched on from the keyboard, the clean-up box enables the number field behind it.
  const rule = page.getByRole("switch", { name: "Usuwaj po", exact: true });
  await rule.focus();
  await page.keyboard.press("Space");
  const field = page.getByRole("spinbutton", { name: "Usuwaj po (dni)" });
  await field.focus();
  // Not by pixels: the caret of a focused field blinks, which alone makes two pictures differ.
  await expect(field).not.toHaveCSS("outline-style", "none");
});

test("with forced colours the focus shows around the language picker", async ({ page, traits, browserName }) => {
  test.skip(!traits.desktop, "the focus is moved with the keyboard, on a desktop");
  await openWithForcedColours(page, browserName);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  // The version comes first; the list of the language is unseen, so only the globe and code can show the focus.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("combobox", { name: "Język", exact: true })).toBeFocused();
  expect(await focusChangesPixels(page), "focus on the language picker").toBe(true);
});

test("with forced colours the screens use the plain font, not the colour font", async ({
  page,
  traits,
  browserName,
}) => {
  await openWithForcedColours(page, browserName);
  const checked: string[] = [];
  await onEachMenuScreen(page, traits, async (screen) => {
    const using = await page.evaluate(() =>
      Array.from(document.querySelectorAll("body *"))
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return (
            rect.width > 1 &&
            rect.height > 1 &&
            style.visibility !== "hidden" &&
            style.display !== "none" &&
            style.fontFamily.includes('"Telemark Screen"')
          );
        })
        .map((element) => `<${element.tagName.toLowerCase()}> "${element.textContent.trim().slice(0, 20)}"`),
    );
    expect(using, `colour font in forced colours on "${screen}"`).toEqual([]);
    checked.push(screen);
  });
  expect(checked.length).toBe(SCREEN_COUNT);
});
