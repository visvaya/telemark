import { TEXT, button, list, openMenu, press } from "./support/app";
import { expect, test } from "./support/fixtures";

test("the instructions open with the steering in hand and let the player read the others", async ({ page, traits }) => {
  await openMenu(page);
  await press(button(page, TEXT.howTo), traits);
  await expect(page.getByRole("heading", { name: TEXT.howTo })).toBeVisible();

  const steering = list(page, "Sterowanie");
  const steps = page.locator(".how-to").first();
  await expect(steering.locator("option")).toHaveText(["mysz i klawiatura", "pola L i P", "przechylanie telefonu"]);
  // A touch screen opens on its zones (the test browsers have no motion sensor), a mouse on the keys.
  await expect(steering.locator("option:checked")).toHaveText(traits.touch ? "pola L i P" : "mysz i klawiatura");
  await expect(steps).toContainText(traits.touch ? "pola P" : "F11");

  await steering.selectOption({ label: "przechylanie telefonu" });
  await expect(steps).toContainText("dwoma kciukami");
  await expect(steps).not.toContainText("F11");
  await steering.selectOption({ label: "mysz i klawiatura" });
  await expect(steps).toContainText("F11");
  await steering.selectOption({ label: "pola L i P" });
  await expect(steps).toContainText("pola P");
});

test("a touch screen lets go of a list after a choice, which would keep its frame; a keyboard keeps its place", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await press(button(page, TEXT.howTo), traits);
  const steering = list(page, "Sterowanie");
  await steering.focus();
  await expect(steering).toBeFocused();
  await steering.selectOption({ label: "przechylanie telefonu" });
  await expect(steering.locator("option:checked")).toHaveText("przechylanie telefonu");
  expect(await steering.evaluate((select) => select === document.activeElement)).toBe(!traits.touch);
});
