import { button, jumpCanvas, list, openJumpControls, openJumpFromStart, press, storedSave, TEXT } from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";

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
  await expect(jumpCanvas(page)).toHaveAccessibleName(/lub R: jeszcze raz.*P: powtórka/);
  await openJumpControls(page, traits);
  await expect(button(page, TEXT.keepLast)).toHaveText("Zachowaj ostatni skok (S)");
  await press(button(page, "Klawisze R, P, S, Z i X w skoku: wł."), traits);
  await expect(button(page, "Klawisze R, P, S, Z i X w skoku: wył.")).toBeVisible();
  await expect(button(page, TEXT.keepLast)).toHaveText("Zachowaj ostatni skok");
  await expect.poll(() => storedSave(page)).toMatchObject({ settings: { letterShortcuts: false } });

  await openJumpFromStart(page, traits);
  await expect(jumpCanvas(page)).not.toHaveAccessibleName(/lub [RZ]|[PS]: /);
  await openJumpControls(page, traits);
  await expect(button(page, "Klawisze R, P, S, Z i X w skoku: wył.")).toBeVisible();
});
