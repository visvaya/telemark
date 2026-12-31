import type { BrowserContext, Page } from "@playwright/test";
import { BAR_HEIGHT_PX } from "../src/render/jump-view-hud";
import {
  BUILT_IN_HILL_ID,
  SAVE_KEY,
  announcement,
  button,
  fontsReady,
  jumpCanvas,
  openCompetitionSetup,
  openJumpControls,
  openJumpFromStart,
  openMenu,
  press,
  TEXT,
} from "./support/app";
import { CATALOGS, chooseLanguage } from "./support/catalogs";
import { setUp } from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { boxOf, bottomOf, LAYOUT_SLACK_PX, overlap, receivesPointer, rightOf } from "./support/geometry";
import {
  inFlight,
  handOf,
  nearTheEdge,
  playCleanJump,
  startWithMouse,
  startWithTouch,
  stopNearTheEdge,
  touchTakeoff,
  whenReached,
} from "./support/jump";
import { enlargeText, layoutProblems, jumpOverlayProblems } from "./support/layout-audit";
import { expectTouchZonesPlaced, MIN_TOUCH_TARGET_PX } from "./support/touch-zones";
import { steerOnTheWholeScreen } from "./support/touch-area";

const PHONE_SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
] as const;
const DESKTOP_SIZE = { width: 1280, height: 800 } as const;

test("the touch zones are large, clear of each other and placed for the orientation", async ({
  page,
  traits,
  viewport,
}) => {
  test.skip(!traits.touch, "the touch zones and the pause button exist only for coarse pointers");
  await openJumpFromStart(page, traits);
  await fontsReady(page);
  await expectTouchZonesPlaced(page, viewport ?? { width: 0, height: 0 });
});

async function pauseOpensAndCloses(page: Page, traits: DeviceTraits): Promise<void> {
  await openJumpFromStart(page, traits);
  const pause = button(page, TEXT.pause);
  await expect(pause).toBeVisible();
  await expect(pause).toBeInViewport({ ratio: 1 });
  const pauseBox = await boxOf(pause);
  expect(pauseBox.width).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
  expect(pauseBox.height).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
  expect(await receivesPointer(pause)).toBe(true);
  await expect(pause).toHaveAttribute("aria-expanded", "false");
  await pause.tap();
  await expect(pause).toHaveAttribute("aria-expanded", "true");
  const resume = button(page, TEXT.resume);
  await expect(resume).toBeVisible();
  expect(await receivesPointer(resume)).toBe(true);
  await expect(button(page, TEXT.toHills)).toBeVisible();
  await resume.tap();
  await expect(resume).toBeHidden();
  await expect(pause).toHaveAttribute("aria-expanded", "false");
}

test("the pause button stays in the corner over the picture on a phone held sideways", async ({
  page,
  traits,
  viewport,
}) => {
  test.skip(!traits.touch, "the touch zones and the pause button exist only for coarse pointers");
  test.skip(!traits.landscape, "only a phone held sideways has the corner button");
  const screenWidthPx = viewport?.width ?? page.viewportSize()?.width ?? 0;
  await openJumpFromStart(page, traits);
  const pauseBox = await boxOf(button(page, TEXT.pause));
  expect(pauseBox.x + pauseBox.width).toBeLessThan(screenWidthPx / 2);
  expect(overlap(pauseBox, await boxOf(jumpCanvas(page)))).toBe(true);
  await pauseOpensAndCloses(page, traits);
});

test("the pause button sits under the touch areas on an upright phone and opens and closes the controls", async ({
  page,
  traits,
}) => {
  test.skip(!traits.touch, "the touch zones and the pause button exist only for coarse pointers");
  test.skip(traits.landscape, "a phone held sideways has the corner button");
  await openJumpFromStart(page, traits);
  const pauseBox = await boxOf(button(page, TEXT.pause));
  expect(pauseBox.y).toBeGreaterThan((await boxOf(jumpCanvas(page))).y);
  await pauseOpensAndCloses(page, traits);
});

/** Puts a record on the hill, so the next jump does not beat it. */
async function seedHighRecord(page: Page): Promise<void> {
  await page.evaluate(
    ({ key, id }) => {
      const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      const save = typeof parsed === "object" && parsed !== null ? parsed : {};
      const records: unknown = Reflect.get(save, "records");
      const settings: unknown = Reflect.get(save, "settings");
      localStorage.setItem(
        key,
        JSON.stringify({
          ...save,
          schemaVersion: 2,
          records: {
            ...(typeof records === "object" ? records : {}),
            [id]: { distanceM: 999, points: 999, dateIso: "2026-01-01T00:00:00.000Z" },
          },
          settings: settings ?? {},
        }),
      );
    },
    { key: SAVE_KEY, id: BUILT_IN_HILL_ID },
  );
}

/** A browser that keeps nothing, so a new record says it is not stored. */
async function refuseStorage(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const refuse = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    Object.defineProperty(globalThis, "localStorage", { get: refuse });
    Object.defineProperty(globalThis, "indexedDB", { get: refuse });
  });
}

/** No caption, plate, button or note covers another, and nothing is cut off or outside the window. */
async function expectJumpLayout(page: Page, where: string): Promise<void> {
  expect(await layoutProblems(page), `layout problems at ${where}`).toEqual([]);
  expect(await jumpOverlayProblems(page), `overlaps at ${where}`).toEqual([]);
}

/** Starts the jump on its gate and stops it near the edge of the takeoff. */
async function reachTheEdge(page: Page, traits: DeviceTraits): Promise<void> {
  await stopNearTheEdge(page, handOf(traits));
  if (traits.touch) await startWithTouch(page, await centerOfButton(page, TEXT.leftPad));
  else await startWithMouse(page);
  expect(await nearTheEdge(page, handOf(traits)), "the jumper reaches the edge").not.toBeNull();
}

async function centerOfButton(page: Page, name: RegExp | string) {
  const box = await boxOf(button(page, name));
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Takes off from the edge the jump stands at, on the zones or with the keys. */
async function takeOff(page: Page, traits: DeviceTraits): Promise<void> {
  if (traits.touch) {
    const left = await centerOfButton(page, TEXT.leftPad);
    const right = await centerOfButton(page, TEXT.rightPad);
    await touchTakeoff(page, left, right);
  } else {
    await page.keyboard.down("KeyZ");
    await page.keyboard.down("KeyX");
  }
  await expect.poll(() => inFlight(page), { timeout: 10_000 }).not.toBeNull();
}

/** Leaves a competition jump for its board with the action the screen offers. */
async function leaveCompetitionJump(page: Page, traits: DeviceTraits): Promise<void> {
  const action = page.locator(".touch-pad-left:visible, .after-jump-hints .hint-button.main-action:visible").first();
  await press(action, traits);
  await expect(page.getByRole("table", { name: /^Wyniki (w trakcie|po) / })).toBeVisible();
}

/** Two jumps of a competition of the player alone, after the first and after the second. */
async function auditCompetitionJumps(page: Page, traits: DeviceTraits, where: string): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, {
    "Aatu Lehtovaara": false,
    "Lars Hovden": false,
    "Matej Brezar": false,
    "Kenji Morioka": false,
  });
  await press(button(page, /^Rozpocznij/), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playCleanJump(page, traits);
  await expectJumpLayout(page, `${where}, competition after the first jump`);
  await leaveCompetitionJump(page, traits);
  await press(page.locator(".screen-actions .row.main-action").first(), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playCleanJump(page, traits);
  await expectJumpLayout(page, `${where}, competition after the second jump`);
}

/** All the states of the jump screen at one window size. */
async function auditEveryPhase(
  page: Page,
  traits: DeviceTraits,
  size: { width: number; height: number },
): Promise<void> {
  const where = `${size.width} x ${size.height}`;

  // The gate, at once and in its last five seconds.
  await openJumpFromStart(page, traits);
  await fontsReady(page);
  await expectJumpLayout(page, `${where}, gate`);
  if (traits.touch && size.width < size.height) {
    const note = await boxOf(page.locator(".screen-notes .screen-note"));
    const area = await boxOf(page.locator(".touch-area"));
    expect(note.y, "the note in the touch area at the gate").toBeGreaterThanOrEqual(area.y - LAYOUT_SLACK_PX);
    expect(bottomOf(note), "the note in the touch area at the gate").toBeLessThanOrEqual(
      bottomOf(area) + LAYOUT_SLACK_PX,
    );
    expect(rightOf(note), "the note in the touch area at the gate").toBeLessThanOrEqual(
      rightOf(area) + LAYOUT_SLACK_PX,
    );
  }
  await page.evaluate(() => globalThis.dispatchEvent(new Event("blur")));
  const held = button(page, TEXT.held);
  await expect(held).toBeVisible();
  await expectJumpLayout(page, `${where}, a held jump`);
  await press(held, traits);
  await whenReached(page, 760);
  await expectJumpLayout(page, `${where}, the last five seconds`);

  // The inrun and the flight.
  await openJumpFromStart(page, traits);
  await reachTheEdge(page, traits);
  await expectJumpLayout(page, `${where}, inrun`);
  await takeOff(page, traits);
  await expectJumpLayout(page, `${where}, flight`);

  // A new record, and its replay.
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await expect(page.locator(".record-band")).toBeVisible();
  await expectJumpLayout(page, `${where}, a new record`);
  await openJumpControls(page, traits);
  await press(button(page, /^Obejrzyj ostatni skok/), traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  await expectJumpLayout(page, `${where}, replay`);

  // A jump that does not beat the record already there.
  await seedHighRecord(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await expect(page.locator(".record-band")).toHaveCount(0);
  await expectJumpLayout(page, `${where}, after the jump`);
  await page.keyboard.press("KeyS");
  await expect(page.locator(".keep-note")).not.toHaveText("");
  await expectJumpLayout(page, `${where}, a kept jump`);

  // A competition after its first and second jump.
  await auditCompetitionJumps(page, traits, where);

  // A new record the browser does not store.
  await refuseStorage(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await expect(page.locator(".record-band")).toBeVisible();
  await expectJumpLayout(page, `${where}, a record not stored`);
}

for (const size of PHONE_SIZES) {
  test(`no caption, plate, button or note overlaps in any phase at ${size.width} x ${size.height}`, async ({
    page,
    traits,
  }) => {
    test.skip(!traits.touch, "phone sizes are checked on a touch screen");
    test.skip(traits.landscape !== size.width > size.height, "the other phone project holds this orientation");
    test.slow();
    await page.setViewportSize(size);
    await auditEveryPhase(page, traits, size);
  });
}

test("no caption, plate, button or note overlaps in any phase at 1280 x 800", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the computer window is checked without touch");
  test.slow();
  await page.setViewportSize(DESKTOP_SIZE);
  await auditEveryPhase(page, traits, DESKTOP_SIZE);
});

test("with text twice the size the replay controls stay inside the window on a phone held sideways", async ({
  page,
  traits,
}) => {
  test.skip(!traits.touch || !traits.landscape, "the touch layout on a phone held sideways");
  test.slow();
  await page.setViewportSize({ width: 844, height: 390 });
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, /^Obejrzyj ostatni skok/), traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  await enlargeText(page, 2);
  const controls = await page.locator(".replay-controls").evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, height: box.height };
  });
  expect(controls.top, "top of the replay controls").toBeGreaterThanOrEqual(-LAYOUT_SLACK_PX);
  expect(controls.bottom, "bottom of the replay controls").toBeLessThanOrEqual(390 + LAYOUT_SLACK_PX);
  expect(controls.height, "height of the replay controls").toBeLessThanOrEqual(390);
  const maxHeight = await page.locator(".replay-controls").evaluate((element) => getComputedStyle(element).maxHeight);
  expect(maxHeight, "the replay controls keep a maximum height").not.toBe("none");
});

/** Near-white pixels of the picture's lowest text rows, left of a column of the page and right of it. */
function textPixels(page: Page, edgePx: number): Promise<{ left: number; right: number }> {
  return jumpCanvas(page).evaluate((element, edge) => {
    const canvas = element instanceof HTMLCanvasElement ? element : null;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return { left: -1, right: -1 };
    const shown = canvas.getBoundingClientRect();
    const column = Math.floor(((edge - shown.left) * canvas.width) / shown.width);
    // The rows above the bar, where the start line stands.
    const { data, width } = context.getImageData(0, canvas.height - 28, canvas.width, 16);
    const count = { left: 0, right: 0 };
    for (let at = 0; at < data.length; at += 4) {
      if (Math.min(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0) < 240) continue;
      if ((at / 4) % width < column) count.left++;
      else count.right++;
    }
    return count;
  }, edgePx);
}

test("the start line stands between the touch areas of a phone held sideways", async ({ page, traits }) => {
  test.skip(!traits.touch || !traits.landscape, "the areas lie over the picture of a phone held sideways");
  await page.setViewportSize({ width: 844, height: 390 });
  await openJumpFromStart(page, traits);
  const area = await boxOf(button(page, TEXT.leftPad));
  const edge = area.x + area.width;
  await expect.poll(async () => (await textPixels(page, edge)).right).toBeGreaterThan(60);
  // A snowflake or two may show under the area; a line of text would leave a hundred.
  expect((await textPixels(page, edge)).left).toBeLessThan(20);
});

/** The bottom of the lowest near-white line of the picture above its bar, on the page. */
function lowestLineBottom(page: Page): Promise<number> {
  // By its element: the name of the picture changes with the language.
  return page.locator(".game canvas").evaluate((element, barHeight) => {
    const canvas = element instanceof HTMLCanvasElement ? element : null;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return -1;
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height - barHeight);
    const isBright = (at: number) => Math.min(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0) >= 240;
    const brightIn = (row: number) =>
      Array.from({ length: width }, (_, x) => (row * width + x) * 4).filter(isBright).length;
    let row = height - 1;
    // A snowflake or two may fall below the line.
    while (row >= 0 && brightIn(row) < 8) row--;
    const shown = canvas.getBoundingClientRect();
    return shown.top + ((row + 1) * shown.height) / canvas.height;
  }, BAR_HEIGHT_PX);
}

/** A jump of a competition that ends in a fall, steered as asked, with its result and buttons on the screen. */
async function fallInCompetition(page: Page, traits: DeviceTraits, wholeScreen: boolean): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, /^Rozpocznij/), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  if (wholeScreen) await steerOnTheWholeScreen(page);
  await startWithTouch(page, await centerOfButton(page, wholeScreen ? /^Lewa połowa ekranu/ : TEXT.leftPad));
  await expect(announcement(page)).toHaveText(/dalej\.$/, { timeout: 40_000 });
}

/** Another window switches the language of this one. */
async function switchToGerman(page: Page, context: BrowserContext): Promise<void> {
  const other = await context.newPage();
  await openMenu(other);
  await button(other, CATALOGS.pl.menu.settings).click();
  await chooseLanguage(other, "pl", "de");
  await other.close();
  await expect(button(page, CATALOGS.de.jumpScreen.continue)).toBeVisible();
}

/** The last line of the result ends just above the buttons: at most this far, in CSS pixels. */
const RESULT_GAP_MAX_PX = 40;

async function expectResultAboveButtons(page: Page): Promise<void> {
  // The picture follows the buttons with its next frame.
  await expect(async () => {
    const buttonsTop = (await boxOf(page.locator(".after-jump-hints"))).y;
    const lineBottom = await lowestLineBottom(page);
    expect(lineBottom, "the result ends above the buttons").toBeLessThanOrEqual(buttonsTop);
    expect(lineBottom, "the result stands next to the buttons").toBeGreaterThan(buttonsTop - RESULT_GAP_MAX_PX);
  }).toPass({ timeout: 5000 });
}

for (const { width, height, wholeScreen } of [
  { width: 568, height: 320, wholeScreen: false },
  { width: 667, height: 375, wholeScreen: false },
  { width: 844, height: 390, wholeScreen: false },
  { width: 1080, height: 810, wholeScreen: false },
  { width: 568, height: 320, wholeScreen: true },
  { width: 390, height: 844, wholeScreen: true },
]) {
  const steering = wholeScreen ? "the whole screen" : "two areas";
  test(`the result of a competition jump stands above the buttons at ${width} x ${height}, steered on ${steering}`, async ({
    page,
    context,
    traits,
  }) => {
    test.skip(!traits.touch || !traits.landscape, "one device of each engine is enough: the test sets the size");
    test.slow();
    await page.setViewportSize({ width, height });
    await fallInCompetition(page, traits, wholeScreen);
    await expect(page.locator(".after-jump-hints")).toBeVisible();
    await expectResultAboveButtons(page);
    // The longest lines of all the languages.
    await switchToGerman(page, context);
    await expectResultAboveButtons(page);
  });
}
