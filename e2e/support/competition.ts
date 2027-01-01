import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import type { HillSpec } from "../../src/hills/hill-spec";
import { OWN_HILL_SPECS } from "../../src/hills/own-hills";
import {
  button,
  fontsReady,
  jumpCanvas,
  keptLines,
  openCompetitionSetup,
  openMenu,
  press,
  reloadGame,
  SAVE_KEY,
  TEXT,
} from "./app";
import { CATALOGS } from "./catalogs";
import { expect, type DeviceTraits } from "./fixtures";
import { centerOf } from "./jump";

const PRESS_LIMIT = 40;

/** The row of the board's table of a competitor, by the name in its row header. */
export const rowOf = (page: Page, name: string) => page.getByRole("row", { name: new RegExp(name) });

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
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii", exact: true })).toBeVisible();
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

/** Presses the action after a jump, as a player goes on, until `target` is on the screen. */
export async function goOnUntil(page: Page, traits: DeviceTraits, target: Locator): Promise<void> {
  for (let attempt = 0; attempt < PRESS_LIMIT && !(await target.isVisible()); attempt++) {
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
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- paces the presses for the game's frame clock; the target is checked before each press
    await page.waitForTimeout(250);
  }
  await expect(target).toBeVisible();
}

/** After a player's jump: presses of the left button, as a player goes on, until the board is back. */
export async function goOnAfterJump(page: Page, traits: DeviceTraits): Promise<void> {
  await goOnUntil(page, traits, page.getByRole("table", { name: /^Wyniki/ }));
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

/**
 * A cup started, taken on by `goOn` and saved to a file; the page then has no competition kept, and the setup screen
 * is open.
 */
export async function openSetupWithCupFile(
  page: Page,
  traits: DeviceTraits,
  goOn = async (): Promise<void> => {},
): Promise<{ board: string; file: { name: string; mimeType: string; buffer: Buffer }; input: Locator }> {
  // The file comes as a download on every device, so the test can take it.
  await page.addInitScript(() => Object.defineProperty(navigator, "canShare", { value: undefined }));
  await openMenu(page);
  await startCpuCup(page, traits);
  const board = await page.locator(".contest-table").innerText();
  await goOn();
  const [download] = await Promise.all([page.waitForEvent("download"), press(button(page, "Zapisz do pliku"), traits)]);
  expect(download.suggestedFilename()).toMatch(/^telemark-zawody_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.json$/);
  const text = await readFile(await download.path());

  await page.evaluate(() => localStorage.clear());
  await reloadGame(page);
  await expect(keptLines(page)).toHaveCount(0);
  await openCompetitionSetup(page, traits);
  const name = download.suggestedFilename();
  const file = { name, mimeType: "application/json", buffer: text };
  return { board, file, input: page.getByLabel("Wczytaj z pliku") };
}

const JA = CATALOGS.ja;

/** Opens a full field of sixteen jumpers in Japanese, up to its board, which the first hand over screen opens. */
export async function openJapaneseFullField(page: Page, traits: DeviceTraits): Promise<void> {
  await page.addInitScript(({ key, save }) => localStorage.setItem(key, save), {
    key: SAVE_KEY,
    save: JSON.stringify({ schemaVersion: 2, records: {}, settings: { language: "ja" } }),
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Telemark" })).toBeVisible();
  await fontsReady(page);
  await press(page.getByRole("button", { name: new RegExp(`^${JA.competition.kinds.individual}`) }), traits);
  await expect(page.getByRole("heading", { name: JA.competition.kinds.individual, exact: true })).toBeVisible();
  for (let slot = 2; slot <= 8; slot += 1) {
    const checkbox = page.getByRole("checkbox", {
      name: JA.competition.takesPart(JA.competition.playerName(slot)),
      exact: true,
    });
    await press(checkbox, traits);
    await expect(checkbox).toBeChecked();
  }
  for (const name of ["Florian Hasenauer", "Tomasz Wierzbicki", "Jonas Kellerhals", "Mikael Sundqvist"]) {
    const checkbox = page.getByRole("checkbox", { name: JA.competition.takesPart(name), exact: true });
    await press(checkbox, traits);
    await expect(checkbox).toBeChecked();
  }
  await press(page.getByRole("button", { name: new RegExp(`^${JA.competition.start}`) }), traits);
  await press(page.getByRole("button", { name: JA.sharedDevice.table, exact: true }), traits);
  await expect(page.getByRole("button", { name: JA.competition.wholeTable })).toBeVisible();
  await press(page.getByRole("button", { name: JA.competition.wholeTable }), traits);
}

/** A name or mark in a table cell that runs past the cell's right or left edge, as drawn. */
export const nameCellProblems = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const problems: string[] = [];
    for (const cell of document.querySelectorAll(".contest-name")) {
      const cellBox = cell.getBoundingClientRect();
      if (cellBox.width <= 0) continue;
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (parent?.closest(".sr-only") !== null) continue;
        if (parent.getClientRects().length === 0 || (node.textContent ?? "").trim() === "") continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (rect.width <= 2) continue;
          if (rect.left < cellBox.left - 1 || rect.right > cellBox.right + 1) {
            problems.push(
              `"${(node.textContent ?? "").trim()}" runs past its column (${Math.round(rect.left)} to ${Math.round(rect.right)} in ${Math.round(cellBox.left)} to ${Math.round(cellBox.right)})`,
            );
            break;
          }
        }
      }
    }
    return problems;
  });

/** Holds the reading of a chosen file until `releaseFileRead` lets it answer, as a slow source would. */
export async function holdFileRead(page: Page): Promise<void> {
  await page.evaluate(() => {
    Blob.prototype.text = function slow(this: Blob) {
      return new Promise<string>((resolve) => {
        Reflect.set(globalThis, "releaseFile", () => resolve(new Response(this).text()));
      });
    };
  });
}

/** Lets a file held by `holdFileRead` finish being read. */
export async function releaseFileRead(page: Page): Promise<void> {
  await page.evaluate(() => {
    const release: unknown = Reflect.get(globalThis, "releaseFile");
    if (typeof release === "function") Reflect.apply(release, undefined, []);
  });
}
