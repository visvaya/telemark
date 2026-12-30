import type { Page } from "@playwright/test";
import { encodeInputs } from "../../src/storage/input-codec";
import { button, fontsReady, openMenu, press, reloadGame, TEXT } from "./app";
import { expect, type DeviceTraits } from "./fixtures";

/**
 * Moves the date of every replay in the browser's store that is not a hill record back by `days`, then loads the
 * game again, so a clean-up by age has something to delete. With `records`, the hill records are moved as well.
 */
export async function ageStoredReplays(page: Page, days: number, { records = false } = {}): Promise<void> {
  const aged = ({ back, withRecords }: { back: number; withRecords: boolean }) =>
    new Promise<number>((resolve, reject) => {
      // The game creates the database with its first write; opening it earlier would leave it without its store.
      void indexedDB.databases().then((known) => {
        if (!known.some((db) => db.name === "telemark-replays")) {
          resolve(0);
          return;
        }
        const open = indexedDB.open("telemark-replays");
        open.addEventListener("error", () => reject(new Error("The database of the replays did not open")));
        open.addEventListener("success", () => {
          const db = open.result;
          const tx = db.transaction("replays", "readwrite");
          const store = tx.objectStore("replays");
          const read = store.get("shelf");
          read.addEventListener("success", () => {
            const record: unknown = read.result;
            const found: unknown = typeof record === "object" && record !== null ? Reflect.get(record, "entries") : [];
            const entries: unknown[] = Array.isArray(found) ? found : [];
            const date = new Date(Date.now() - back * 86_400_000).toISOString();
            let changed = 0;
            const moved = entries.map((entry) => {
              if (typeof entry !== "object" || entry === null) return entry;
              if (!withRecords && Reflect.get(entry, "kind") === "record") return entry;
              changed += 1;
              return { ...entry, dateIso: date };
            });
            if (typeof record === "object" && record !== null) store.put({ ...record, entries: moved }, "shelf");
            tx.addEventListener("complete", () => {
              db.close();
              resolve(changed);
            });
          });
        });
      });
    });
  // The jump is stored a moment after it ends.
  await expect.poll(() => page.evaluate(aged, { back: days, withRecords: records })).toBeGreaterThan(0);
  await reloadGame(page);
}

/** An edit of the stored shelf made as another window would: a record replay moved or replays dropped. */
type ShelfEdit =
  | { kind: "move"; hill: { id: string; name: string; kPointM: number } }
  | { kind: "drop"; drop: readonly string[] | "other-than-records" | "all" };

/** Changes the stored shelf in the page and says how many entries the change touched. */
async function editStoredShelf(page: Page, edit: ShelfEdit): Promise<number> {
  return page.evaluate(
    (change) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("telemark-replays");
        open.addEventListener("error", () => reject(new Error("The database of the replays did not open")));
        open.addEventListener("success", () => {
          const db = open.result;
          const tx = db.transaction("replays", "readwrite");
          const store = tx.objectStore("replays");
          const read = store.get("shelf");
          let changed = 0;
          read.addEventListener("success", () => {
            const shelf: unknown = read.result;
            const found: unknown = typeof shelf === "object" && shelf !== null ? Reflect.get(shelf, "entries") : [];
            const entries: unknown[] = Array.isArray(found) ? found : [];
            const records = entries.filter(
              (e) => typeof e === "object" && e !== null && Reflect.get(e, "kind") === "record",
            );
            let kept: unknown[];
            if (change.kind === "move") {
              kept = entries.map((e) =>
                records.includes(e) && typeof e === "object" ? { ...e, hill: change.hill } : e,
              );
              changed = records.length;
            } else {
              kept = entries.filter((entry) => {
                if (change.drop === "all") return false;
                if (typeof entry !== "object" || entry === null) return true;
                if (change.drop === "other-than-records") return Reflect.get(entry, "kind") === "record";
                return !change.drop.includes(String(Reflect.get(entry, "id")));
              });
            }
            if (typeof shelf === "object" && shelf !== null) store.put({ ...shelf, entries: kept }, "shelf");
          });
          tx.addEventListener("complete", () => {
            db.close();
            resolve(changed);
          });
          tx.addEventListener("error", () => reject(tx.error));
        });
      }),
    edit,
  );
}

/** Gives the replay of the hill record in the browser's store to another hill (with its record), then loads the game again. */
export async function moveRecordReplay(page: Page, hill: { id: string; name: string; kPointM: number }): Promise<void> {
  await expect.poll(() => editStoredShelf(page, { kind: "move", hill })).toBeGreaterThan(0);
  await reloadGame(page);
}

/** One replay of the built-in hill as the shelf stores it; only the list shows it, so its jump need not be a real one. */
const seededReplay = (id: string, kind: string, hoursAgo: number) => ({
  id,
  kind,
  hill: { id: "own-3", name: "Ćwiczebna", kPointM: 90 },
  dateIso: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
  result: { distanceM: 91.5, points: 118.5, fell: false },
  newRecord: false,
  engineRevision: 1,
  replay: { kind: "own", seed: 1, inputs: encodeInputs([]) },
});

/**
 * Puts replays of every group on the shelf in the browser's store, then loads the game again: the replays screen
 * shows the headings of its groups, which it does not on a fresh page.
 */
export async function seedReplayShelf(page: Page): Promise<void> {
  const entries = [
    seededReplay("seed-record", "record", 5),
    seededReplay("seed-kept-1", "kept", 4),
    seededReplay("seed-kept-2", "kept", 3),
    seededReplay("seed-recent", "recent", 2),
    seededReplay("seed-loaded", "loaded", 1),
  ];
  const put = (shelf: unknown[]) =>
    new Promise<void>((resolve, reject) => {
      const open = indexedDB.open("telemark-replays", 1);
      open.addEventListener("upgradeneeded", () => open.result.createObjectStore("replays"));
      open.addEventListener("error", () => reject(new Error("The database of the replays did not open")));
      open.addEventListener("success", () => {
        const db = open.result;
        const tx = db.transaction("replays", "readwrite");
        tx.objectStore("replays").put({ schemaVersion: 1, entries: shelf }, "shelf");
        tx.addEventListener("complete", () => {
          db.close();
          resolve();
        });
      });
    });
  await page.evaluate(put, entries);
  await reloadGame(page);
  await fontsReady(page);
}

/** The replays screen with a seeded shelf: its four groups, all open. */
export async function openSeededReplays(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await seedReplayShelf(page);
  await press(button(page, TEXT.replays), traits);
  const toggles = page.getByRole("heading", { level: 2 }).getByRole("button");
  for (const toggle of await toggles.all()) {
    if ((await toggle.getAttribute("aria-expanded")) === "false") await press(toggle, traits);
  }
  await expect(page.getByRole("heading", { level: 2, name: /^Wczytane/ })).toBeVisible();
}

/** Folds every group of the replays screen. */
export async function foldAllGroups(page: Page, traits: DeviceTraits): Promise<void> {
  const toggles = page.getByRole("heading", { level: 2 }).getByRole("button");
  for (const toggle of await toggles.all()) {
    if ((await toggle.getAttribute("aria-expanded")) === "true") await press(toggle, traits);
  }
  for (const toggle of await toggles.all()) await expect(toggle).toHaveAttribute("aria-expanded", "false");
}

/**
 * The size of a replay file of the original (13 bytes of header, the 1205-byte record and its checksum): a file of
 * this size with no real content is told to be damaged.
 */
export const REPLAY_FILE_BYTES = 1222;

/**
 * Removes replays from the browser's store as another window would: the named ids, every replay that is not a hill
 * record, or all of them. The window that shows the screen is then told it came back into view, which reads the
 * store again.
 */
export async function dropStoredReplays(
  source: Page,
  drop: readonly string[] | "other-than-records" | "all",
  target: Page = source,
): Promise<void> {
  await editStoredShelf(source, { kind: "drop", drop });
  await target.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
