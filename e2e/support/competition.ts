import type { Locator, Page } from "@playwright/test";
import type { HillSpec } from "../../src/hills/hill-spec";
import { OWN_HILL_SPECS } from "../../src/hills/own-hills";
import { button, jumpCanvas, openCompetitionSetup, press, TEXT } from "./app";
import { expect, type DeviceTraits } from "./fixtures";
import { centerOf } from "./jump";

const PRESS_LIMIT = 40;

/** A box of the setup by the name after the flag (a computer jumper's box is named with the country first). */
export const box = (page: Page, name: string) =>
  page.getByRole("checkbox", { name: new RegExp(`(^| )${name}( startuje)?$`) });

/** A hill's box in the setup, by the hill's name (a flag comes before it). */
export const hillBox = (page: Page, name: string) => box(page, String.raw`${name} K\d+`);

/** Sets the boxes of the setup: which players and which computer jumpers take part, and watching. */
export async function setUp(page: Page, traits: DeviceTraits, on: Readonly<Record<string, boolean>>): Promise<void> {
  for (const [name, checked] of Object.entries(on)) {
    const target = box(page, name);
    if ((await target.isChecked()) !== checked) await press(target, traits);
    await expect(target).toBeChecked({ checked });
  }
}

/** The first two own hills, the ones a cup of two competitions is played on. */
export function twoOwnHills(): [HillSpec, HillSpec] {
  const [first, second] = OWN_HILL_SPECS;
  if (!first || !second) throw new Error("two own hills expected");
  return [first, second];
}

/** The own hill with this id. */
export function ownHill(id: string): HillSpec {
  const hill = OWN_HILL_SPECS.find((spec) => spec.id === id);
  if (hill === undefined) throw new Error(`own hill ${id} expected`);
  return hill;
}

/** Ticks these hills alone, in a setup on the screen. */
export async function chooseHills(page: Page, traits: DeviceTraits, hills: readonly HillSpec[]): Promise<void> {
  await press(button(page, "Wyczyść"), traits);
  for (const hill of hills) await press(hillBox(page, hill.name), traits);
}

/** From a setup of computer jumpers alone to the first board of a cup of the first two own hills. */
async function startCupOfTwoHills(page: Page, traits: DeviceTraits): Promise<void> {
  await chooseHills(page, traits, twoOwnHills());
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("table").first()).toBeVisible();
}

/** Sets up a cup of the first two own hills with the computer jumpers alone, and starts it. */
export async function startCpuCup(page: Page, traits: DeviceTraits): Promise<void> {
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 1": false });
  await startCupOfTwoHills(page, traits);
}

/** Sets up a team cup of the first two own hills with the computer jumpers alone, and starts it. */
export async function startCpuTeamCup(page: Page, traits: DeviceTraits): Promise<void> {
  await openTeamSetup(page, traits);
  await press(page.getByRole("button", { name: /^Drużyna 1/ }), traits);
  await expect(page.getByRole("heading", { name: "Drużyna 1", exact: true, level: 1 })).toBeVisible();
  await page.getByRole("combobox", { name: "Cała drużyna", exact: true }).selectOption("cpu");
  await press(button(page, "Gotowe"), traits);
  await expect(page.getByRole("heading", { name: TEXT.team, exact: true })).toBeVisible();
  await startCupOfTwoHills(page, traits);
}

/** After a player's jump: presses of the left button, as a player goes on, until the board is back. */
export async function goOnAfterJump(page: Page, traits: DeviceTraits): Promise<void> {
  const board = page.getByRole("table").first();
  for (let attempt = 0; attempt < PRESS_LIMIT && !(await board.isVisible()); attempt++) {
    if (traits.touch) {
      const action = page.locator(".touch-pad-left:visible, .after-jump-hints .hint-button.main-action:visible");
      if ((await action.count()) > 0) {
        const at = await centerOf(action.first());
        await page.touchscreen.tap(at.x, at.y);
      } else {
        const middle = await centerOf(jumpCanvas(page));
        await page.touchscreen.tap(middle.x, middle.y);
      }
    } else {
      const middle = await centerOf(jumpCanvas(page));
      await page.mouse.click(middle.x, middle.y);
    }
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- paces the presses for the game's frame clock; the board is checked before each press
    await page.waitForTimeout(250);
  }
  await expect(board).toBeVisible();
}

/** From the menu to the setup of a team competition. */
export async function openTeamSetup(page: Page, traits: DeviceTraits): Promise<void> {
  await press(page.getByRole("button", { name: new RegExp(`^${TEXT.team}`) }), traits);
  const start = page.getByRole("button", { name: /^Rozpocznij/ });
  const fresh = page.getByRole("button", { name: /^Nowe zawody/ });
  await expect(start.or(fresh)).toBeVisible();
  if (await fresh.isVisible()) await press(fresh, traits);
  await expect(start).toBeVisible();
  await expect(page.getByRole("heading", { name: TEXT.team, exact: true })).toBeVisible();
}

/** A team's part of the setup, its box, and the list that controls all four of its jumpers. */
export const teamGroup = (page: Page, team: string) => page.getByRole("group", { name: team, exact: true });
export const teamBox = (page: Page, team: string) => page.getByRole("checkbox", { name: `${team} startuje` });
export const teamCountry = (page: Page, team: string) =>
  teamGroup(page, team).getByRole("combobox", { name: "Kraj", exact: true });

/** Opens the editor of a team from the setup, by the name the setup row shows. */
export async function openTeamEditor(page: Page, traits: DeviceTraits, team: string): Promise<void> {
  await press(page.getByRole("button", { name: new RegExp(`^${team}( |$)`) }), traits);
  await expect(page.getByRole("heading", { name: team, exact: true, level: 1 })).toBeVisible();
}

/** Leaves a team editor by its ready button, back to the setup. */
export async function closeTeamEditor(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, "Gotowe"), traits);
  await expect(page.getByRole("heading", { name: TEXT.team, exact: true })).toBeVisible();
}

/** Opens the editor of a team's first jumper row and returns the member row button. */
export async function openTeamMembers(page: Page, traits: DeviceTraits, _team: string): Promise<void> {
  const row = page.locator(".contest-member-row").first();
  await press(row, traits);
  await expect(row).toHaveAttribute("aria-expanded", "true");
}

/** Whether the last character of each of these names is drawn, inside every box around it that cuts what runs out. */
export const endsDrawn = (names: Locator): Promise<boolean[]> =>
  names.evaluateAll((elements) =>
    elements.map((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let last: Node | null = null;
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if ((node.textContent ?? "").trim() !== "") last = node;
      }
      if (last === null) return false;
      const end = last.textContent?.length ?? 0;
      const range = document.createRange();
      range.setStart(last, end - 1);
      range.setEnd(last, end);
      const drawn = range.getBoundingClientRect().right;
      for (let around = last.parentElement; around !== null; around = around.parentElement) {
        if (getComputedStyle(around).overflowX !== "visible" && drawn > around.getBoundingClientRect().right + 1)
          return false;
      }
      return true;
    }),
  );
