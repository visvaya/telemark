import type { Locator } from "@playwright/test";
import { TEXT, button, list, openMenu, press } from "./support/app";
import { expect, test } from "./support/fixtures";

test("the instructions open with the steering in hand and let the player read the others", async ({ page, traits }) => {
  await openMenu(page);
  await press(button(page, TEXT.howTo), traits);
  await expect(page.getByRole("heading", { name: TEXT.howTo })).toBeVisible();

  const steering = list(page, "Sterowanie");
  const steps = page.locator(".how-to").first();
  await expect(steering.locator("option")).toHaveText([
    "mysz i klawiatura",
    "pola L i P",
    "cały ekran",
    "przechylanie telefonu",
  ]);
  // A touch screen opens on its zones (the test browsers have no motion sensor), a mouse on the keys.
  await expect(steering.locator("option:checked")).toHaveText(traits.touch ? "pola L i P" : "mysz i klawiatura");
  await expect(steps).toContainText(traits.touch ? "pola P" : "F11");

  await steering.selectOption({ label: "cały ekran" });
  await expect(steps).toContainText("drugim kciukiem");
  await expect(steps).not.toContainText("F11");
  await steering.selectOption({ label: "przechylanie telefonu" });
  await expect(steps).toContainText("dwoma kciukami");
  await expect(steps).not.toContainText("F11");
  await steering.selectOption({ label: "mysz i klawiatura" });
  await expect(steps).toContainText("F11");
  await steering.selectOption({ label: "pola L i P" });
  await expect(steps).toContainText("pola P");
});

/** Whether the list has the keyboard focus. */
const hasFocus = (select: Locator): Promise<boolean> => select.evaluate((el) => el === document.activeElement);

test("a touch screen lets go of a list after a choice by touch, which would keep its frame; a mouse keeps it", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await press(button(page, TEXT.howTo), traits);
  const steering = list(page, "Sterowanie");
  await steering.focus();
  await expect(steering).toBeFocused();
  // The press that opens the system's list, then the choice.
  await steering.dispatchEvent("pointerdown", { pointerType: "touch" });
  await steering.selectOption({ label: "przechylanie telefonu" });
  await expect(steering.locator("option:checked")).toHaveText("przechylanie telefonu");
  expect(await hasFocus(steering)).toBe(!traits.touch);
  // A mouse on the same screen, as a phone or a tablet may have one.
  await steering.focus();
  await steering.dispatchEvent("pointerdown", { pointerType: "mouse" });
  await steering.selectOption({ label: "pola L i P" });
  await expect(steering.locator("option:checked")).toHaveText("pola L i P");
  expect(await hasFocus(steering)).toBe(true);
});

test.describe("on a touch screen with a keyboard", () => {
  test.skip(({ traits }) => traits.project !== "android-portrait", "a touch screen in Chromium, with its styled list");

  test("choosing with the keys keeps the focus, one choice after another", async ({ page, traits }) => {
    await openMenu(page);
    await press(button(page, TEXT.howTo), traits);
    const steering = list(page, "Sterowanie");
    await steering.selectOption({ label: "mysz i klawiatura" });
    await steering.focus();
    // An arrow opens the styled list, the next moves to the following entry and Enter chooses it; the next choice must
    // find the focus where it was.
    for (let choice = 0; choice < 2; choice += 1) {
      for (const key of ["ArrowDown", "ArrowDown", "Enter"]) await page.keyboard.press(key);
    }
    await expect(steering.locator("option:checked")).toHaveText("cały ekran");
    expect(await hasFocus(steering)).toBe(true);
    // A choice by touch after that lets go again.
    await steering.dispatchEvent("pointerdown", { pointerType: "touch" });
    await steering.selectOption({ label: "pola L i P" });
    await expect(steering.locator("option:checked")).toHaveText("pola L i P");
    expect(await hasFocus(steering)).toBe(false);
  });
});
