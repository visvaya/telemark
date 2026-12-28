import type { Page } from "@playwright/test";
import { ORIGINAL_SOUND_ID } from "../src/audio/original-sound";
import { buildImage, mzExecutable } from "../src/original/test-support/hill-table-image";
import { resourceFile } from "../src/original/test-support/resource-file";
import {
  TEXT,
  builtInHill,
  button,
  chooseReplayFile,
  openCompetitionSetup,
  openHillList,
  openMenu,
  openReplays,
  press,
} from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { openMoreScreen } from "./support/pwa";
import { expect, test } from "./support/fixtures";
import { asSet } from "./support/typeset-text";

const { de, pl } = CATALOGS;

// No file of the original game is available to the tests: stand-ins built as the unit tests build them are used.

const FORGET_FILES = "Usuń z gry zapamiętane pliki DSJ2";
const FORGOTTEN = "Usunięto z gry zapamiętane pliki DSJ2.";
const NOT_A_GAME_FILE = "Wśród wybranych plików nie ma Dsj.exe.";
const UNREADABLE_GAME_FILE = "Nie udało się odczytać plików: to nie są pliki DSJ2 w wersji 2.10P albo są uszkodzone.";

interface GameRecord {
  exe?: number[];
  dat?: number[];
}

/** What the game keeps of the player's files in IndexedDB. */
function storedRecord(page: Page): Promise<GameRecord> {
  return page.evaluate(
    () =>
      new Promise<GameRecord>((resolve, reject) => {
        // The game has opened the database by now, so opening it here does not create it without its store.
        const open = indexedDB.open("telemark");
        open.addEventListener("error", () => reject(new Error("The database of the game files did not open")));
        open.addEventListener("success", () => {
          const db = open.result;
          const read = db.transaction("files", "readonly").objectStore("files").get("game");
          read.addEventListener("error", () => reject(new Error("The stored game files could not be read")));
          read.addEventListener("success", () => {
            const record: unknown = read.result;
            db.close();
            const parts = typeof record === "object" && record !== null ? Object.entries(record) : [];
            resolve(
              Object.fromEntries(
                parts.flatMap(([part, bytes]) => (bytes instanceof Uint8Array ? [[part, [...bytes]]] : [])),
              ),
            );
          });
        });
      }),
  );
}

/** The names of the stored parts. */
const storedGameFiles = async (page: Page): Promise<string[]> => Object.keys(await storedRecord(page));

async function expectRefusal(page: Page, message: string): Promise<void> {
  const status = page.getByRole("status");
  await expect(status).toHaveText(message);
  await expect(status).toHaveClass(/error/);
  expect(await storedGameFiles(page)).toEqual([]);
  await expect(page.getByText(/zapamiętane w tej przeglądarce/)).toHaveCount(0);
}

const CASES = [
  {
    name: "a file that is not the game",
    file: { name: "notatki.txt", mimeType: "text/plain", text: "To nie jest gra." },
    message: NOT_A_GAME_FILE,
  },
  {
    name: "a file named like the game with other content",
    file: { name: "Dsj.exe", mimeType: "application/octet-stream", text: "To nie jest program DOS-a." },
    message: UNREADABLE_GAME_FILE,
  },
];

for (const { name, file, message } of CASES) {
  test(`${name} is refused in Polish and nothing is stored`, async ({ page, traits }) => {
    await openMenu(page);
    await openMoreScreen(page);
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: file.name, mimeType: file.mimeType, buffer: Buffer.from(file.text, "utf8") });
    await expectRefusal(page, message);
    // The chosen file is let go, so choosing the same one again raises a change again.
    await expect(page.locator('input[type="file"]')).toHaveValue("");

    // Nothing comes back when the page is loaded again, and the built-in hill is still there to jump on.
    await openMenu(page);
    expect(await storedGameFiles(page)).toEqual([]);
    await expect(page.getByText(/Skocznie z DSJ2: \d/)).toHaveCount(0);
    await openHillList(page, traits);
    await expect(builtInHill(page)).toBeVisible();
    await expect(page.getByRole("region", { name: "Skocznie z DSJ2" })).toHaveCount(0);
  });
}

test("a file the browser cannot read is told on every screen that reads one", async ({ page, traits }) => {
  // What a file moved away, a missing permission or a cloud file that is not on the device gives.
  await page.addInitScript(() => {
    const unreadable = () => Promise.reject(new DOMException("The file could not be read.", "NotReadableError"));
    for (const name of ["arrayBuffer", "text"]) Object.defineProperty(Blob.prototype, name, { value: unreadable });
  });
  const told = asSet("Nie udało się odczytać wybranego pliku. Można go wybrać jeszcze raz.");
  const file = { name: "Dsj.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") };
  const input = page.locator('input[type="file"]');

  await openMenu(page);
  await openMoreScreen(page);
  await input.setInputFiles(file);
  await expect(page.getByRole("status")).toHaveText(told);
  await expect(page.getByRole("status")).toHaveClass(/error/);

  await openReplays(page, traits);
  await chooseReplayFile(page, { ...file, name: "powtorka.rpl" });
  await expect(page.getByRole("status")).toHaveText(told);
  await expect(page.locator(".framed-note")).toHaveClass(/error-frame/);

  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await page.getByLabel("Wczytaj zawody z pliku").setInputFiles({ ...file, name: "zawody.json" });
  await expect(page.getByText(told)).toBeVisible();
  // The chosen file is let go, so choosing the same one again raises a change again.
  await expect(page.getByLabel("Wczytaj zawody z pliku")).toHaveValue("");
});

/** Stores a record as an earlier visit or another window would have left it, in the game's own schema. */
function storeGameFiles(page: Page, files: GameRecord): Promise<void> {
  return page.evaluate(
    ({ exe, dat }) =>
      new Promise<void>((resolve, reject) => {
        // The game may not have opened its database yet: make the store as the game does, at version 1.
        const open = indexedDB.open("telemark", 1);
        open.addEventListener("upgradeneeded", () => open.result.createObjectStore("files"));
        open.addEventListener("error", () => reject(new Error("The database of the game files did not open")));
        open.addEventListener("success", () => {
          const db = open.result;
          const tx = db.transaction("files", "readwrite");
          const record = {
            schemaVersion: 1,
            ...(exe ? { exe: new Uint8Array(exe) } : {}),
            ...(dat ? { dat: new Uint8Array(dat) } : {}),
          };
          tx.objectStore("files").put(record, "game");
          tx.addEventListener("error", () => reject(new Error("The game files could not be stored")));
          tx.addEventListener("complete", () => {
            db.close();
            resolve();
          });
        });
      }),
    files,
  );
}

test("game files from an earlier visit that cannot be read are dropped, and the menu says so", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  // Bytes that are no game.
  await storeGameFiles(page, { exe: [77, 90, 0, 0, 1, 2, 3] });
  await openMenu(page);
  const status = page.getByRole("status");
  await expect(status).toHaveText(UNREADABLE_GAME_FILE);
  await expect(status).toHaveClass(/error/);
  await expect.poll(() => storedGameFiles(page)).toEqual([]);

  // Said once: it does not come back after the menu has been left.
  await press(button(page, TEXT.replays), traits);
  await press(button(page, "Wstecz"), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect(page.getByText(UNREADABLE_GAME_FILE)).toHaveCount(0);
});

/** The note of the dropped files must not come back with another language once it no longer holds. */
async function expectNoUnreadableNoteInGerman(page: Page): Promise<void> {
  if (!(await page.getByRole("heading", { name: TEXT.menuHeading }).isVisible())) {
    await button(page, TEXT.back).click();
    await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  }
  await page.getByRole("combobox", { name: pl.settings.language, exact: true }).selectOption("de");
  await expect(button(page, de.menu.settings)).toBeVisible();
  await expect(page.getByText(de.gameFiles.unreadable)).toHaveCount(0);
  await expect(page.getByText(UNREADABLE_GAME_FILE)).toHaveCount(0);
}

test("the note of unreadable stored files is gone for good once good files are loaded", async ({ page }) => {
  await openMenu(page);
  await storeGameFiles(page, { exe: [77, 90, 0, 0, 1, 2, 3] });
  await openMenu(page);
  await expect(page.getByRole("status")).toHaveText(UNREADABLE_GAME_FILE);
  await openMoreScreen(page);
  await page.locator('input[type="file"]').setInputFiles(chosenFile("Dsj.exe", standInExe(105)));
  await expect.poll(() => storedGameFiles(page)).toEqual(["exe"]);
  await expect(page.getByText(UNREADABLE_GAME_FILE)).toHaveCount(0);
  await expectNoUnreadableNoteInGerman(page);
});

test("the note of unreadable stored files is gone for good once the files are forgotten", async ({ page, traits }) => {
  await openMenu(page);
  // The sounds stay when the unreadable Dsj.exe goes, so there is something left to forget.
  await storeGameFiles(page, { exe: [77, 90, 0, 0, 1, 2, 3], dat: standInDat(1) });
  await openMenu(page);
  await expect(page.getByRole("status")).toHaveText(UNREADABLE_GAME_FILE);
  await openMoreScreen(page);
  await press(button(page, FORGET_FILES), traits);
  await expect(page.getByRole("status")).toHaveText(FORGOTTEN);
  await expectNoUnreadableNoteInGerman(page);
});

/** A stand-in for Dsj.exe with one hill, and a Dsj.dat with a sample for every sound of the original. */
const standInExe = (k: number) => [...mzExecutable(buildImage([{ k, takeoff: 52.3 }], false))];
const standInDat = (level: number) => [
  ...resourceFile(
    new Map(Object.values(ORIGINAL_SOUND_ID).map((id) => [id, new Uint8Array(32).fill(level)] as const)),
    Math.max(...Object.values(ORIGINAL_SOUND_ID)) + 1,
  ),
];

const chosenFile = (name: string, bytes: number[]) => ({
  name,
  mimeType: "application/octet-stream",
  buffer: Buffer.from(bytes),
});

test("choosing Dsj.exe alone keeps the Dsj.dat another window stored meanwhile", async ({ page }) => {
  await openMenu(page);
  await openMoreScreen(page);
  const input = page.locator('input[type="file"]');
  await input.setInputFiles([chosenFile("Dsj.exe", standInExe(105)), chosenFile("Dsj.dat", standInDat(1))]);
  await expect.poll(() => storedGameFiles(page)).toEqual(["exe", "dat"]);

  await storeGameFiles(page, { exe: standInExe(105), dat: standInDat(2) });
  await input.setInputFiles(chosenFile("Dsj.exe", standInExe(120)));
  await expect.poll(() => storedRecord(page)).toEqual({ exe: standInExe(120), dat: standInDat(2) });
  await expect(page.getByText(/Pliki \(Dsj\.exe, Dsj\.dat\) zapamiętane/)).toBeVisible();
});

test("a Dsj.dat kept without a Dsj.exe is listed by its own name and can be removed", async ({ page, traits }) => {
  await openMenu(page);
  // Bytes that are no game, beside a Dsj.dat of use.
  await storeGameFiles(page, { exe: [77, 90, 0, 0, 1, 2, 3], dat: standInDat(1) });
  await openMenu(page);
  await expect(page.getByRole("status")).toHaveText(UNREADABLE_GAME_FILE);
  await openMoreScreen(page);
  const listed = page.getByText("Pliki (Dsj.dat) zapamiętane w tej przeglądarce.", { exact: true });
  await expect(listed).toBeVisible();

  await press(button(page, FORGET_FILES), traits);
  await expect(listed).toHaveCount(0);
  await expect.poll(() => storedGameFiles(page)).toEqual([]);
});

test("hills of a Dsj.exe another window forgot go once this window takes in a lone Dsj.dat", async ({ page }) => {
  await openMenu(page);
  await openMoreScreen(page);
  const input = page.locator('input[type="file"]');
  await input.setInputFiles([chosenFile("Dsj.exe", standInExe(105)), chosenFile("Dsj.dat", standInDat(1))]);
  await expect(page.getByText(/Skocznie z DSJ2: 1\./)).toBeVisible();

  await storeGameFiles(page, {});
  await input.setInputFiles(chosenFile("Dsj.dat", standInDat(2)));
  await expect(page.getByText("Pliki (Dsj.dat) zapamiętane w tej przeglądarce.", { exact: true })).toBeVisible();
  await expect(page.getByText(/Skocznie z DSJ2: \d/)).toHaveCount(0);
});

/**
 * Keeps a write transaction on the game files open, so what the game asks of them afterwards waits until
 * `release`; `asked` counts those askings.
 */
const holdGameFiles = (page: Page) =>
  page.evaluateHandle(
    () =>
      new Promise<{ asked: number; release: () => void }>((resolve, reject) => {
        const open = indexedDB.open("telemark");
        open.addEventListener("error", () => reject(new Error("The database of the game files did not open")));
        open.addEventListener("success", () => {
          const db = open.result;
          const files = db.transaction("files", "readwrite").objectStore("files");
          let held = true;
          const keep = () => {
            if (held) files.get("game").addEventListener("success", keep);
          };
          keep();
          const hold = {
            asked: 0,
            release: () => {
              held = false;
              db.close();
            },
          };
          const openAsGame = indexedDB.open.bind(indexedDB);
          indexedDB.open = (name, version) => {
            hold.asked += 1;
            return openAsGame(name, version);
          };
          resolve(hold);
        });
      }),
  );

test("files removed while newly chosen ones are still being read do not come back", async ({ page, traits }) => {
  await openMenu(page);
  await openMoreScreen(page);
  const input = page.locator('input[type="file"]');
  await input.setInputFiles([chosenFile("Dsj.exe", standInExe(105)), chosenFile("Dsj.dat", standInDat(1))]);
  await expect.poll(() => storedGameFiles(page)).toEqual(["exe", "dat"]);

  const held = await holdGameFiles(page);
  await input.setInputFiles(chosenFile("Dsj.dat", standInDat(2)));
  await expect.poll(() => held.evaluate(({ asked }) => asked)).toBeGreaterThan(0);
  await press(button(page, FORGET_FILES), traits);
  await held.evaluate(({ release }) => release());

  // oxlint-disable-next-line playwright/no-wait-for-timeout -- the point is that nothing comes back in this time
  await page.waitForTimeout(500);
  await expect(page.getByRole("status")).toHaveText(FORGOTTEN);
  await expect(page.getByText(/zapamiętane w tej przeglądarce/)).toHaveCount(0);
  expect(await storedGameFiles(page)).toEqual([]);
});

test("a removal the browser refuses is told rather than claimed", async ({ page, traits }) => {
  await openMenu(page);
  await openMoreScreen(page);
  await page.locator('input[type="file"]').setInputFiles(chosenFile("Dsj.exe", standInExe(105)));
  await expect.poll(() => storedGameFiles(page)).toEqual(["exe"]);

  await page.evaluate(() => {
    IDBObjectStore.prototype.delete = () => {
      throw new DOMException("The record could not be removed.", "UnknownError");
    };
  });
  await press(button(page, FORGET_FILES), traits);
  const status = page.getByRole("status");
  await expect(status).toHaveText(
    "Przeglądarka nie usunęła zapamiętanych plików DSJ2. Po ponownym wczytaniu gry można spróbować jeszcze raz.",
  );
  await expect(status).toHaveClass(/error/);
});
