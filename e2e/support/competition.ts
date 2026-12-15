import type { Page } from "@playwright/test";
import type { HillSpec } from "../../src/hills/hill-spec";
import { OWN_HILL_SPECS } from "../../src/hills/own-hills";
import { button, openCompetitionSetup, press, TEXT } from "./app";
import { expect, type DeviceTraits } from "./fixtures";

/** A box of the setup by the name after the flag (a computer jumper's box is named with the country first). */
export const box = (page: Page, name: string) => page.getByRole("checkbox", { name: new RegExp(`(^| )${name}$`) });

/** A hill's box in the setup, by the hill's name (a flag comes before it). */
export const hillBox = (page: Page, name: string) =>
  page.getByRole("checkbox", { name: new RegExp(String.raw`(^| )${name} K\d+$`) });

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

/** Sets up a cup of the first two own hills with the computer jumpers alone, and starts it. */
export async function startCpuCup(page: Page, traits: DeviceTraits): Promise<void> {
  const [first, second] = twoOwnHills();
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 1": false });
  await press(button(page, "Wyczyść"), traits);
  await press(hillBox(page, first.name), traits);
  await press(hillBox(page, second.name), traits);
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.getByRole("table", { name: "Wyniki po 1. serii" })).toBeVisible();
}
