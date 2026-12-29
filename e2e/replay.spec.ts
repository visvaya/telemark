import type { Page } from "@playwright/test";
import {
  TEXT,
  announcement,
  button,
  closeJumpControls,
  jumpCanvas,
  openJumpControls,
  openJumpFromStart,
  press,
  storedSave,
} from "./support/app";
import { messages as UI_TEXT } from "../src/text/locales/pl";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { boxOf } from "./support/geometry";
import { targetProblems } from "./support/layout-audit";
import { playCleanJump } from "./support/jump";

/** A replay at full tempo reaches the touchdown a few seconds after it starts; a slow machine gets more. */
const TOUCHDOWN_TIMEOUT_MS = 30_000;
/** Long enough for an unpaused replay to have moved past its start. */
const PAUSE_HOLD_MS = 2500;

/** Presses the picture where the replay controls do not stand over it (the upper part of the picture). */
async function pressPicture(page: Page, traits: DeviceTraits): Promise<void> {
  const box = await boxOf(jumpCanvas(page));
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 4 };
  if (traits.touch) await page.touchscreen.tap(at.x, at.y);
  else await page.mouse.click(at.x, at.y);
}

test("in portrait the picture of a replay keeps its size above the replay controls, the empty zones gone", async ({
  page,
  traits,
}) => {
  test.skip(!traits.touch || traits.landscape, "the zones are beside the picture unless the phone is upright");
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  const before = await boxOf(jumpCanvas(page));
  await openJumpControls(page, traits);
  await press(button(page, TEXT.watchReplay), traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  const picture = await boxOf(jumpCanvas(page));
  const controls = await boxOf(page.locator(".replay-controls"));
  expect(picture.width).toBeCloseTo(before.width, 0);
  expect(picture.y + picture.height).toBeLessThanOrEqual(controls.y + 0.5);
  await expect(page.locator(".touch-pad")).toHaveCount(0);
});

test("the last jump plays again to the same landing, pauses on a press of the picture and leaves for a new jump", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  // Nothing to watch before a jump has ended; the ghost of the record can be switched here too.
  await openJumpControls(page, traits);
  await expect(button(page, TEXT.watchReplay)).toBeDisabled();
  await expect(button(page, /^Duch rekordu/)).toBeVisible();
  // The notes that explain the two switches are on the settings screens; the menu keeps to the switches.
  await expect(button(page, /^Duch rekordu/)).toHaveAccessibleDescription("");
  await expect(page.getByText(UI_TEXT.settings.replays.ghostNote, { exact: true })).toHaveCount(0);
  await closeJumpControls(page, traits);

  const landed = await playCleanJump(page, traits);
  const saved = await storedSave(page);

  await openJumpControls(page, traits);
  await press(button(page, TEXT.watchReplay), traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);

  // Paused at once: the replay stays before the gate as long as it is held, and its button says resume.
  const pauseRow = page.locator(".replay-controls .replay-actions .row").first();
  await expect(pauseRow).toHaveText("Pauza");
  await expect(page.locator(".replay-controls .replay-note")).toHaveAttribute("role", "status");
  await expect(page.locator(".replay-controls .replay-note")).toHaveText("");
  await pressPicture(page, traits);
  await expect(pauseRow).toHaveText("Wznów");
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that the replay has not moved in this time
  await page.waitForTimeout(PAUSE_HOLD_MS);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  // The slider under the picture goes to a moment of the replay, and back to its start.
  const slider = page.getByRole("slider", { name: "Moment powtórki" });
  await expect(slider).toHaveAttribute("aria-valuetext", /^\d+,\d s z \d+,\d s$/);
  const sliderBox = await boxOf(slider);
  expect(sliderBox.height, "height of the replay slider").toBeGreaterThanOrEqual(44);
  expect(await targetProblems(page), "targets on the replay screen").toEqual([]);
  const length = Number(await slider.getAttribute("max"));
  expect(length).toBeGreaterThan(100);
  await slider.fill(String(Math.round(length / 2)));
  await expect(slider).not.toHaveAttribute("aria-valuetext", /^0,0 s z /);
  await slider.fill("1");
  await expect(slider).toHaveAttribute("aria-valuetext", /^0,0 s z /);
  await pressPicture(page, traits);
  await expect(pauseRow).toHaveText("Pauza");

  await expect(announcement(page)).toContainText(`Lądowanie: ${landed.distance ?? ""} metra`, {
    timeout: TOUCHDOWN_TIMEOUT_MS,
  });
  // A replay is not a jump: the record stays as the jump left it.
  expect(await storedSave(page)).toEqual(saved);

  // The menu of a replay holds what the replay needs; the steering and the jumping are left out of it.
  await press(button(page, traits.touch ? "Menu" : TEXT.pause), traits);
  await expect(button(page, TEXT.replayResume)).toBeFocused();
  for (const absent of [TEXT.jumpAgain, /^Jak skakać$/, /^Zmień skocznię$/, TEXT.watchReplay, /^Duch rekordu/]) {
    await expect(button(page, absent)).toHaveCount(0);
  }
  await expect(page.getByRole("group", { name: /czułość/i })).toHaveCount(0);
  // The player's own jump can be kept from its replay.
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByText("Ostatni skok jest zachowany")).toBeVisible();
  // The menu only shows or hides the slider.
  await press(button(page, /^Suwak powtórki/), traits);
  await expect(button(page, /^Suwak powtórki/)).toBeVisible();
  await expect(page.getByText(UI_TEXT.settings.replays.sliderNote, { exact: true })).toHaveCount(0);
  await expect(slider).toHaveCount(0);
  const menu = page.getByRole("dialog", { name: "Menu skoku" });
  await press(menu.getByRole("button", { name: TEXT.replaySpeed }), traits);
  await expect(menu.getByRole("button", { name: TEXT.replaySpeed })).toHaveText("Tempo 1/2");
  await press(menu.getByRole("button", { name: TEXT.replayEnd, exact: true }), traits);
  await expect(announcement(page)).toHaveText("");
  await openJumpControls(page, traits);
  await expect(button(page, TEXT.jumpAgain)).toBeVisible();
  await expect(button(page, TEXT.watchReplay)).toBeEnabled();
});

test("P after a jump by touch takes the focus from the zone the replay hides to the picture", async ({
  page,
  traits,
}) => {
  test.skip(!traits.touch, "only a touch screen has zones for the replay to hide");
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  // A tap leaves the focus where it was; Tab can bring it to a zone.
  await page.locator(".touch-pad-left").focus();
  await page.keyboard.press("KeyP");
  await expect(jumpCanvas(page)).toBeFocused();
});
