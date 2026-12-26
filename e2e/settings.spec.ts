import type { Locator, Page } from "@playwright/test";
import { VISIT_COUNTER } from "../src/pwa/visit-counter";
import { parseSave } from "../src/storage/save-data";
import { messages as UI_TEXT } from "../src/text/locales/pl";
import {
  BUILT_IN_HILL_ID,
  button,
  jumpCanvas,
  list,
  openJumpControls,
  openJumpFromStart,
  openMenu,
  press,
  SAVE_KEY,
  storedSave,
  TEXT,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playCleanJump } from "./support/jump";

/** One desktop and one phone project: the save is the same code everywhere, the controls differ by pointer. */
const PROJECTS = ["desktop-chromium", "android-portrait"];

/** The sensitivity after one step up, for the steering the device uses. */
const levelsAfterOneStep = (traits: DeviceTraits) =>
  traits.desktop ? { mouse: 6, drag: 5, tilt: 5 } : { mouse: 5, drag: 6, tilt: 5 };

test.skip(({ traits }) => !PROJECTS.includes(traits.project), `settings are checked on ${PROJECTS.join(" and ")}`);

test("sound, time of day, weather and sensitivity chosen on the jump screen survive a reload", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await openJumpControls(page, traits);

  const sound = button(page, TEXT.sound);
  await expect(sound).toHaveText("Dźwięk: wł.");
  await press(sound, traits);
  await expect(sound).toHaveText("Dźwięk: wył.");

  // Both are lists with a visible label, which start on "zmienna" (varied).
  const scenery = list(page, TEXT.scenery);
  await expect(scenery).toHaveValue("varied");
  await expect(scenery.locator("option")).toHaveText(["zmienna", "dzień", "zmierzch", "noc"]);
  await scenery.selectOption({ label: "dzień" });

  const weather = list(page, TEXT.weather);
  await expect(weather).toHaveValue("varied");
  await expect(weather.locator("option")).toHaveText(["zmienna", "bez opadów", "śnieg", "mgła", "śnieg i mgła"]);
  await weather.selectOption({ label: "bez opadów" });

  // The sensitivity is kept per way of steering: the mouse on a desktop, a dragged finger on a phone.
  const sensitivity = page.getByRole("group", { name: "Czułość sterowania" });
  await expect(sensitivity).toContainText("Czułość: 5");
  await press(button(page, "Większa czułość"), traits);
  await expect(sensitivity).toContainText("Czułość: 6");

  await expect
    .poll(() => storedSave(page))
    .toMatchObject({
      settings: { sound: false, scenery: "day", weather: "clear", sensitivity: levelsAfterOneStep(traits) },
    });

  await openJumpFromStart(page, traits);
  await openJumpControls(page, traits);
  await expect(button(page, TEXT.sound)).toHaveText("Dźwięk: wył.");
  await expect(list(page, TEXT.scenery)).toHaveValue("day");
  await expect(list(page, TEXT.weather)).toHaveValue("clear");
  await expect(page.getByRole("group", { name: "Czułość sterowania" })).toContainText("Czułość: 6");
});

test("a touch screen offers no switch for the letter keys, which belong to a keyboard", async ({ page, traits }) => {
  test.skip(traits.desktop, "the switch is checked on a touch screen here");
  await openJumpFromStart(page, traits);
  await openJumpControls(page, traits);
  await expect(button(page, TEXT.keepLast)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Klawisze / })).toHaveCount(0);
});

test("the single-letter shortcuts can be switched off, and the picture and the menu then name none", async ({
  page,
  traits,
}) => {
  test.skip(!traits.desktop, "the letter keys belong to a keyboard");
  await openJumpFromStart(page, traits);
  await expect(jumpCanvas(page)).toHaveAccessibleName(/albo R: jeszcze raz.*P: powtórka/);
  await openJumpControls(page, traits);
  await expect(button(page, TEXT.keepLast)).toHaveText("Zachowaj ostatni skok (S)");
  await press(button(page, "Klawisze R, P, S, Z i X w skoku: wł."), traits);
  await expect(button(page, "Klawisze R, P, S, Z i X w skoku: wył.")).toBeVisible();
  await expect(button(page, TEXT.keepLast)).toHaveText("Zachowaj ostatni skok");
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { letterShortcuts: false } });

  await openJumpFromStart(page, traits);
  await expect(jumpCanvas(page)).not.toHaveAccessibleName(/albo [RZ]|[PS]: /);
  await openJumpControls(page, traits);
  await expect(button(page, "Klawisze R, P, S, Z i X w skoku: wył.")).toBeVisible();
});

/** The frame colour and the font of an element, as the browser resolves them. */
const lookOf = (target: Locator) =>
  target.evaluate((element) => {
    const style = getComputedStyle(element);
    return { frame: style.borderTopColor, font: style.fontFamily };
  });

test("the lists of the jump menu and of the settings screen have the frame of the buttons and the menu's font", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await openJumpControls(page, traits);
  const inMenu = await lookOf(list(page, TEXT.scenery));
  const menuButton = await lookOf(button(page, TEXT.sound));
  expect(inMenu.frame, "frame of a list and of a button in the menu").toBe(menuButton.frame);

  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  await expect(page.getByRole("heading", { name: TEXT.settings })).toBeVisible();
  const onScreen = await lookOf(list(page, TEXT.scenery));
  // The buttons of this screen show their frame only with the focus: its lists keep the frame of the menu's buttons.
  expect(onScreen.frame, "frame of a list on the screen and of a button in the menu").toBe(menuButton.frame);
  expect(onScreen.font, "font of the list on the screen is the menu's").toBe(inMenu.font);
});

test("distances in half metres, as DSJ2 writes them, are off until chosen in the settings", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  const precision = list(page, UI_TEXT.settings.distancePrecision);
  await expect(precision).toHaveValue("cm");
  await expect(precision.locator("option")).toHaveText(["0,01 m", "0,5 m, jak w DSJ2"]);
  await expect(precision).toHaveAccessibleDescription(UI_TEXT.settings.halfMetresNote);
  await precision.selectOption({ label: "0,5 m, jak w DSJ2" });
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { halfMetreDistances: true } });

  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  await expect(precision).toHaveValue("half");
  await precision.selectOption({ label: "0,01 m" });
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { halfMetreDistances: false } });
});

/** The part of a control of the settings screen that shows: the label and the frame of a list, the text of a button or a note. */
const visibleSpan = (control: Locator): Promise<{ top: number; bottom: number }> =>
  control.evaluate((element) => {
    const textOf = (node: Element) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect();
    };
    const select = element.querySelector("select");
    if (select === null) return { top: textOf(element).top, bottom: textOf(element).bottom };
    return {
      top: textOf(element.querySelector("label") ?? element).top,
      bottom: select.getBoundingClientRect().bottom,
    };
  });

test("the room between neighbouring controls of the settings is the same, and a note stands closer to its control", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  const settings = page.locator(".settings-list");
  const listNamed = (label: string) => visibleSpan(settings.locator(".settings-select").filter({ hasText: label }));
  const scenery = listNamed(TEXT.scenery);
  const weather = listNamed(TEXT.weather);
  const sound = visibleSpan(button(page, TEXT.sound));
  const hints = visibleSpan(button(page, /^Podpowiedzi na skoczni/));
  const [a, b, c, d] = await Promise.all([scenery, weather, sound, hints]);
  const selectToSelect = b.top - a.bottom;
  const selectToButton = c.top - b.bottom;
  const buttonToButton = d.top - c.bottom;
  expect(
    Math.abs(selectToSelect - buttonToButton),
    `select to select ${selectToSelect}, button to button ${buttonToButton}`,
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(selectToButton - buttonToButton),
    `select to button ${selectToButton}, button to button ${buttonToButton}`,
  ).toBeLessThanOrEqual(2);

  // The list of languages, first on the screen, keeps the same room to what follows it: the switch of the finger or
  // the tilt on a touch screen, the sensitivity on a desktop.
  const language = await listNamed(UI_TEXT.settings.language);
  const under = await visibleSpan(
    traits.desktop ? settings.locator(".stepper-value").first() : button(page, /^Pochylanie/),
  );
  const languageToNext = under.top - language.bottom;
  expect(
    Math.abs(languageToNext - buttonToButton),
    `language list to the next control ${languageToNext}, button to button ${buttonToButton}`,
  ).toBeLessThanOrEqual(2);

  // The note under "Duch rekordu" explains that switch: it is nearer to it than to the list after it.
  const ghost = await visibleSpan(button(page, /^Duch rekordu/));
  const ghostNote = await visibleSpan(settings.locator(".note").filter({ hasText: "półprzezroczysty duch" }));
  const next = await visibleSpan(
    settings.locator(".settings-select").filter({ hasText: UI_TEXT.settings.distancePrecision }),
  );
  expect(ghostNote.top - ghost.bottom, "note to its switch").toBeLessThan(next.top - ghostNote.bottom);
});

/**
 * Plants a stored save behind a storage of the page's host that answers late: the game's read of it waits until
 * the returned call, which gives back the time of that moment.
 */
async function holdStorage(page: Page, stored: object): Promise<() => Promise<string>> {
  await page.addInitScript(
    ({ key, planted }) => {
      localStorage.setItem(key, planted);
      const released = new Promise((resolve) => addEventListener("release-storage", resolve, { once: true }));
      Object.defineProperty(globalThis, "storage", {
        value: {
          get: async (name: string) => {
            await released;
            return localStorage.getItem(name);
          },
          set: (name: string, value: string) => Promise.resolve(localStorage.setItem(name, value)),
        },
      });
    },
    { key: SAVE_KEY, planted: JSON.stringify({ schemaVersion: 2, records: {}, ...stored }) },
  );
  return () =>
    page.evaluate(() => {
      const at = new Date().toISOString();
      dispatchEvent(new Event("release-storage"));
      return at;
    });
}

test("a setting changed while the stored save is still being read is kept with the rest", async ({ page, traits }) => {
  const release = await holdStorage(page, { settings: { hillHints: false } });
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  const sound = button(page, TEXT.sound);
  await press(sound, traits);
  await expect(sound).toHaveText("Dźwięk: wył.");

  await release();
  await expect(button(page, /^Podpowiedzi na skoczni/)).toHaveText("Podpowiedzi na skoczni: wył.");
  await expect(sound).toHaveText("Dźwięk: wył.");
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { sound: false, hillHints: false } });
});

test("a record jumped while the stored save is still being read keeps the time of the jump", async ({
  page,
  traits,
}) => {
  const release = await holdStorage(page, {});
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);

  const released = await release();
  const recordedAt = async () => {
    const json = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    return parseSave(json).records[BUILT_IN_HILL_ID]?.dateIso;
  };
  await expect.poll(recordedAt).toBeDefined();
  expect(Date.parse((await recordedAt()) ?? "")).toBeLessThan(Date.parse(released));
});

test.describe("on the published address", () => {
  // The address is served from the test's own build, request by request, which a service worker would get round:
  // blocked, and hidden from the page, which otherwise meets a registration that gives nothing.
  test.use({ serviceWorkers: "block" });
  const published = `https://${VISIT_COUNTER.PUBLISHED_HOSTNAME}`;

  const { countVisitsOn: on, countVisitsOff: off } = UI_TEXT.settings;
  /** The published address in a browser that passes for a player's. */
  const standInForPublished = async (page: Page, baseURL: string | undefined) => {
    await page.route(`${published}/**`, async (route) => {
      const url = route
        .request()
        .url()
        .replace(published, baseURL ?? "");
      await route.fulfill({ response: await route.fetch({ url }) });
    });
    // Nothing leaves the machine: Cloudflare's script is stood in for.
    await page.route(VISIT_COUNTER.SCRIPT_URL, (route) =>
      route.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: "" }),
    );
    // The counter skips automated browsers, which say so in these two places.
    await page.addInitScript(() => {
      Reflect.deleteProperty(Navigator.prototype, "serviceWorker");
      Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
      Object.defineProperty(Navigator.prototype, "userAgent", { get: () => "Mozilla/5.0 (a player)" });
    });
  };

  // The switch shows the default (on) until the save is in: the player leaves it the other way than stored.
  for (const { stored, shown } of [
    { stored: true, shown: [off] },
    { stored: false, shown: [off, on] },
  ]) {
    const name = `the visit counter goes by the stored choice (${stored}), not by a switch made while it is read`;
    test(name, async ({ page, traits, baseURL }) => {
      await standInForPublished(page, baseURL);
      const release = await holdStorage(page, { settings: { countVisits: stored } });
      await openMenu(page, `${published}/`);
      await press(button(page, TEXT.settings), traits);
      const counting = button(page, /^Licz moje odwiedziny/);
      for (const label of shown) {
        await press(counting, traits);
        await expect(counting).toHaveText(label);
      }

      await release();
      await expect.poll(() => storedSave(page)).toMatchObject({ settings: { countVisits: !stored } });
      await expect(page.locator("script[data-cf-beacon]")).toHaveCount(stored ? 1 : 0);
    });
  }

  test("no visit is counted after a save that cannot be read, nor later", async ({ page, traits, baseURL }) => {
    await standInForPublished(page, baseURL);
    await page.addInitScript((key) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, "{");
    }, SAVE_KEY);
    await openMenu(page, `${published}/`);
    await press(button(page, TEXT.settings), traits);
    const counting = button(page, /^Licz moje odwiedziny/);
    await expect(counting).toHaveText(off);
    await press(button(page, /^Podpowiedzi/), traits);
    await expect.poll(() => storedSave(page)).toMatchObject({ settings: { countVisits: false } });
    await page.reload();
    await press(button(page, TEXT.settings), traits);
    await expect(counting).toHaveText(off);
    await expect(page.locator("script[data-cf-beacon]")).toHaveCount(0);
  });
});
