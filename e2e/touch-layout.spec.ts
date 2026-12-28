import type { Page } from "@playwright/test";
import { button, fontsReady, jumpCanvas, openJumpFromStart, TEXT } from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { boxOf, overlap, receivesPointer } from "./support/geometry";
import { expectTouchZonesPlaced, MIN_TOUCH_TARGET_PX } from "./support/touch-zones";

test.skip(({ traits }) => !traits.touch, "the touch zones and the pause button exist only for coarse pointers");

test("the touch zones are large, clear of each other and placed for the orientation", async ({
  page,
  traits,
  viewport,
}) => {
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
  test.skip(traits.landscape, "a phone held sideways has the corner button");
  await openJumpFromStart(page, traits);
  const pauseBox = await boxOf(button(page, TEXT.pause));
  expect(pauseBox.y).toBeGreaterThan((await boxOf(jumpCanvas(page))).y);
  await pauseOpensAndCloses(page, traits);
});
