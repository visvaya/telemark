import type { Page } from "@playwright/test";
import { messages as UI_TEXT } from "../src/text/locales/pl";
import { button, jumpCanvas, openCompetitionSetup, openMenu, press, TEXT } from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { aimBeforeStart, letGo, runTo } from "./support/frame-gate";
import { centerOf, frameNow, handOf, startWithMouse, startWithTouch, touchTakeoff, whenReached } from "./support/jump";
import { JUMP_TIMING } from "./support/jump-timing";

const question = (page: Page) => page.getByRole("heading", { name: UI_TEXT.competition.abandonQuestion });

/** The veil that waits for a click, where closing the pause menu left the jump waiting. */
async function clickIfWaiting(page: Page, traits: DeviceTraits): Promise<void> {
  const waiting = button(page, TEXT.held);
  if (await waiting.isVisible()) await press(waiting, traits);
}

/** Pauses a competition jump in flight, opens the question about leaving and returns the frame it stood at. */
async function leaveQuestionInFlight(page: Page, traits: DeviceTraits): Promise<number> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  const lead = JUMP_TIMING.TAKEOFF_LEAD_M[handOf(traits)];
  await aimBeforeStart(page, "edge", lead);
  if (traits.touch) await startWithTouch(page, await centerOf(button(page, TEXT.leftPad)));
  else await startWithMouse(page);
  expect(await runTo(page, "edge", lead)).not.toBeNull();
  if (traits.touch) {
    await touchTakeoff(page, await centerOf(button(page, TEXT.leftPad)), await centerOf(button(page, TEXT.rightPad)));
  } else {
    await Promise.all([page.mouse.down({ button: "right" }), page.mouse.down({ button: "left" })]);
    await whenReached(page, (await frameNow(page)) + JUMP_TIMING.PRESS_HOLD_FRAMES);
    await Promise.all([page.mouse.up({ button: "right" }), page.mouse.up({ button: "left" })]);
  }
  expect(await runTo(page, "flight")).not.toBeNull();
  if (traits.touch) {
    const pause = button(page, TEXT.pause);
    await press((await pause.isVisible()) ? pause : button(page, /^Pauza$/), traits);
  } else await page.keyboard.press("Escape");
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await letGo(page);
  const pausedAt = await frameNow(page);
  await press(button(page, TEXT.leaveContest), traits);
  await expect(question(page)).toBeVisible();
  return pausedAt;
}

test("Escape on the question about leaving opened from the pause menu closes only the question and keeps its menu open", async ({
  page,
  traits,
}) => {
  const pausedAt = await leaveQuestionInFlight(page, traits);
  await page.keyboard.press("Escape");
  await expect(question(page)).toHaveCount(0);
  // The paused jump stands behind, with its menu still open.
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeFocused();
  expect(await frameNow(page)).toBe(pausedAt);
});

test("Escape twice on the question about leaving goes back to the pause menu, then closes it", async ({
  page,
  traits,
}) => {
  const pausedAt = await leaveQuestionInFlight(page, traits);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeFocused();
  expect(await frameNow(page)).toBe(pausedAt);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.contestResumeJump)).toHaveCount(0);
  // The mouse gave the jump's pause on the way, so the jump waits to be clicked on before it goes on.
  await clickIfWaiting(page, traits);
  await expect.poll(() => frameNow(page)).toBeGreaterThan(pausedAt);
});

test("R, Z, X and the arrows on the question about leaving do not reach the jump", async ({ page, traits }) => {
  const pausedAt = await leaveQuestionInFlight(page, traits);
  for (const key of ["r", "z", "x", "ArrowUp", "ArrowDown"]) await page.keyboard.press(key);
  await expect(question(page)).toBeVisible();
  expect(await frameNow(page)).toBe(pausedAt);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await expect(button(page, TEXT.contestResumeJump)).toBeFocused();
  expect(await frameNow(page)).toBe(pausedAt);
  // The jump goes on from where it stood, not from the gate.
  await press(button(page, TEXT.contestResumeJump), traits);
  await expect.poll(() => frameNow(page)).toBeGreaterThan(pausedAt);
});
