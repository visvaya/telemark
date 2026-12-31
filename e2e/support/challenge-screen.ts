// What the browser tests of the daily challenge look at on its screen.
import type { Page } from "@playwright/test";
import { button, press, TEXT, unfoldCalendar } from "./app";
import { expect, type DeviceTraits } from "./fixtures";

export const heading = (page: Page) => page.getByRole("heading", { name: TEXT.challenge, level: 1 });
export const nameField = (page: Page) => page.getByRole("textbox", { name: "Imię w tabeli" });
export const rows = (page: Page) => page.getByRole("table", { name: "Tabela dnia" }).locator("tbody tr");
export const calendarDays = (page: Page) => page.getByRole("group", { name: "Kalendarz" }).getByRole("radio");
export const startButton = (page: Page) => page.getByRole("button", { name: /^Skacz/ });
export const said = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

export async function openChallenge(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, TEXT.challenge), traits);
  await expect(heading(page)).toBeVisible();
}

export async function openChallengeCalendar(page: Page, traits: DeviceTraits): Promise<void> {
  await openChallenge(page, traits);
  await unfoldCalendar(page, traits);
}

/** Opens the kept data of the challenge, which starts folded. */
export async function openData(page: Page, traits: DeviceTraits): Promise<void> {
  const fold = button(page, /twoje dane/i);
  if ((await fold.getAttribute("aria-expanded")) === "false") await press(fold, traits);
}
