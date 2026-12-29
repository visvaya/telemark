// Opening a jump of the daily challenge, and a jump kept while the network was away, shared by the challenge specs.
import type { Page } from "@playwright/test";
import { CHALLENGE } from "../../src/challenge/challenge-rules";
import { jumpCanvas, openMenu, press } from "./app";
import { serveChallenge } from "./challenge-server";
import { heading, nameField, openChallenge, startButton } from "./challenge-screen";
import { expect, type DeviceTraits } from "./fixtures";
import { playJump } from "./jump";

export const OFFLINE = "Brak połączenia z serwerem. Reszta gry działa bez sieci.";
export const WAITING = "Skok czeka na wysłanie. Serwer przyjmie go przez 15 minut od startu próby.";

export const attemptsLeft = (page: Page, count: number) =>
  page.getByRole("button", {
    name: new RegExp(`^Skacz próba ${CHALLENGE.ATTEMPTS_PER_DAY - count + 1} z ${CHALLENGE.ATTEMPTS_PER_DAY}$`),
  });

/** Opens the jump of an attempt under the name already in the field, and leaves the gate. */
export async function startAttempt(page: Page, traits: DeviceTraits): Promise<void> {
  await press(startButton(page), traits);
  await expect(jumpCanvas(page)).toBeVisible();
}

/** After the result, a press of the jump goes back to the challenge. */
export async function goOn(page: Page, traits: DeviceTraits): Promise<void> {
  const action = page.locator(".touch-pad-left:visible, .after-jump-hints .hint-button.main-action:visible").first();
  await press(traits.touch ? action : jumpCanvas(page), traits);
  await expect(heading(page)).toBeVisible();
}

/** A jump played while the network is away, so that the device keeps it; the server comes back after it. */
export async function keepAJump(page: Page, traits: DeviceTraits) {
  const { net } = await serveChallenge(page);
  await openMenu(page);
  await openChallenge(page, traits);
  await nameField(page).fill("Ala");
  await startAttempt(page, traits);
  net.down = true;
  await playJump(page, traits);
  // The screen sends the jump once more as it opens; with the network back before that, no jump would be left waiting.
  const sentAgain = page.waitForEvent("requestfailed", (request) => request.url().endsWith("/api/challenge/jump"));
  await goOn(page, traits);
  await sentAgain;
  await expect(page.getByText(WAITING, { exact: true })).toBeVisible();
  await expect(page.getByText(OFFLINE, { exact: true })).toBeVisible();
  // The table could not be loaded: the distance measured on the device is shown all the same.
  await expect(page.locator(".challenge-best-distance")).toContainText("\u00a0m");
  net.down = false;
  return net;
}
