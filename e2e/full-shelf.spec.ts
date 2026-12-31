import type { Page } from "@playwright/test";
import {
  BUILT_IN_HILL_ID,
  TEXT,
  button,
  jumpCanvas,
  openCompetitionSetup,
  openJumpControls,
  openJumpFromStart,
  openMenu,
  press,
  reloadGame,
} from "./support/app";
import { expect, test } from "./support/fixtures";
import { playCleanJump, playJump } from "./support/jump";
import { asSet } from "./support/typeset-text";
import { dropStoredReplays } from "./support/replays";
import { messages as UI_TEXT } from "../src/text/locales/pl";

/** How many entries of the full shelf are hills' records, which no deletion may choose. */
const SEED_RECORDS = 1800;
const SEED_KEPT = 99;
const SEED_LOADED = 100;
const SEED_RECENT = 20;

/** Puts a shelf over the space for replays in the browser's store, then loads the game again. */
async function seedFullShelf(
  page: Page,
  counts = { records: SEED_RECORDS, kept: SEED_KEPT, loaded: SEED_LOADED, recent: SEED_RECENT },
): Promise<void> {
  await openMenu(page);
  await page.evaluate((sizes) => {
    const dates = "2026-01-01T00:00:00.000Z";
    const make = (index: number, kind: string) => ({
      id: `${kind}-${index}-${"x".repeat(200)}`.slice(0, 200),
      kind,
      hill: {
        id: `hill-${index}-${"y".repeat(200)}`.slice(0, 200),
        name: `Hill ${index} ${"h".repeat(90)}`.slice(0, 100),
        kPointM: 90,
      },
      dateIso: dates,
      result: { distanceM: 90.5, points: 100.5, fell: false },
      newRecord: false,
      engineRevision: 1,
      replay: { kind: "original", rpl: "A".repeat(1700), jumperName: "J".repeat(100) },
    });
    const entries: unknown[] = [];
    let index = 0;
    for (let i = 0; i < sizes.records; i++) entries.push(make(index++, "record"));
    for (let i = 0; i < sizes.kept; i++) entries.push(make(index++, "kept"));
    for (let i = 0; i < sizes.loaded; i++) entries.push(make(index++, "loaded"));
    for (let i = 0; i < sizes.recent; i++) entries.push(make(index++, "recent"));
    return new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("telemark-replays", 1);
      open.addEventListener("upgradeneeded", () => open.result.createObjectStore("replays"));
      open.addEventListener("error", () => reject(open.error));
      open.addEventListener("success", () => {
        const db = open.result;
        const tx = db.transaction("replays", "readwrite");
        tx.objectStore("replays").put({ schemaVersion: 1, entries }, "shelf");
        tx.addEventListener("complete", () => {
          db.close();
          resolve();
        });
        tx.addEventListener("error", () => reject(tx.error));
      });
    });
  }, counts);
  await reloadGame(page);
}

/** Whether the built-in hill's jump is kept by hand in the browser's replays. */
function keptBuiltInJump(page: Page): Promise<boolean> {
  return page.evaluate(
    (hillId) =>
      new Promise<boolean>((resolve, reject) => {
        const open = indexedDB.open("telemark-replays");
        open.addEventListener("error", () => reject(open.error));
        open.addEventListener("success", () => {
          const db = open.result;
          const tx = db.transaction("replays", "readonly");
          const read = tx.objectStore("replays").get("shelf");
          read.addEventListener("success", () => {
            db.close();
            const record: unknown = read.result;
            const list: unknown = typeof record === "object" && record !== null ? Reflect.get(record, "entries") : [];
            const entries: unknown[] = Array.isArray(list) ? list : [];
            resolve(
              entries.some(
                (entry) =>
                  typeof entry === "object" &&
                  entry !== null &&
                  Reflect.get(entry, "kind") === "kept" &&
                  Reflect.get(Reflect.get(entry, "hill") ?? {}, "id") === hillId,
              ),
            );
          });
          read.addEventListener("error", () => reject(read.error));
        });
      }),
    BUILT_IN_HILL_ID,
  );
}

test("a full shelf after a competition jump keeps the game on the jump and says so there", async ({ page, traits }) => {
  await seedFullShelf(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await press(button(page, /^Dalej: skacze Gracz 1/), traits);
  await playJump(page, traits);
  const pause = button(page, TEXT.pause);
  await press((await pause.isVisible()) ? pause : button(page, /^Pauza$/), traits);
  await expect(button(page, TEXT.contestResumeJump)).toBeVisible();
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toHaveCount(0);
  const budgetMessage = UI_TEXT.replays.budgetFull.replaceAll("|", "").replaceAll("~", " ");
  await expect(page.getByText(asSet(budgetMessage))).toBeVisible();
  await expect(jumpCanvas(page)).toBeVisible();
});

test("keeping a jump with a full shelf on training deletes the oldest, keeps it, and back does not ask again", async ({
  page,
  traits,
}) => {
  await seedFullShelf(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toBeVisible();
  const removeOldest = page.getByRole("button", { name: /^Usuń najstarsze/ });
  await press(removeOldest, traits);
  await expect(page.getByRole("button", { name: "Zostaw", exact: true })).toBeFocused();
  // Leaving the question returns the focus to the button that opened it.
  await press(page.getByRole("button", { name: "Zostaw", exact: true }), traits);
  await expect(removeOldest).toBeFocused();
  await press(removeOldest, traits);
  await expect(page.getByRole("button", { name: "Zostaw", exact: true })).toBeFocused();
  await press(page.getByRole("button", { name: "Usuń", exact: true }), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: TEXT.replays, level: 1 })).toBeVisible();
  await expect.poll(() => keptBuiltInJump(page)).toBe(true);
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeVisible();
  await expect(jumpCanvas(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toHaveCount(0);
});

test("back from the full shelf of a finished training jump leaves without starting another jump", async ({
  page,
  traits,
}) => {
  await seedFullShelf(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeVisible();
  await expect(jumpCanvas(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toHaveCount(0);
});

test("when another window makes room while the full shelf is open, the jump can be kept there", async ({
  page,
  context,
  traits,
}) => {
  await seedFullShelf(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toBeVisible();
  const other = await context.newPage();
  await openMenu(other);
  await dropStoredReplays(other, "other-than-records", page);
  const keep = page.getByRole("button", { name: UI_TEXT.replays.keep, exact: true });
  await expect(keep).toBeVisible();
  await press(keep, traits);
  await expect(page.getByRole("heading", { name: TEXT.replays, level: 1 })).toBeVisible();
  await expect.poll(() => keptBuiltInJump(page)).toBe(true);
  await other.close();
});

test("the question about the oldest replays closes when another window removed them", async ({
  page,
  context,
  traits,
}) => {
  await seedFullShelf(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await press(page.getByRole("button", { name: /^Usuń najstarsze/ }), traits);
  const cancel = page.getByRole("button", { name: "Zostaw", exact: true });
  await expect(cancel).toBeVisible();
  const other = await context.newPage();
  await openMenu(other);
  await dropStoredReplays(other, "other-than-records", page);
  await expect(page.getByRole("button", { name: UI_TEXT.replays.keep, exact: true })).toBeVisible();
  await expect(cancel).toHaveCount(0);
  await other.close();
});

test("not saving a jump from a full shelf goes back to the hills list, and back does not open the jump", async ({
  page,
  traits,
}) => {
  await seedFullShelf(page);
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toBeVisible();
  await press(button(page, UI_TEXT.replays.dontSave), traits);
  await expect(page.getByRole("heading", { name: TEXT.hillListTitle })).toBeVisible();
  // The list shows before the game's own step back to it has landed.
  await expect.poll(() => page.evaluate(() => history.state as unknown)).toEqual({ screen: "hills", depth: 1 });
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(jumpCanvas(page)).toHaveCount(0);
});

test("a full shelf where deleting the oldest would not be enough does not offer to delete them", async ({
  page,
  traits,
}) => {
  await seedFullShelf(page, { records: 2000, kept: 1, loaded: 0, recent: 0 });
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByRole("heading", { name: "Nie ma już miejsca" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Usuń najstarsze/ })).toHaveAttribute("aria-disabled", "true");
});
