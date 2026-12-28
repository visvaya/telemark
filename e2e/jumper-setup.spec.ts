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
import { box, chooseHills, endsDrawn, setUp, twoOwnHills } from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { layoutProblems } from "./support/layout-audit";

/** The way out of a competition that keeps it. */
const LEAVE_KEPT = "Wyjdź do menu (zawody zostaną zapisane)";

/** The row of the board's table of a competitor, by the name in its row header. */
const rowOf = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(name) });

/** The button that opens the editor of the jumper of this name, and the editor itself. */
const editButton = (page: Page, name: string) => button(page, `Edycja zawodnika: ${name}`);
const editor = (page: Page, name: string) =>
  page.getByRole("group", { name: `Edycja zawodnika: ${name}`, exact: true });
const nameField = (page: Page, name: string) => page.getByRole("textbox", { name: `Imię zawodnika: ${name}` });
const rivalLevel = (page: Page, name: string) => page.getByRole("combobox", { name: `Poziom: ${name}`, exact: true });

test("a jumper's name, country, colours and level are set, kept over a reload and shown in the competition", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(editButton(page, "Gracz 1"), traits);
  await nameField(page, "Gracz 1").fill("Bolek");
  await editor(page, "Bolek").getByRole("combobox", { name: "Kraj" }).selectOption({ label: "Polska" });
  await press(editButton(page, "Aatu Lehtovaara"), traits);
  await nameField(page, "Aatu Lehtovaara").fill("Jan Mucha");
  const rival = editor(page, "Jan Mucha");
  await rival.getByRole("combobox", { name: "Kraj" }).selectOption({ label: "brak" });
  const red = rival.getByRole("radio", { name: "Jan Mucha, Spodnie: czerwony" });
  await press(red.locator("xpath=ancestor::label"), traits);
  await expect(red).toBeChecked();
  await rivalLevel(page, "Jan Mucha").selectOption({ label: "super" });
  expect(await layoutProblems(page), "two editors open").toEqual([]);

  await reloadGame(page);
  await openCompetitionSetup(page, traits);
  await expect(box(page, "Jan Mucha")).toBeChecked();
  await expect(rivalLevel(page, "Jan Mucha")).toHaveValue("4");
  await press(editButton(page, "Jan Mucha"), traits);
  await expect(editor(page, "Jan Mucha").getByRole("combobox", { name: "Kraj" })).toHaveValue("none");
  await expect(red).toBeChecked();
  await press(button(page, "Barwy domyślne: Jan Mucha"), traits);
  await expect(red).not.toBeChecked();
  await expect(editButton(page, "Jan Mucha")).toBeFocused();

  await press(button(page, TEXT.contestStart), traits);
  await expect(rowOf(page, "Bolek")).toBeVisible();
  await expect(rowOf(page, "Jan Mucha")).toBeVisible();
  // The competition under way keeps the names it started with, whatever the setup says afterwards.
  await press(button(page, TEXT.contestAbandon), traits);
  await press(button(page, LEAVE_KEPT), traits);
  await expect(keptLines(page)).toBeVisible();
  await openSetupAcrossKept(page, traits, "individual");
  await press(editButton(page, "Bolek"), traits);
  await nameField(page, "Gracz 1").fill("Zenek");
  await backToMenu(page, traits);
  await press(contestRow(page, "individual"), traits);
  await expect(rowOf(page, "Bolek")).toBeVisible();
  await expect(rowOf(page, "Zenek")).toHaveCount(0);
});

test("the lists of the setup fold, and stay folded while the game is open", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  const players = button(page, "Gracze");
  await expect(players).toHaveAttribute("aria-expanded", "true");
  await press(players, traits);
  await expect(box(page, "Gracz 1")).toHaveCount(0);
  await backToMenu(page, traits);
  await openCompetitionSetup(page, traits);
  await expect(players).toHaveAttribute("aria-expanded", "false");
  await expect(button(page, "Rywale komputerowi")).toHaveAttribute("aria-expanded", "true");
  await expect(box(page, "Aatu Lehtovaara")).toBeVisible();
});

test("a jumper is edited with the keyboard, and the editors hold at 320 px", async ({ page, traits }) => {
  test.skip(!traits.desktop, "a phone has no keyboard, and the narrowest window is a desktop's zoom");
  await page.setViewportSize({ width: 320, height: 640 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await editButton(page, "Gracz 1").press("Enter");
  await expect(editButton(page, "Gracz 1")).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(nameField(page, "Gracz 1")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Bolek Kowalczyk9");
  await expect(box(page, "Bolek Kowalczyk9")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(editor(page, "Bolek Kowalczyk9").getByRole("combobox", { name: "Kraj" })).toBeFocused();
  await editButton(page, "Aatu Lehtovaara").press("Enter");
  await expect(editor(page, "Aatu Lehtovaara")).toBeVisible();
  expect(await layoutProblems(page)).toEqual([]);
});

/** Renames the jumper of this default name in the setup, its box ticked. */
async function rename(page: Page, traits: DeviceTraits, from: string, to: string): Promise<void> {
  await setUp(page, traits, { [from]: true });
  await press(editButton(page, from), traits);
  await nameField(page, from).fill(to);
  await press(editButton(page, to), traits);
}

test("the fields of an open editor keep to its left and right edges on a phone, and at 320 px", async ({
  page,
  traits,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(editButton(page, "Aatu Lehtovaara"), traits);
  const open = editor(page, "Aatu Lehtovaara");
  const fields = open.getByRole("textbox").or(open.getByRole("combobox"));
  const leftEdges = () =>
    fields.evaluateAll((all) => all.map((field) => Math.round(field.getBoundingClientRect().left)));
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const edges = await leftEdges();
    expect(edges, `${width} px`).toHaveLength(2);
    expect(new Set(edges).size, `${width} px: ${edges.join(" and ")}`).toBe(1);
    const past = await open.evaluate((element) => {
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
  await press(button(page, /^Rozpocznij 2\. serię/), traits);
  await press(button(page, "Dalej: klasyfikacja Pucharu"), traits);
  await expect(page.getByRole("table", { name: "Klasyfikacja po 1 z 2 konkursów" })).toBeVisible();
  const shown = page.locator(".contest-who .contest-short").filter({ hasText: /^A\. Now[ai]k$/ });
  await expect(shown).toHaveCount(2);
  await expect(shown.first()).toBeVisible();
  expect(await endsDrawn(shown)).toEqual([true, true]);
});
