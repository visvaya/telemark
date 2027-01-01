import type { Page } from "@playwright/test";
import {
  backToMenu,
  button,
  contestRow,
  keptLines,
  openCompetitionSetup,
  openMenu,
  openSetupAcrossKept,
  press,
  reloadGame,
  TEXT,
} from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { box, chooseHills, endsDrawn, setUp, twoOwnHills } from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { layoutProblems } from "./support/layout-audit";

/** The way out of a competition that keeps it. */
const LEAVE_KEPT = /^Wyjdź zawody/;

/** The row of the board's table of a competitor, by the name in its row header. */
const rowOf = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(name) });

/** The row of the setup that opens the editor of this jumper. */
const editRow = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}( |$)`) });
const nameField = (page: Page) => page.getByRole("textbox", { name: "Nazwisko" });
const country = (page: Page) => page.getByRole("combobox", { name: "Kraj", exact: true });
const done = (page: Page, traits: DeviceTraits) => press(button(page, "Gotowe"), traits);

test("a jumper's name, country, colours and level are set, kept over a reload and shown in the competition", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(editRow(page, "Gracz 1"), traits);
  await expect(page.getByRole("heading", { name: "Gracz 1", level: 1 })).toBeVisible();
  await nameField(page).fill("Bolek");
  await country(page).selectOption({ label: "Polska" });
  await done(page, traits);
  await expect(page.locator("#setup-player-0")).toBeFocused();
  // A country chosen for a jumper shows its flag in the row of the setup.
  const playerRow = page.locator(".contest-entry").filter({ has: page.locator("#setup-player-0") });
  await expect(playerRow.locator('.flag-icon[aria-label="Polska"]')).toHaveCount(1);

  await press(editRow(page, "Aatu Lehtovaara"), traits);
  await expect(page.getByRole("heading", { name: "Rywal", level: 1 })).toBeVisible();
  await nameField(page).fill("Jan Mucha");
  await country(page).selectOption({ label: "brak" });
  await page.getByRole("radio", { name: "super", exact: true }).check();
  await press(button(page, "Zmień strój"), traits);
  await expect(page.getByRole("heading", { name: "Strój", level: 1 })).toBeVisible();
  const red = page.getByRole("radio", { name: "Jan Mucha, Spodnie: czerwony" });
  await press(red.locator("xpath=ancestor::label"), traits);
  await expect(red).toBeChecked();
  expect(await layoutProblems(page), "outfit editor").toEqual([]);
  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: "Rywal", level: 1 })).toBeVisible();
  await expect(button(page, "Zmień strój")).toBeFocused();
  await done(page, traits);
  await expect(page.locator("#setup-rival-0")).toBeFocused();
  const rivalRow = page.locator(".contest-entry").filter({ has: page.locator("#setup-rival-0") });
  await expect(rivalRow.locator(".flag-icon")).toHaveCount(0);
  await expect(
    page
      .locator(".contest-entry")
      .filter({ has: page.locator("#setup-rival-1") })
      .locator(".flag-icon"),
  ).toHaveCount(1);

  await reloadGame(page);
  await openCompetitionSetup(page, traits);
  await expect(box(page, "Jan Mucha")).toBeChecked();
  await press(editRow(page, "Jan Mucha"), traits);
  await expect(country(page)).toHaveValue("none");
  await expect(page.getByRole("radio", { name: "super", exact: true })).toBeChecked();
  await press(button(page, "Zmień strój"), traits);
  await expect(red).toBeChecked();
  await press(button(page, "Barwy domyślne: Jan Mucha"), traits);
  await expect(red).not.toBeChecked();
  await press(button(page, TEXT.back), traits);
  await done(page, traits);
  await expect(page.locator("#setup-rival-0")).toBeFocused();

  await press(button(page, TEXT.contestStart), traits);
  await expect(rowOf(page, "Bolek")).toBeVisible();
  await expect(rowOf(page, "Jan Mucha")).toBeVisible();
  // The competition under way keeps the names it started with, whatever the setup says afterwards.
  await press(button(page, TEXT.contestAbandon), traits);
  await press(page.getByRole("button", { name: LEAVE_KEPT }), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "individual");
  await press(editRow(page, "Bolek"), traits);
  await nameField(page).fill("Zenek");
  await done(page, traits);
  await backToMenu(page, traits);
  await press(contestRow(page, "individual"), traits);
  await press(page.getByRole("button", { name: /^Wznów/ }), traits);
  await expect(rowOf(page, "Bolek")).toBeVisible();
  await expect(rowOf(page, "Zenek")).toHaveCount(0);
});

test("the lists of the setup fold, and stay folded while the game is open", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const players = page.getByRole("button", { name: /^Gracze/ });
  await expect(players).toHaveAttribute("aria-expanded", "true");
  await press(players, traits);
  await expect(box(page, "Gracz 1")).toHaveCount(0);
  await backToMenu(page, traits);
  await openCompetitionSetup(page, traits);
  await expect(page.getByRole("button", { name: /^Gracze/ })).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: /^Rywale/ })).toHaveAttribute("aria-expanded", "true");
  await expect(box(page, "Aatu Lehtovaara")).toBeVisible();
});

test("a jumper is edited with the keyboard, and the editor holds at 320 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no keyboard, and the narrowest window is a desktop's zoom");
  await page.setViewportSize({ width: 320, height: 640 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await page.locator("#setup-player-0").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Gracz 1", level: 1 })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(nameField(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Bolek Kowalczyk9");
  await expect(page.getByRole("heading", { name: "Bolek Kowalczyk9", level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(country(page)).toBeFocused();
  expect(await layoutProblems(page)).toEqual([]);
});

/** Renames the jumper of this default name in the setup, its box ticked. */
async function rename(page: Page, traits: DeviceTraits, from: string, to: string): Promise<void> {
  await setUp(page, traits, { [from]: true });
  await press(editRow(page, from), traits);
  await nameField(page).fill(to);
  await done(page, traits);
}

test("the fields of an editor keep to its left and right edges on a phone, and at 320 px", async ({ page, traits }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(editRow(page, "Aatu Lehtovaara"), traits);
  const fields = page.getByRole("textbox").or(page.getByRole("combobox"));
  const leftEdges = () =>
    fields.evaluateAll((all) => all.map((field) => Math.round(field.getBoundingClientRect().left)));
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const edges = await leftEdges();
    expect(edges, `${width} px`).toHaveLength(2);
    const past = await page.locator(".contest-edit").evaluate((element) => {
      const right = element.getBoundingClientRect().right;
      return [...element.querySelectorAll("input, select, canvas")].filter(
        (part) => part.getBoundingClientRect().right > right + 1,
      ).length;
    });
    expect(past, `${width} px: parts past the right edge of the editor`).toBe(0);
    expect(await layoutProblems(page), `${width} px`).toEqual([]);
  }
});

test("the board keeps the numbers names end with on a phone", async ({ page, traits }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await rename(page, traits, "Gracz 1", "Zawodniczka 1");
  await rename(page, traits, "Gracz 2", "Zawodniczka 10");
  await press(button(page, TEXT.contestStart), traits);
  // Two players share the phone, so their board is one button away from the screen that hands it over.
  await press(button(page, CATALOGS.pl.sharedDevice.table), traits);
  const names = page.locator(".contest-who").filter({ hasText: /^Zawodniczka (1|10)$/ });
  await expect(names).toHaveCount(2);
  expect(await endsDrawn(names)).toEqual([true, true]);
});

test("the cup standings tell long names apart as the board does, on a phone", async ({ page, traits }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 1": false });
  await rename(page, traits, "Aatu Lehtovaara", "Aleksander Nowak");
  await rename(page, traits, "Kenji Morioka", "Aleksander Nowik");
  await chooseHills(page, traits, twoOwnHills());
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, "Następna seria"), traits);
  await press(button(page, "Klasyfikacja"), traits);
  await expect(page.getByRole("table", { name: "Klasyfikacja Pucharu" })).toBeVisible();
  const shown = page.locator(".contest-who").filter({ hasText: /^Aleksander Now(ak|ik)$/ });
  await expect(shown).toHaveCount(2);
  await expect(shown.first()).toBeVisible();
  expect(await endsDrawn(shown)).toEqual([true, true]);
});
