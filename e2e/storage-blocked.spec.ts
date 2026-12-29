import { messages as UI_TEXT } from "../src/text/locales/pl";
import { button, openJumpControls, openJumpFromStart, openMenu, press, TEXT } from "./support/app";
import { expect, test } from "./support/fixtures";

/** One desktop and one phone project: the storage is the same code everywhere. */
const PROJECTS = ["desktop-chromium", "android-portrait"];
const NOT_SAVED = "Przeglądarka nie pozwala zapisywać danych: rekordy znikną po zamknięciu strony.";

test.skip(
  ({ traits }) => !PROJECTS.includes(traits.project),
  `blocked storage is checked on ${PROJECTS.join(" and ")}`,
);

// A browser that refuses the page its storage (blocked site data, some private windows): reading the storage
// objects themselves throws. The game has to say so and work for the visit; an error on the way, an unhandled
// rejection included, fails the test like any other page error.
test("with storage refused the game warns, and plays and keeps its settings for the visit", async ({
  page,
  traits,
}) => {
  await page.addInitScript(() => {
    const refuse = () => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    };
    Object.defineProperty(globalThis, "localStorage", { get: refuse });
    Object.defineProperty(globalThis, "indexedDB", { get: refuse });
  });

  await openMenu(page);
  await expect(page.getByText(NOT_SAVED)).toBeVisible();

  // The outfit screen does not say a change is saved when the browser stores nothing.
  await press(button(page, TEXT.outfit), traits);
  await expect(page.getByText(UI_TEXT.outfit.savedNote)).toHaveCount(0);
  const notStored = page.getByText(UI_TEXT.screenBar.notStored);
  await expect(notStored).toHaveCount(1);
  // The outfit screen hides the note on a phone, where only the parts and colours are shown.
  expect(await notStored.isVisible()).toBe(traits.desktop);
  await press(button(page, TEXT.back), traits);
  await expect(page.getByText(NOT_SAVED)).toBeVisible();

  await openJumpFromStart(page, traits);
  await openJumpControls(page, traits);
  const sound = button(page, TEXT.sound);
  await expect(sound).toHaveText("Dźwięk włączony");
  await press(sound, traits);
  await expect(sound).toHaveText("Dźwięk wyłączony");
});
