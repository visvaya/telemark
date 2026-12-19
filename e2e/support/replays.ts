import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Moves the date of every replay in the browser's store that is not a hill record back by `days`, then loads the
 * game again, so a clean-up by age has something to delete. With `records`, the hill records are moved as well.
 */
export async function ageStoredReplays(page: Page, days: number, { records = false } = {}): Promise<void> {
  const aged = ({ back, withRecords }: { back: number; withRecords: boolean }) =>
    new Promise<number>((resolve, reject) => {
      // The game creates the database with its first write; opening it earlier would leave it without its store.
      void indexedDB.databases().then((known) => {
        if (!known.some((db) => db.name === "telemark-replays")) return resolve(0);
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
  await page.reload();
}

/** Gives the replay of the hill record in the browser's store to another hill (with its record), then loads the game again. */
export async function moveRecordReplay(page: Page, hill: { id: string; name: string; kPointM: number }): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        (moved) =>
          new Promise<number>((resolve, reject) => {
            const open = indexedDB.open("telemark-replays");
            open.addEventListener("error", () => reject(new Error("The database of the replays did not open")));
            open.addEventListener("success", () => {
              const db = open.result;
              const tx = db.transaction("replays", "readwrite");
              const store = tx.objectStore("replays");
              const read = store.get("shelf");
              read.addEventListener("success", () => {
                const shelf: unknown = read.result;
                const found: unknown = typeof shelf === "object" && shelf !== null ? Reflect.get(shelf, "entries") : [];
                const entries: unknown[] = Array.isArray(found) ? found : [];
                const records = entries.filter(
                  (e) => typeof e === "object" && e !== null && Reflect.get(e, "kind") === "record",
                );
                const put = entries.map((e) =>
                  records.includes(e) && typeof e === "object" ? { ...e, hill: moved } : e,
                );
                if (typeof shelf === "object" && shelf !== null) store.put({ ...shelf, entries: put }, "shelf");
                tx.addEventListener("complete", () => {
                  db.close();
                  resolve(records.length);
                });
              });
            });
          }),
        hill,
      ),
    )
    .toBeGreaterThan(0);
  await page.reload();
}
