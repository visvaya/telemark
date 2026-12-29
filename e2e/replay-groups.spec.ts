import type { Page } from "@playwright/test";
import {
  backToMenu,
  button,
  openHillList,
  openJump,
  openJumpControls,
  openJumpFromStart,
  openReplays,
  press,
  reloadGame,
  replayRows,
  TEXT,
} from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playCleanJump } from "./support/jump";
import { asSet } from "./support/typeset-text";

/** The button in the heading of a group, which folds it. */
const toggleOf = (page: Page, group: string) =>
  page.getByRole("heading", { level: 2, name: group }).getByRole("button");

/** Opens a group that starts folded or was folded. */
async function openGroup(page: Page, group: string, traits: DeviceTraits): Promise<void> {
  const toggle = toggleOf(page, group);
  if ((await toggle.getAttribute("aria-expanded")) === "false") await press(toggle, traits);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

/** Keeps the last jump by hand, so that the group of the kept ones is there. */
async function keepRecent(page: Page, traits: DeviceTraits): Promise<void> {
  await openGroup(page, "Ostatnie skoki", traits);
  await press(replayRows(page, "Ostatnie skoki").getByRole("button", { name: /^Zachowaj: / }), traits);
}

/** Removes the ticked replays by the whole question screen, after confirming it there. */
async function removeSelected(page: Page, traits: DeviceTraits): Promise<void> {
  await press(page.getByRole("button", { name: "Usuń", exact: true }), traits);
  await expect(page.getByRole("button", { name: "Zostaw", exact: true })).toBeFocused();
  await press(page.getByRole("button", { name: "Usuń", exact: true }), traits);
}

/** Back to the menu and into the replays again, without a reload: what the game remembers stays. */
async function leaveAndReturn(page: Page, traits: DeviceTraits): Promise<void> {
  await backToMenu(page, traits);
  await press(button(page, TEXT.replays), traits);
  await expect(page.getByRole("heading", { name: TEXT.replays })).toBeVisible();
}

test("a group folds from its heading and stays folded after the screen is left; the selection is kept", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);

  // The heading stays a heading of the second level; the button in it names the group and counts its replays.
  const recent = toggleOf(page, "Ostatnie skoki");
  await expect(recent).toHaveText(/^Ostatnie skoki\s+1$/);
  // The last jumps start folded; records and kept ones start open.
  await expect(recent).toHaveAttribute("aria-expanded", "false");
  await expect(toggleOf(page, "Rekordy skoczni")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("region", { name: "Ostatnie skoki" })).toBeVisible();

  await openGroup(page, "Ostatnie skoki", traits);
  await replayRows(page, "Ostatnie skoki").getByRole("checkbox").check();
  await press(recent, traits);
  await expect(recent).toHaveAttribute("aria-expanded", "false");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
  // Folded, the replay is still selected, and "select all" reaches the rows that are not shown.
  await expect(page.getByRole("heading", { level: 2, name: "Zaznaczone: 1" })).toBeVisible();
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect(page.getByRole("heading", { level: 2, name: "Zaznaczone: 2" })).toBeVisible();
  await expect(button(page, "Odznacz wszystkie")).toBeVisible();

  // The other group is open as before, and the folded one stays folded after leaving the screen and coming back.
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(1);
  await leaveAndReturn(page, traits);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "false");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Zaznaczone: 0" })).toBeVisible();

  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(1);

  // Folded again, it is open again at the next visit of the page: the state is not saved.
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await reloadGame(page);
  await press(button(page, TEXT.replays), traits);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "false");
  await expect(toggleOf(page, "Rekordy skoczni")).toHaveAttribute("aria-expanded", "true");
});

test("the focus of a removed row does not go into a folded group, and leaving the question keeps the selection", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await keepRecent(page, traits);
  await expect(replayRows(page, "Zachowane")).toHaveCount(1);
  await openGroup(page, "Ostatnie skoki", traits);

  // Shown: the record, the kept replay, the last jump. With the kept one folded the focus passes over it.
  await press(toggleOf(page, "Zachowane"), traits);
  await replayRows(page, "Rekordy skoczni").getByRole("checkbox").check();
  await press(page.getByRole("button", { name: "Usuń", exact: true }), traits);
  await expect(page.getByRole("button", { name: "Zostaw", exact: true })).toBeFocused();
  await press(page.getByRole("button", { name: "Zostaw", exact: true }), traits);
  // The question is left, the selection stays, and the focus returns to the button that asked.
  await expect(page.getByRole("button", { name: "Usuń", exact: true })).toBeFocused();
  await expect(page.getByRole("heading", { level: 2, name: "Zaznaczone: 1" })).toBeVisible();

  // Removing the selected replay in the group puts the focus on the next row and tells what was done.
  await openGroup(page, "Zachowane", traits);
  await replayRows(page, "Zachowane").getByRole("checkbox").check();
  await page.getByRole("heading", { level: 2, name: "Zaznaczone: 2" }).waitFor();
  await press(toggleOf(page, "Zachowane"), traits);
  await removeSelected(page, traits);
  await expect(page.getByRole("status")).toHaveText(asSet("Usunięto powtórek: 2."));
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(0);
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(1);
});

test("a group that got a replay while it was folded opens, and so shows the replay", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await keepRecent(page, traits);

  // The kept replay goes out to a file; the group is folded, and the replay goes with the selection.
  await replayRows(page, "Zachowane").getByRole("checkbox").check();
  const exported = page.waitForEvent("download");
  await press(button(page, "Eksportuj"), traits);
  const path = await (await exported).path();
  await press(toggleOf(page, "Zachowane"), traits);
  await removeSelected(page, traits);
  await expect(toggleOf(page, "Zachowane")).toHaveCount(0);

  // The group is gone but was left folded. A replay kept again brings it back open, with the replay in it.
  await keepRecent(page, traits);
  await expect(toggleOf(page, "Zachowane")).toHaveAttribute("aria-expanded", "true");
  await expect(replayRows(page, "Zachowane")).toHaveCount(1);
  await expect(page.locator(".framed-note")).toHaveText(asSet("Zachowano."));

  // The kept copy goes, and a file read into the group of the read ones opens it.
  await replayRows(page, "Zachowane").getByRole("checkbox").check();
  await removeSelected(page, traits);
  await expect(toggleOf(page, "Zachowane")).toHaveCount(0);
  const chooser = page.locator('input[type="file"]');
  await chooser.setInputFiles(path);
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
  // Folded and emptied by the selection, filled again by a file, it opens once more.
  await press(toggleOf(page, "Wczytane"), traits);
  await expect(replayRows(page, "Wczytane")).toHaveCount(0);
  await press(button(page, "Zaznacz wszystkie"), traits);
  await removeSelected(page, traits);
  await expect(page.getByText("Jeszcze nic tu nie ma")).toBeVisible();
  await chooser.setInputFiles(path);
  await expect(toggleOf(page, "Wczytane")).toHaveAttribute("aria-expanded", "true");
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
});

test("a jump in training or a new record does not open the groups the player folded", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await press(toggleOf(page, "Rekordy skoczni"), traits);
  await expect(toggleOf(page, "Rekordy skoczni")).toHaveAttribute("aria-expanded", "false");
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "false");
  await backToMenu(page, traits);

  // Another jump on the same hill, then back to the replays without a reload.
  await openHillList(page, traits);
  await openJump(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.toMainMenu), traits);
  await press(button(page, TEXT.replays), traits);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveText(/^Ostatnie skoki\s+2$/);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "false");
  await expect(toggleOf(page, "Rekordy skoczni")).toHaveAttribute("aria-expanded", "false");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
});
