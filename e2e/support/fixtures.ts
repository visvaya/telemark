import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { silenceOutput } from "./audio-probe";

/** What a test needs to know about the device profile it runs on. */
export interface DeviceTraits {
  /** Name of the Playwright project, for the tests that run on named projects only. */
  project: string;
  /** Mouse and keyboard, no touch zones. */
  desktop: boolean;
  /** A coarse pointer: the game shows its touch zones and the pause button. */
  touch: boolean;
  landscape: boolean;
}

interface Fixtures {
  traits: DeviceTraits;
  /** Uncaught page errors and console errors seen so far; any unexpected one fails the test when it ends. */
  pageProblems: string[];
}

/**
 * The motion sensor a test's browser has: none (the default, so a touch screen leans with the finger as most
 * tests expect), one that reads steadily, one that gives no readings, or one that asks the player first and
 * then gives it or refuses it (as on an iPhone; the first request, made without a tap, is always refused).
 */
type MotionSensor = "none" | "steady" | "silent" | "asks-grant" | "asks-deny";

interface Options {
  motionSensor: MotionSensor;
  /**
   * The problems a test causes on purpose, as one pattern of their messages: the error the browser logs for a
   * script that is not there, for example. Set with `test.use` on the tests that break something, never wider.
   */
  expectedProblems: RegExp | null;
}

/**
 * Firefox's message for a request the page gave up while the service worker answered it: a reload stops the icons
 * still loading, and the request no longer has an address. Not a defect of the game, which never sees it; a request
 * the worker failed on its own names its address.
 */
const CANCELED_BY_THE_PAGE =
  /^console error: \[JavaScript Error: "Failed to load \u2018\u2019\. A ServiceWorker intercepted the request and encountered an unexpected error\."/;

/**
 * The local mode runs a real browser without a window, and such a browser can still take the mouse of the
 * machine when the game captures it for a jump: the cursor of whoever is working there freezes. In that mode the
 * capture is refused in the page, which the game allows for (it plays without it). Nobody works at a runner, so
 * the capture is left alone there, in Edge too.
 */
const REFUSE_MOUSE_CAPTURE = Boolean(process.env["BROWSER_TESTS_EDGE"]) && (process.env["CI"] ?? "") === "";

/** Runs in the page before its scripts: replaces the browser's motion sensor with the one the test asks for. */
function fakeMotionSensor(kind: MotionSensor): void {
  if (kind === "none") {
    Reflect.deleteProperty(globalThis, "DeviceOrientationEvent");
    Object.defineProperty(globalThis, "DeviceOrientationEvent", { value: undefined, configurable: true });
    return;
  }
  const sensor = function DeviceOrientationEvent() {};
  if (kind === "asks-grant" || kind === "asks-deny") {
    let asked = 0;
    Object.defineProperty(sensor, "requestPermission", {
      value: () => {
        asked++;
        if (asked === 1) return Promise.reject(new DOMException("Needs a tap", "NotAllowedError"));
        return Promise.resolve(kind === "asks-grant" ? "granted" : "denied");
      },
    });
  }
  Object.defineProperty(globalThis, "DeviceOrientationEvent", { value: sensor, configurable: true });
  if (kind === "silent") return;
  setInterval(() => {
    globalThis.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 0, beta: 30, gamma: 0 }));
  }, 50);
}

/** How long the page may take to move the focus on its own (a new screen focuses its target in an effect). */
const FOCUS_SETTLE_MS = 300;

/**
 * Runs in the page before its scripts: reports, as a console error the test then fails on, a focus lost to the
 * page's body, or left on an element that cannot hold it, because that element was removed, hidden or made inert (a
 * button replaced by a question, a panel closed) and nothing took the focus within `FOCUS_SETTLE_MS`. A click on the
 * background, which moves the focus to the body on purpose, leaves its element in place and is not reported.
 */
function watchFocusLoss(settleMs: number): void {
  let last: Element | null = null;
  let pending = false;
  let settled: Promise<void> = Promise.resolve();
  const gone = (el: Element) => !el.isConnected || el.getClientRects().length === 0 || el.closest("[inert]") !== null;
  const describe = (el: Element) =>
    `<${el.tagName.toLowerCase()}> "${(el.getAttribute("aria-label") ?? el.textContent).trim().slice(0, 40)}"`;
  const check = () => {
    const lost = last;
    if (pending || lost === null || !gone(lost)) return;
    pending = true;
    settled = new Promise((done) => {
      setTimeout(() => {
        pending = false;
        // The browser moves the focus off a hidden or inert element only with the next frame, which may come late.
        const active = document.activeElement;
        if (last === lost && (active === null || active === document.body || (active === lost && gone(lost)))) {
          // oxlint-disable-next-line no-console -- the test's watch on console errors turns this into a failure
          console.error(`focus lost: ${describe(lost)} was removed, hidden or made inert while it had the focus`);
          last = null;
        }
        done();
      }, settleMs);
    });
  };
  // The end of a test waits for the verdict of a loss in its last moments (`focusVerdict`).
  Object.defineProperty(globalThis, "focusWatchSettled", { value: () => settled, configurable: true });
  document.addEventListener("focusin", (e) => {
    last = e.target instanceof Element && e.target !== document.body ? e.target : null;
  });
  // Mouse presses on the background move the focus to the body on purpose: forget the element then.
  document.addEventListener("pointerdown", () => {
    if (last !== null && !gone(last)) setTimeout(() => (last = document.activeElement === document.body ? null : last));
  });
  new MutationObserver(check).observe(document, { childList: true, subtree: true, attributes: true });
}

/** Waits until the watch of a page has judged a focus lost just now; a page that is gone or has no watch is skipped. */
async function focusVerdict(page: Page): Promise<void> {
  if (page.isClosed()) return;
  await page
    .evaluate(async () => {
      const settled: unknown = Reflect.get(globalThis, "focusWatchSettled");
      if (typeof settled === "function") await Reflect.apply(settled, undefined, []);
    })
    .catch(() => undefined);
}

/** Runs in every page of a context before its scripts: what a test's browser has, and the watch on the focus. */
export async function prepareContext(context: BrowserContext, motionSensor: MotionSensor): Promise<void> {
  await context.addInitScript(fakeMotionSensor, motionSensor);
  await context.addInitScript(watchFocusLoss, FOCUS_SETTLE_MS);
  await context.addInitScript(silenceOutput);
  if (REFUSE_MOUSE_CAPTURE) {
    await context.addInitScript(() => {
      Element.prototype.requestPointerLock = () =>
        Promise.reject(new DOMException("The mouse is not captured in local tests", "NotSupportedError"));
    });
  }
}

/**
 * Adds the uncaught page errors and console errors of a context's pages to `problems`. Returns the wait for the
 * verdicts of a focus lost just before the end, which are console errors too.
 */
export function collectProblems(context: BrowserContext, problems: string[]): () => Promise<void> {
  context.on("weberror", (webError) => problems.push(`page error: ${webError.error().message}`));
  context.on("console", (message) => {
    if (message.type() === "error") problems.push(`console error: ${message.text()}`);
  });
  return async () => {
    for (const page of context.pages()) await focusVerdict(page);
  };
}

export const test = base.extend<Fixtures & Options>({
  expectedProblems: [null, { option: true }],
  motionSensor: ["none", { option: true }],
  context: async ({ context, motionSensor }, provide) => {
    await prepareContext(context, motionSensor);
    await provide(context);
  },
  traits: async ({ hasTouch, viewport }, provide, testInfo) => {
    await provide({
      project: testInfo.project.name,
      desktop: !hasTouch,
      touch: hasTouch,
      landscape: viewport !== null && viewport.width > viewport.height,
    });
  },
  // Every page of the test's browser context is watched, so a test that opens a second window is covered too.
  // Nothing is allowed by default but a request the page itself gave up (CANCELED_BY_THE_PAGE): the game logs no
  // errors of its own, and an error on any screen is a defect.
  pageProblems: [
    async ({ context, expectedProblems, javaScriptEnabled }, provide) => {
      const problems: string[] = [];
      const focusVerdicts = collectProblems(context, problems);
      await provide(problems);
      // A focus lost in the last moments of the test is judged by the watch after its settle time: wait for that.
      // Where scripts are off there is no watch, and Firefox never answers an evaluation in such a page.
      if (javaScriptEnabled) await focusVerdicts();
      const unexpected = problems.filter(
        (problem) => !CANCELED_BY_THE_PAGE.test(problem) && expectedProblems?.test(problem) !== true,
      );
      expect(unexpected, "page errors and console errors during the test").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect } from "@playwright/test";
