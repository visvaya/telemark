import type { Page } from "@playwright/test";
import {
  backToMenu,
  button,
  closeJumpControls,
  jumpCanvas,
  list,
  openCompetitionSetup,
  openHillList,
  openJump,
  openJumpControls,
  openJumpFromStart,
  openMenu,
  openOutfit,
  press,
  SAVE_KEY,
  settingSwitch,
  storedSave,
  TEXT,
} from "./support/app";
import { AUDIBLE_LEVEL, audioState, installAudioProbe, noFirefoxSound, SILENT_LEVEL } from "./support/audio-probe";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { centerOf, startWithMouse, startWithTouch } from "./support/jump";
import { loadToneDat, MENU_CLICK_LEVEL, MENU_HOVER_LEVEL, ORIGINAL_LEVEL } from "./support/original-sounds";

/** Long enough for a fading gain to settle and for a sound that should not be there to show up. */
const SETTLE_MS = 600;

/**
 * The first gesture on the jump screen that does not start a jump: the right zone, or the key of the right
 * button (a mouse press would capture the pointer and keep it from the buttons used next).
 */
async function firstGesture(page: Page, traits: DeviceTraits): Promise<void> {
  if (traits.touch) await button(page, TEXT.rightPad).tap();
  else await page.keyboard.press("x");
}

const level = (page: Page) => async (): Promise<number> => (await audioState(page)).level;

test("the tests' browsers send no sound to the speakers", async ({ page }) => {
  await page.goto("/");
  const loudest = await page.evaluate(async () => {
    if (typeof OfflineAudioContext === "undefined") return null;
    const context = new OfflineAudioContext(1, 4410, 44_100);
    const tone = context.createOscillator();
    tone.connect(context.destination);
    tone.start();
    const rendered = await context.startRendering();
    return Math.max(...rendered.getChannelData(0).map(Math.abs));
  });
  test.skip(loudest === null, "this build of the browser has no Web Audio, so it makes no sound");
  expect(loudest).toBe(0);
});

test("sound starts when the jump screen opens and the sound switch silences it", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openJumpFromStart(page, traits);

  // The clicks that led here count as the page's gestures, so the sounds of the first moments at the gate (in the
  // original's set, the gate cue at frame 25) are heard before anything on this screen is touched.
  await expect.poll(async () => (await audioState(page)).running).toBe(1);
  // At the gate the wind is heard.
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);

  await openJumpControls(page, traits);
  await press(button(page, TEXT.sound), traits);
  await expect(button(page, TEXT.sound)).toHaveText("Dźwięk: wyłączony");
  await closeJumpControls(page, traits);
  // Behind the menu the wind is hushed anyway, so it is given time to come back before the silence counts.
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  expect((await audioState(page)).level).toBeLessThan(SILENT_LEVEL);

  // Switched back on, the wind returns: the silence above was the switch, not a dead context.
  await openJumpControls(page, traits);
  await press(button(page, TEXT.sound), traits);
  await closeJumpControls(page, traits);
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);

  // The wind stays on the hill, although the menus sound on the same context.
  await openJumpControls(page, traits);
  await press(button(page, TEXT.toMainMenu), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  expect((await audioState(page)).created).toBe(1);
});

test("with sound switched off in the saved settings a new visit stays silent", async ({ page, traits }) => {
  await installAudioProbe(page);
  await openJumpFromStart(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.sound), traits);
  await expect(button(page, TEXT.sound)).toHaveText("Dźwięk: wyłączony");

  await openJumpFromStart(page, traits);
  await firstGesture(page, traits);
  // A context may run, but nothing reaches its output.
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  const state = await audioState(page);
  expect(state.level).toBeLessThan(SILENT_LEVEL);
  expect(state.created).toBeLessThanOrEqual(1);
});

/** Tells the page it went to the background (another app, a locked screen) or came back, as a browser does. */
async function setPageHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (value ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

test("the sound stops while the page is hidden and comes back with it", async ({ page, traits, browserName }) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openJumpFromStart(page, traits);
  await firstGesture(page, traits);
  await expect.poll(async () => (await audioState(page)).running).toBe(1);

  await setPageHidden(page, true);
  // A stopped context is what tells a phone that nothing plays any more.
  await expect.poll(async () => (await audioState(page)).running).toBe(0);
  await setPageHidden(page, false);
  await expect.poll(async () => (await audioState(page)).running).toBe(1);
  // The jump waits after the page was hidden, silent until the player goes on.
  await press(button(page, TEXT.held), traits);
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);
});

test("a touch brings the sound back when the context came back saying it runs but stands still", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openJumpFromStart(page, traits);
  await firstGesture(page, traits);
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);

  // What iOS does now and then (WebKit bugs 276016 and 263627): after the return the state says "running", the
  // clock stands still, and a resume changes nothing.
  await page.evaluate(async () => {
    const context = globalThis.audioProbe?.contexts[0];
    if (!context) throw new Error("no audio context");
    await context.suspend();
    const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "state");
    Object.defineProperty(context, "state", {
      get: () => (state?.get?.call(context) === "closed" ? "closed" : "running"),
    });
    context.resume = () => Promise.resolve();
  });
  await setPageHidden(page, true);
  await setPageHidden(page, false);
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- only a clock that stood still for a while is stuck
  await page.waitForTimeout(SETTLE_MS);
  // The gesture is the press that ends the waiting of the jump.
  await press(button(page, TEXT.held), traits);

  await expect.poll(async () => (await audioState(page)).created).toBe(2);
  await expect.poll(async () => (await audioState(page)).running).toBe(1);
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);
});

const hasMediaSession = (page: Page) =>
  page.evaluate(() => "mediaSession" in navigator && "MediaMetadata" in globalThis);

/** What the phone shows of the game's sound, null when nothing. */
const shownOnPhone = (page: Page) =>
  page.evaluate(() => {
    const metadata = "mediaSession" in navigator ? navigator.mediaSession.metadata : null;
    return metadata === null ? null : { title: metadata.title, artist: metadata.artist };
  });

test("the phone is told the name of the game and of the hill while the jump screen is up", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  test.skip(!(await hasMediaSession(page)), "this engine has no Media Session");
  expect(await shownOnPhone(page)).toEqual({ title: "Telemark", artist: "Trening: Ćwiczebna K90" });

  await openJumpControls(page, traits);
  await press(button(page, TEXT.toMainMenu), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  expect(await shownOnPhone(page)).toBeNull();
});

test("the phone is told that a jump belongs to a competition", async ({ page, traits }) => {
  await openMenu(page);
  test.skip(!(await hasMediaSession(page)), "this engine has no Media Session");
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  expect((await shownOnPhone(page))?.artist).toMatch(/^Zawody: /);
});

/**
 * At volume 0 the original scales every byte to its centre of 127, one step below the player's silence of 128: a
 * constant of 1/128 that is not heard, under this level, while the tones at 100% are far above it.
 */
const VOLUME_ZERO_LEVEL = 0.01;
const SETTING_SOUND_SET = "Zestaw";

/** Leaves the gate with the device's own way of steering. */
async function startJump(page: Page, traits: DeviceTraits): Promise<void> {
  if (traits.touch) await startWithTouch(page, await centerOf(button(page, TEXT.leftPad)));
  else await startWithMouse(page);
}

test("the original's sounds play the jump once its Dsj.dat is loaded and they are chosen", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openMenu(page);
  await loadToneDat(page);

  await press(button(page, TEXT.settings), traits);
  const sounds = list(page, SETTING_SOUND_SET);
  await expect(sounds).toHaveValue("own");
  // The own set made silent leaves the original's sounds as loud as they are set.
  for (let step = 0; step < 10; step++) await press(button(page, "Ciszej"), traits);
  // A player who picks from the list has the focus on it; `selectOption` alone would leave the focus on a button
  // that goes away with the volume of the other set.
  await sounds.focus();
  await sounds.selectOption({ label: "oryginalne" });
  const volume = page.getByRole("group", { name: "Głośność oryginalnych dźwięków" });
  await expect(volume).toContainText("Głośność 100%");
  // The button plays the sound of the gate at the volume chosen: nothing at 0%, loud at 100%.
  for (let step = 0; step < 10; step++) await press(button(page, "Ciszej"), traits);
  await expect(volume).toContainText("Głośność 0%");
  await press(button(page, "Sprawdź głośność"), traits);
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  expect((await audioState(page)).level).toBeLessThan(VOLUME_ZERO_LEVEL);
  for (let step = 0; step < 10; step++) await press(button(page, "Głośniej"), traits);
  await expect(volume).toContainText("Głośność 100%");
  await press(button(page, "Sprawdź głośność"), traits);
  await expect.poll(level(page)).toBeGreaterThan(ORIGINAL_LEVEL);
  // The improvements are on until the player asks for exactly what the original plays.
  const improvements = settingSwitch(page, "Ulepszenia oryginalnych dźwięków");
  await expect(improvements).toBeChecked();
  await press(improvements, traits);
  await expect(improvements).not.toBeChecked();

  await backToMenu(page, traits);
  await openHillList(page, traits);
  await openJump(page, traits);
  // The sound of the gate (frame 25) plays before anything on the jump screen is touched, as in the original.
  await expect.poll(level(page)).toBeGreaterThan(ORIGINAL_LEVEL);
  // Once it is over the original is silent at the gate: the own wind is not heard.
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await startJump(page, traits);
  await expect.poll(level(page)).toBeGreaterThan(ORIGINAL_LEVEL);
  await expect
    .poll(() => storedSave(page))
    .toMatchObject({ settings: { soundSet: "original", originalImproved: false } });
});

test("with the original's sounds chosen, the menus sound under the pointer and not under the keys", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openMenu(page);
  await loadToneDat(page);
  // The own set's click, on a context that this first gesture of the page makes.
  await press(button(page, TEXT.settings), traits);
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await list(page, SETTING_SOUND_SET).selectOption({ label: "oryginalne" });

  // The click sounds on although it leads to another screen.
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect.poll(level(page)).toBeGreaterThan(MENU_CLICK_LEVEL);
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);

  // Away from the items: one that comes under a resting mouse with a new screen sounds, as in the original.
  await page.mouse.move(0, 0);
  await button(page, TEXT.settings).focus();
  await page.keyboard.press("Enter");
  await expect(list(page, SETTING_SOUND_SET)).toBeVisible();
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  expect((await audioState(page)).level).toBeLessThan(SILENT_LEVEL);

  // The menu over the jump sounds too, on the page's one audio context.
  await backToMenu(page, traits);
  await openHillList(page, traits);
  await openJump(page, traits);
  await expect.poll(level(page)).toBeGreaterThan(ORIGINAL_LEVEL);
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.toMainMenu), traits);
  await expect.poll(level(page)).toBeGreaterThan(MENU_CLICK_LEVEL);
  expect((await audioState(page)).created).toBe(1);
});

test("the volume is changed by keyboard in the menu of the jump, at once", async ({ page, traits, browserName }) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openJumpFromStart(page, traits);
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);

  await openJumpControls(page, traits);
  const volume = page.getByRole("group", { name: "Głośność nowych dźwięków" });
  await expect(volume).toContainText("Głośność: 100%");
  await button(page, "Ciszej").focus();
  for (let step = 0; step < 10; step++) await page.keyboard.press(step % 2 === 0 ? "Enter" : "Space");
  await expect(volume).toContainText("Głośność: 0%");

  await closeJumpControls(page, traits);
  // Behind the menu the wind is hushed anyway, so it is given time to come back before the silence counts.
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  expect((await audioState(page)).level).toBeLessThan(SILENT_LEVEL);
  await openJumpControls(page, traits);
  await button(page, "Głośniej").focus();
  for (let step = 0; step < 10; step++) await page.keyboard.press("Enter");
  await expect(volume).toContainText("Głośność: 100%");
  // The wind is hushed behind the open menu, so what is heard is the test.
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await button(page, "Sprawdź głośność").press("Enter");
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { ownVolume: 100 } });
});

test("the own sounds have a volume of their own, heard with its test button and kept", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await installAudioProbe(page);
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  const volume = page.getByRole("group", { name: "Głośność nowych dźwięków" });
  await expect(volume).toContainText("Głośność 100%");
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  // With the keyboard, which no menu click sounds for, so what is heard is the test.
  await button(page, "Sprawdź głośność").press("Enter");
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);

  for (let step = 0; step < 10; step++) await press(button(page, "Ciszej"), traits);
  await expect(volume).toContainText("Głośność 0%");
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await button(page, "Sprawdź głośność").press("Enter");
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  expect((await audioState(page)).level).toBeLessThan(SILENT_LEVEL);
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { ownVolume: 0, originalVolume: 100 } });
});

test("a menu item sounds under the mouse again once the sound is switched off and on in the settings", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  test.skip(traits.touch, "a finger does not hover");
  await installAudioProbe(page);
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  const soundSwitch = settingSwitch(page, "Dźwięk");
  await press(soundSwitch, traits);
  await press(soundSwitch, traits);
  // A hover makes no sound until the new context runs.
  await expect.poll(async () => (await audioState(page)).running).toBe(1);
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await expect(async () => {
    await page.mouse.move(0, 0);
    await button(page, TEXT.back).hover();
    expect((await audioState(page)).level).toBeGreaterThan(AUDIBLE_LEVEL);
  }).toPass();
});

/** The clock of the page's first audio context, in seconds. */
const audioClock = (page: Page) => page.evaluate(() => globalThis.audioProbe?.contexts[0]?.currentTime ?? 0);

test("with the original's sounds chosen, the menu items sound when the mouse comes over them", async ({
  page,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  test.skip(traits.touch, "a finger does not hover");
  await installAudioProbe(page);
  await openMenu(page);
  await loadToneDat(page);
  await press(button(page, TEXT.settings), traits);
  await list(page, SETTING_SOUND_SET).selectOption({ label: "oryginalne" });
  await page.keyboard.press("Shift");
  // No hover sounds while a click does, and the clock that tells starts late after the first click.
  await expect.poll(() => audioClock(page)).toBeGreaterThan(0.5);

  await button(page, TEXT.back).hover();
  await expect.poll(level(page)).toBeGreaterThan(MENU_HOVER_LEVEL);
  expect((await audioState(page)).level).toBeLessThan(MENU_CLICK_LEVEL);
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);

  // Off the items first: scrolling to the next button would bring another one under the mouse.
  await page.mouse.move(0, 0);
  // A stepper at its end is not an item; its other button is one.
  await button(page, "Głośniej").hover();
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that no sound starts in this time
  await page.waitForTimeout(SETTLE_MS);
  expect((await audioState(page)).level).toBeLessThan(SILENT_LEVEL);
  await button(page, "Ciszej").hover();
  await expect.poll(level(page)).toBeGreaterThan(MENU_HOVER_LEVEL);

  // A colour of the outfit is a field inside its label.
  await backToMenu(page, traits);
  await openOutfit(page, traits);
  await expect.poll(level(page)).toBeLessThan(SILENT_LEVEL);
  await page.locator("label.swatch").nth(3).click();
  await expect.poll(level(page)).toBeGreaterThan(MENU_CLICK_LEVEL);
});

test("without the Dsj.dat the choice of the original's sounds is kept and the own ones play", async ({
  page,
  context,
  traits,
  browserName,
}) => {
  test.skip(noFirefoxSound(browserName), "the Linux runner gives Firefox no running audio context");
  await context.addInitScript(
    (key) =>
      localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, records: {}, settings: { soundSet: "original" } })),
    SAVE_KEY,
  );
  await installAudioProbe(page);
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  const sounds = list(page, SETTING_SOUND_SET);
  await expect(sounds).toHaveValue("original");
  await expect(sounds.locator("option", { hasText: "oryginalne" })).toBeDisabled();
  await expect(sounds).toHaveAccessibleDescription(/^Oryginalne dźwięki są w pliku Dsj.dat/);
  await expect(page.getByRole("group", { name: "Głośność nowych dźwięków" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Głośność oryginalnych dźwięków" })).toHaveCount(0);

  await backToMenu(page, traits);
  await openHillList(page, traits);
  await openJump(page, traits);
  await firstGesture(page, traits);
  // The own wind at the gate.
  await expect.poll(level(page)).toBeGreaterThan(AUDIBLE_LEVEL);
  expect((await audioState(page)).level).toBeLessThan(ORIGINAL_LEVEL);
});
