import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { OWN_HILL_SPECS } from "../src/hills/own-hills";
import { announcement, button, jumpCanvas, list, openJumpFromStart, openMenu, openOutfit, TEXT } from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
function versionIn(json: unknown): string {
  if (typeof json !== "object" || json === null) throw new TypeError("package.json is not an object");
  const version: unknown = Reflect.get(json, "version");
  if (typeof version !== "string") throw new TypeError("package.json names no version");
  return version;
}
const VERSION = versionIn(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")));
import { expectVisibleFocus, tabThrough, tabTo } from "./support/focus";
import { playJump, startWithMouse } from "./support/jump";
import { messages as UI_TEXT } from "../src/text/locales/pl";

test.skip(({ traits }) => !traits.desktop, "keyboard operation is checked where there is a keyboard");

test("the menu and the hill list are operated with the keyboard alone", async ({ page }) => {
  await openMenu(page);
  // The version and the language come first, then the link to the original game's page where the browser takes
  // links into the order of Tab (Safari does not by default, so it is left out), then the choices of the menu.
  const menuOrder = await tabThrough(page, 13);
  expect(menuOrder.filter((name) => name !== UI_TEXT.menu.homage.original).slice(0, 12)).toEqual([
    UI_TEXT.offline.check.normalLabel(VERSION),
    UI_TEXT.settings.language,
    TEXT.challenge,
    UI_TEXT.competition.kinds.individual,
    UI_TEXT.competition.kinds.team,
    TEXT.training,
    TEXT.replays,
    TEXT.outfit,
    TEXT.howTo,
    TEXT.settings,
    UI_TEXT.menu.more,
    UI_TEXT.menu.quit,
  ]);

  // Back to training; Enter opens the hill list and the focus moves to its heading.
  await tabTo(page, button(page, TEXT.training), "Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeFocused();
  expect(await expectVisibleFocus(page)).toBe(TEXT.hillListTitle);

  // The first hill is the list's one stop of the Tab key, then the pages, the details' jump, the files and the way back.
  const visited = await tabThrough(page, 6);
  expect(visited).toEqual([
    expect.stringMatching(new RegExp(OWN_HILL_SPECS[0]?.name ?? "?")),
    expect.stringMatching(/^Poprzednia$/),
    expect.stringMatching(/^Następna$/),
    expect.stringMatching(new RegExp(`^${TEXT.jumpAction}$`)),
    TEXT.loadFiles,
    TEXT.back,
  ]);

  // Space activates as well; back on the menu the focus is on its title, not lost to the body.
  await page.keyboard.press("Space");
  await expect(page.getByRole("heading", { name: "Telemark" })).toBeFocused();
  expect(await expectVisibleFocus(page)).toBe("Telemark");
});

test("the outfit screen is operated with the keyboard alone", async ({ page }) => {
  await openMenu(page);
  await tabTo(page, button(page, TEXT.outfit));
  await page.keyboard.press("Space");
  await expect(page.getByRole("heading", { name: TEXT.outfitTitle })).toBeFocused();
  await expectVisibleFocus(page);

  // The five parts are buttons; the part chosen opens its twelve colours as one radio group.
  const parts = page.locator(".outfit-part");
  await expect(parts).toHaveCount(5);
  await page.keyboard.press("Tab");
  await expect(parts.first()).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Tab");
  await expect(parts.nth(1)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(parts.nth(1)).toHaveAttribute("aria-pressed", "true");
  const sleeves = page.getByRole("group", { name: "Kolor: Rękawy" }).getByRole("radio");
  // Past the remaining part buttons comes the group of colours of the chosen part.
  for (let part = 2; part < 5; part += 1) await page.keyboard.press("Tab");
  await expect(parts.nth(4)).toBeFocused();
  await page.keyboard.press("Tab");
  const chosen = await sleeves.evaluateAll((radios) =>
    radios.findIndex((radio) => radio instanceof HTMLInputElement && radio.checked),
  );
  await expect(sleeves.nth(chosen)).toBeFocused();
  await expectVisibleFocus(page);
  const count = await sleeves.count();
  expect(count).toBe(12);
  await page.keyboard.press("ArrowRight");
  await expect(sleeves.nth((chosen + 1) % count)).toBeChecked();
  await expect(sleeves.nth((chosen + 1) % count)).toBeFocused();
  await expectVisibleFocus(page);

  // From the colours the next stop is the way back to the menu.
  await page.keyboard.press("Tab");
  await expect(button(page, TEXT.back)).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Telemark" })).toBeFocused();
});

test("the chosen part of the outfit keeps its arrow apart from the focus, and moving the choice moves nothing", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openOutfit(page, traits);
  const parts = page.locator(".outfit-part");
  const markers = parts.locator(".contest-team-marker");
  await expect(markers).toHaveCount(5);
  // On entry the focus is on the heading, not on the part; the chosen part already shows its arrow.
  await expect(page.getByRole("heading", { name: TEXT.outfitTitle })).toBeFocused();
  await expect(markers.nth(0)).toBeVisible();
  await expect(markers.nth(1)).toBeHidden();
  const boxes = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll(".outfit-part, .outfit-part .row-value"), (element) => {
        const rect = element.getBoundingClientRect();
        return [rect.x, rect.y, rect.width, rect.height];
      }),
    );
  const before = await boxes();
  await parts.nth(1).focus();
  await expect(markers.nth(0)).toBeVisible();
  await page.keyboard.press("Space");
  await expect(parts.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(markers.nth(1)).toBeVisible();
  await expect(markers.nth(0)).toBeHidden();
  expect(await boxes()).toEqual(before);
});

test("with forced colours the chosen part of the outfit still shows its arrow", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(browserName === "webkit", "forced colours are imitated in WebKit by a style element the policy refuses");
  await page.emulateMedia({ forcedColors: "active" });
  await openMenu(page);
  const forced = await page.evaluate(() => matchMedia("(forced-colors: active)").matches);
  test.skip(!forced, "this engine does not emulate forced colours");
  await openOutfit(page, traits);
  const marker = page.locator(".outfit-part-chosen .contest-team-marker");
  await expect(marker).toBeVisible();
  expect(
    await marker.evaluate((element) => {
      const style = getComputedStyle(element);
      return { visibility: style.visibility, width: style.width, height: style.height };
    }),
  ).toEqual({ visibility: "visible", width: "14px", height: "8px" });
});

test("the jump screen is operated with the keyboard alone: Escape opens its menu and closes it", async ({ page }) => {
  await openMenu(page);
  await tabTo(page, button(page, TEXT.training));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");

  // The picture takes the focus: its label is the description of the controls.
  await expect(jumpCanvas(page)).toBeFocused();
  await expectVisibleFocus(page);

  // Escape opens the menu, and the focus goes to its first button, with the key at the end of its row.
  await page.keyboard.press("Escape");
  const resume = button(page, TEXT.resume);
  await expect(resume).toBeFocused();
  await expect(resume).toHaveText(`${TEXT.resume}${UI_TEXT.jumpScreen.resumeKey}`);
  await expect(resume.locator(".row-key")).toHaveCSS("color", "rgb(232, 232, 240)");
  await expectVisibleFocus(page);
  await expect(button(page, TEXT.jumpAgain)).toHaveText(`${TEXT.jumpAgain}${UI_TEXT.jumpScreen.againKey}`);
  await expect(button(page, TEXT.watchReplay)).toHaveText(
    `${UI_TEXT.jumpScreen.replay.watch}${UI_TEXT.jumpScreen.watchKey}`,
  );
  await expect(button(page, TEXT.keepLast)).toHaveText(
    `${UI_TEXT.jumpScreen.replay.keepLast}${UI_TEXT.jumpScreen.keepKey}`,
  );

  const visited = await tabThrough(page, 10);
  expect(visited).toEqual([
    `${TEXT.jumpAgain}${UI_TEXT.jumpScreen.againKey}`,
    // Unavailable before the first jump has ended, but still reached, so a screen reader can tell it is there.
    // Each names its key, as the new jump does.
    `${UI_TEXT.jumpScreen.replay.watch}${UI_TEXT.jumpScreen.watchKey}`,
    `${UI_TEXT.jumpScreen.replay.keepLast}${UI_TEXT.jumpScreen.keepKey}`,
    "Jak skakać",
    expect.stringMatching(TEXT.toHills),
    "Mniejsza czułość",
    "Większa czułość",
    expect.stringContaining(TEXT.scenery),
    TEXT.weather,
    expect.stringMatching(TEXT.sound),
  ]);

  const sound = button(page, TEXT.sound);
  await expect(sound).toHaveText("Dźwięk włączony");
  // The name states the value, so the button does not also claim to be pressed.
  await expect(sound).not.toHaveAttribute("aria-pressed");
  await page.keyboard.press("Space");
  await expect(sound).toHaveText("Dźwięk wyłączony");
  await expect(sound).toBeFocused();
  await expectVisibleFocus(page);

  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  const scenery = list(page, TEXT.scenery);
  await expect(scenery).toBeFocused();
  await expect(scenery).toHaveValue("varied");
  // How a key opens and moves through a list differs between engines; the choice itself is the same.
  await scenery.selectOption("day");
  await expect(scenery).toHaveValue("day");
  await expect(scenery).toBeFocused();

  // The instructions open in place of the buttons, take the focus and speak of the keyboard and the mouse.
  await button(page, "Jak skakać").focus();
  await page.keyboard.press("Enter");
  const instructions = page.getByRole("heading", { name: "Jak skakać" });
  await expect(instructions).toBeFocused();
  await expect(page.getByText(/F11/)).toBeVisible();
  await expect(resume).toBeHidden();
  await button(page, TEXT.back).focus();
  await page.keyboard.press("Enter");
  await expect(resume).toBeVisible();
  // The way back leaves the focus on the button that opened the instructions, not on the page.
  await expect(button(page, "Jak skakać")).toBeFocused();

  // Escape closes the menu; the focus returns to the button of the menu, and Escape opens the menu again.
  await page.keyboard.press("Escape");
  await expect(resume).toBeHidden();
  await expect(button(page, TEXT.pause)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(resume).toBeFocused();

  // The hill list opens in the menu and takes the focus; the way out of the training is another position.
  await button(page, TEXT.toHills).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: TEXT.jumpHillListTitle })).toBeFocused();
  expect(await expectVisibleFocus(page)).toBe(TEXT.jumpHillListTitle);
  await button(page, TEXT.back).focus();
  await page.keyboard.press("Enter");
  await expect(button(page, TEXT.toHills)).toBeFocused();
  await button(page, TEXT.toMainMenu).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Telemark" })).toBeFocused();
});

test("after a jump P watches it again and S keeps it, as the original's (P)owtórka; before that they do nothing", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await page.keyboard.press("KeyS");
  await page.keyboard.press("KeyP");
  await expect(page.getByText("Ostatni skok jest zachowany")).toHaveCount(0);
  await expect(announcement(page)).not.toHaveText(/^Powtórka skoku\./);

  // Any end of a jump will do, a fall too.
  await playJump(page, traits);
  await page.keyboard.press("KeyS");
  await expect(page.getByRole("status").filter({ hasText: "Ostatni skok jest zachowany" })).toBeVisible();
  await page.keyboard.press("KeyP");
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
});

test("the note that the last jump is kept does not come back for a later jump", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playJump(page, traits);
  const note = page.getByRole("status").filter({ hasText: "Ostatni skok jest zachowany" });
  // At the gate of the next jump the last one is kept, and the note says so until the jump says something new.
  await page.keyboard.press("KeyR");
  await expect(announcement(page)).toHaveText("");
  await page.keyboard.press("KeyS");
  await expect(note).toBeVisible();
  await startWithMouse(page);
  await expect(note).toBeHidden();
  // The gate of a later jump says the same words as the first one did, and the note stays away.
  await page.keyboard.press("KeyR");
  await expect(announcement(page)).toHaveText("");
  await expect(note).toBeHidden();
});

test("Escape in the instructions goes back to the menu, like the back button, and keeps the menu open", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await page.keyboard.press("Escape");
  const resume = button(page, TEXT.resume);
  await expect(resume).toBeFocused();
  await button(page, TEXT.howTo).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: TEXT.howTo })).toBeFocused();
  await expect(resume).toBeHidden();

  await page.keyboard.press("Escape");
  await expect(resume).toBeVisible();
  await expect(button(page, TEXT.howTo)).toBeFocused();
  // One more Escape closes the menu.
  await page.keyboard.press("Escape");
  await expect(resume).toBeHidden();
  await expect(button(page, TEXT.pause)).toBeFocused();
});

/** Plays a jump, watches it again and returns the slider of the replay once the replay runs. */
async function watchLastJump(page: Page, traits: DeviceTraits): Promise<Locator> {
  await openJumpFromStart(page, traits);
  await playJump(page, traits);
  await page.keyboard.press("KeyP");
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  return page.getByRole("slider", { name: "Moment powtórki" });
}

const frameOf = (slider: Locator): Promise<number> =>
  slider.evaluate((el) => (el instanceof HTMLInputElement ? Number(el.value) : Number.NaN));

/** Waits until the replay stands still (it may run a frame or two before a pause is taken) and says where. */
async function pausedAt(page: Page, slider: Locator): Promise<number> {
  await expect
    .poll(async () => {
      const before = await frameOf(slider);
      // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that the replay stands still in this time
      await page.waitForTimeout(300);
      return before === (await frameOf(slider));
    })
    .toBe(true);
  return frameOf(slider);
}

test("Space pauses and resumes a replay, and the name of the picture says so", async ({ page, traits }) => {
  const slider = await watchLastJump(page, traits);
  await expect.poll(() => frameOf(slider)).toBeGreaterThan(5);

  await page.keyboard.press("Space");
  const held = await pausedAt(page, slider);
  await page.keyboard.press("Space");
  await expect.poll(() => frameOf(slider)).toBeGreaterThan(held);
  await expect(jumpCanvas(page)).toHaveAccessibleName(/albo R: jeszcze raz.*Spacja/);
});

test("Space also pauses from the slider, and the arrow keys move it by a second", async ({ page, traits }) => {
  const slider = await watchLastJump(page, traits);
  await page.keyboard.press("Space");
  await pausedAt(page, slider);
  await slider.focus();
  const before = await frameOf(slider);
  const length = Number(await slider.getAttribute("max"));
  expect(length).toBeGreaterThan(before + 70);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => frameOf(slider)).toBe(before + 70);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => frameOf(slider)).toBe(before);

  // With the focus still on the slider, Space resumes the replay and then pauses it again.
  await page.keyboard.press("Space");
  await expect.poll(() => frameOf(slider)).toBeGreaterThan(before);
  await page.keyboard.press("Space");
  await pausedAt(page, slider);
});

test("with the menu open over a replay nothing behind it can be reached with the keyboard", async ({
  page,
  traits,
}) => {
  const slider = await watchLastJump(page, traits);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.replayResume)).toBeFocused();
  // The menu is a dialog with a name of its own, and what is behind it is out of reach.
  await expect(page.getByRole("dialog", { name: "Menu skoku" })).toBeVisible();
  expect(await slider.evaluate((el) => el.closest("[inert]") !== null)).toBe(true);
  const frame = await frameOf(slider);
  await slider.focus();
  await expect(slider).not.toBeFocused();
  await page.keyboard.press("ArrowRight");
  expect(await frameOf(slider)).toBe(frame);

  // Round the menu in both directions, past its ends: the focus never lands on the slider.
  const reached = new Set<string>();
  for (const step of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press(step);
      reached.add(await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? ""));
    }
  }
  expect(reached).not.toContain("Moment powtórki");
});

test("after the menu closes over a replay the focus is on the picture, so Space pauses it", async ({
  page,
  traits,
}) => {
  const slider = await watchLastJump(page, traits);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.replayResume)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.replayResume)).toBeHidden();
  await expect(jumpCanvas(page)).toBeFocused();

  // Space is the key of the replay, not of a button that would open the menu again.
  await page.keyboard.press("Space");
  await pausedAt(page, slider);
  await expect(button(page, TEXT.replayResume)).toBeHidden();
});

/** Whether the focused control changes its border or outline, measured on the control that shows the focus. */
function focusBorderChange(page: Page): Promise<{ name: string; changed: boolean } | null> {
  return page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || active === document.body) return null;
    const shown = active.closest(".row-select, .settings-check") ?? active;
    const look = (): string => {
      const style = getComputedStyle(shown);
      return [
        style.outlineStyle,
        style.outlineWidth,
        style.outlineColor,
        style.borderTopStyle,
        style.borderTopWidth,
        style.borderTopColor,
        style.borderRightColor,
        style.borderBottomColor,
        style.borderLeftColor,
      ].join(" ");
    };
    const focused = look();
    active.blur();
    const blurred = look();
    active.focus();
    return {
      name: (shown.getAttribute("aria-label") ?? shown.textContent).trim().slice(0, 40),
      changed: focused !== blurred,
    };
  });
}

async function expectPauseFocusVisible(page: Page): Promise<number> {
  // The pause button itself, then every control of the open pause menu.
  await page.keyboard.press("Tab");
  await button(page, TEXT.pause).focus();
  const onPause = await focusBorderChange(page);
  expect(onPause, "the pause button takes the focus").not.toBeNull();
  expect(onPause?.changed, `focus visible on "${onPause?.name ?? ""}"`).toBe(true);
  await page.keyboard.press("Escape");
  await expect(button(page, TEXT.resume)).toBeFocused();
  const seen = new Set<string>();
  for (let step = 0; step < 40; step++) {
    const report = await focusBorderChange(page);
    if (report === null || seen.has(report.name)) break;
    seen.add(report.name);
    expect(report.changed, `focus visible on "${report.name}"`).toBe(true);
    await page.keyboard.press("Tab");
  }
  expect(seen.size, "controls visited in the pause menu").toBeGreaterThan(10);
  return seen.size;
}

test("every control of the pause menu shows the focus by a border or outline", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  expect(await expectPauseFocusVisible(page)).toBeGreaterThan(10);
});

test("in forced colours every control of the pause menu shows the focus by a border or outline", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(browserName === "webkit", "forced colours are imitated in WebKit by a style element the policy refuses");
  await page.emulateMedia({ forcedColors: "active" });
  await openJumpFromStart(page, traits);
  const forced = await page.evaluate(() => matchMedia("(forced-colors: active)").matches);
  test.skip(!forced, "this engine does not emulate forced colours");
  expect(await expectPauseFocusVisible(page)).toBeGreaterThan(10);
});
