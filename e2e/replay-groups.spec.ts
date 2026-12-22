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
import { QUESTION_GONE_MS, REMOVE_OF_A_REPLAY } from "./support/replays";
import { asSet } from "./support/typeset-text";

/** The button in the heading of a group, which folds it. */
const toggleOf = (page: Page, group: string) =>
  page.getByRole("heading", { level: 2, name: group }).getByRole("button");

/** Keeps the last jump by hand, so that the group of the kept ones is there. */
const keepRecent = (page: Page, traits: DeviceTraits) =>
  press(replayRows(page, "Ostatnie skoki").getByRole("button", { name: /^Zachowaj: / }), traits);

/** The row of a group removed, after the second press that confirms it. */
async function removeRowOf(page: Page, group: string, traits: DeviceTraits) {
  const remove = replayRows(page, group).getByRole("button", { name: REMOVE_OF_A_REPLAY });
  await press(remove, traits);
  await press(remove, traits);
}

/** Back to the menu and into the replays again, without a reload: what the game remembers stays. */
async function leaveAndReturn(page: Page, traits: DeviceTraits) {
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
  await expect(recent).toHaveText(/^Ostatnie skoki \(1\)/);
  await expect(recent).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("region", { name: "Ostatnie skoki" })).toBeVisible();

  await replayRows(page, "Ostatnie skoki").getByRole("checkbox").check();
  await press(recent, traits);
  await expect(recent).toHaveAttribute("aria-expanded", "false");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
  // Folded, the replay is still selected, and "select all" reaches the rows that are not shown.
  await expect(button(page, "Usuń zaznaczone (1)")).toBeVisible();
  await press(button(page, "Zaznacz wszystkie"), traits);
  await expect(button(page, "Eksportuj zaznaczone (2)")).toBeVisible();
  await expect(button(page, "Odznacz wszystkie")).toBeVisible();

  // The other group is open as before, and the folded one stays folded after leaving the screen and coming back.
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(1);
  await leaveAndReturn(page, traits);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "false");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
  await expect(button(page, "Eksportuj zaznaczone (0)")).toBeVisible();

  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(1);

  // Folded again, it is open again at the next visit of the page: the state is not saved.
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await reloadGame(page);
  await press(button(page, TEXT.replays), traits);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "true");
});

test("the focus of a removed row does not go into a folded group, and a question asked there goes with the fold", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await keepRecent(page, traits);
  await expect(replayRows(page, "Zachowane")).toHaveCount(1);

  // Shown: the record, the kept replay, the last jump. With the kept one folded the focus passes over it.
  await press(toggleOf(page, "Zachowane"), traits);
  await removeRowOf(page, "Rekordy skoczni", traits);
  await expect(replayRows(page, "Ostatnie skoki").getByRole("checkbox")).toBeFocused();

  // A first press that asks "are you sure" is dropped with its note when the group is folded.
  const remove = replayRows(page, "Ostatnie skoki").getByRole("button", { name: REMOVE_OF_A_REPLAY });
  await press(remove, traits);
  await expect(page.locator(".framed-note")).toHaveCount(1);
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await expect(page.locator(".framed-note")).toHaveCount(0);
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await expect(remove).toHaveText("Usuń", { timeout: QUESTION_GONE_MS });

  // The same when another note has replaced the question's own by then: an export of the selection says it is done.
  await replayRows(page, "Ostatnie skoki").getByRole("checkbox").check();
  await press(remove, traits);
  const exported = page.waitForEvent("download");
  await press(button(page, "Eksportuj zaznaczone (1)"), traits);
  await exported;
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await expect(remove).toHaveText("Usuń", { timeout: QUESTION_GONE_MS });
});

test("folding a group drops the question about removing the selection", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await replayRows(page, "Ostatnie skoki").getByRole("checkbox").check();
  const removeSelected = button(page, /^(Usuń zaznaczone|Na pewno usunąć) /);
  await press(removeSelected, traits);
  await expect(removeSelected).toHaveText(/^Na pewno usunąć /);

  const group = page.getByRole("region", { name: "Ostatnie skoki" });
  const ticked = group.getByText("Zaznaczone: 1", { exact: true });
  await expect(ticked).toHaveCount(0);

  // The second press must not remove rows that are no longer shown.
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  // The folded group still says that the selection takes from it.
  await expect(ticked).toBeVisible();
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAccessibleDescription("Zaznaczone: 1");
  await expect(removeSelected).toHaveText("Usuń zaznaczone (1)", { timeout: QUESTION_GONE_MS });
  await expect(page.locator(".framed-note")).toHaveCount(0);
});

test("a group that got a replay while it was folded opens, and so shows the replay", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await keepRecent(page, traits);

  // The kept replay goes out to a file; the group is folded, and the replay goes with the selection.
  await replayRows(page, "Zachowane").getByRole("checkbox").check();
  const exported = page.waitForEvent("download");
  await press(button(page, "Eksportuj zaznaczone (1)"), traits);
  const path = await (await exported).path();
  await press(toggleOf(page, "Zachowane"), traits);
  const removeSelected = button(page, /^(Usuń zaznaczone|Na pewno usunąć) /);
  await press(removeSelected, traits);
  await press(removeSelected, traits);
  await expect(toggleOf(page, "Zachowane")).toHaveCount(0);

  // The group is gone but was left folded. A replay kept again brings it back open, with the replay in it.
  await keepRecent(page, traits);
  await expect(toggleOf(page, "Zachowane")).toHaveAttribute("aria-expanded", "true");
  await expect(replayRows(page, "Zachowane")).toHaveCount(1);
  await expect(page.locator(".framed-note")).toHaveText(asSet("Zachowano."));

  // The same for a file read into the group of the read ones: folded, emptied by the selection, filled again.
  await removeRowOf(page, "Zachowane", traits);
  const chooser = page.locator('input[type="file"]');
  await chooser.setInputFiles(path);
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
  await press(toggleOf(page, "Wczytane"), traits);
  await expect(replayRows(page, "Wczytane")).toHaveCount(0);
  await press(button(page, "Zaznacz wszystkie"), traits);
  await press(removeSelected, traits);
  await press(removeSelected, traits);
  await expect(page.getByText("Nie ma jeszcze zapisanych powtórek.")).toBeVisible();
  await chooser.setInputFiles(path);
  await expect(toggleOf(page, "Wczytane")).toHaveAttribute("aria-expanded", "true");
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
});

test("a jump in training or a new record does not open the groups the player folded", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await press(toggleOf(page, "Rekordy skoczni"), traits);
  await press(toggleOf(page, "Ostatnie skoki"), traits);
  await backToMenu(page, traits);

  // Another jump on the same hill, then back to the replays without a reload.
  await openHillList(page, traits);
  await openJump(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.toMainMenu), traits);
  await press(button(page, TEXT.replays), traits);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveText(/^Ostatnie skoki \(2\)/);
  await expect(toggleOf(page, "Ostatnie skoki")).toHaveAttribute("aria-expanded", "false");
  await expect(toggleOf(page, "Rekordy skoczni")).toHaveAttribute("aria-expanded", "false");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
});
