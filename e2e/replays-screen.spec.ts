import type { Page } from "@playwright/test";
import { encodeInputs } from "../src/storage/input-codec";
import { replayFileText } from "../src/storage/replay-file";
import { ENGINE_REVISION } from "../src/storage/replay-shelf";
import { TEXT, button, openMenu, press, replayRows } from "./support/app";
import { expect, test } from "./support/fixtures";
import { asSet, setWithin } from "./support/typeset-text";

// No file of the original game is available to the tests: playing a replay of the original is covered by
// src/ui/original-replay-choice.test.ts, and here only the screen and its refusals.

/** The size of a replay of the original: 13 bytes of header, the 1205-byte record and its checksum. */
const REPLAY_FILE_BYTES = 1222;

/**
 * A file chosen before the stored replays are read is only answered with a request to wait: a broken one is chosen
 * until it is looked at.
 */
async function waitForStoredReplays(page: Page): Promise<void> {
  const broken = { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{") };
  await expect(async () => {
    await page.locator('input[type="file"]').setInputFiles(broken);
    await expect(page.getByRole("status")).toHaveText(
      asSet("To nie jest plik powtórki DSJ2 (.rpl) ani plik powtórek tej gry."),
      { timeout: 1000 },
    );
  }).toPass();
}

// The list on the screen is not yet drawn again when the second file is read: it must be checked against the
// list as it is by then. Both reads are let go at once, so nothing is drawn between them.
test("the same file chosen twice before the list is drawn again is told as already there", async ({ page, traits }) => {
  await openMenu(page);
  await press(button(page, TEXT.replays), traits);
  const entry = {
    id: "kept:1",
    kind: "kept" as const,
    hill: { id: "gone", name: "Nieznana", kPointM: 90 },
    dateIso: "2026-10-14T12:00:00.000Z",
    result: { distanceM: 88.5, points: 101.5, fell: false },
    newRecord: false,
    engineRevision: ENGINE_REVISION,
    replay: { kind: "own" as const, seed: 1, inputs: encodeInputs([{ left: true, right: false, dy: -5 }]) },
  };
  await waitForStoredReplays(page);
  await page.evaluate(
    (text) => {
      const input = document.querySelector('input[type="file"]');
      const bytes = new TextEncoder().encode(text).buffer;
      let release = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      File.prototype.arrayBuffer = () => held.then(() => bytes.slice(0));
      for (let i = 0; i < 2; i++) {
        const files = new DataTransfer();
        files.items.add(new File([text], "powtorka.json"));
        Object.assign(input ?? {}, { files: files.files });
        input?.dispatchEvent(new Event("change", { bubbles: true }));
      }
      release();
    },
    replayFileText([entry], new Date()),
  );

  await expect(page.getByRole("status")).toHaveText(asSet("Wczytano powtórek: 0; już zachowanych: 1."));
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
});

test("the replay screen explains what it needs and refuses a file that is not a sound replay", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await press(button(page, TEXT.replays), traits);
  await expect(page.getByRole("heading", { name: TEXT.replays })).toBeFocused();
  await expect(page).toHaveTitle("Powtórki · Telemark");
  // Without the player's Dsj.exe there are no hills of the original to play a replay on.
  await expect(page.getByText(setWithin("a te pojawią się po wczytaniu plików DSJ2"))).toBeVisible();

  const choose = (name: string, buffer: Buffer) =>
    page.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/octet-stream", buffer });
  const status = page.getByRole("status");

  await choose("notatki.txt", Buffer.from("To nie jest powtórka.", "utf8"));
  await expect(status).toHaveText(asSet("To nie jest plik powtórki DSJ2 (.rpl) ani plik powtórek tej gry."));
  // Shown framed in red under the button that read the file.
  const note = page.locator(".framed-note");
  await expect(note).toHaveText(asSet("To nie jest plik powtórki DSJ2 (.rpl) ani plik powtórek tej gry."));
  await expect(note).toHaveClass(/error-frame/);

  // The right size, but not what the original writes: the checksum gives it away.
  await choose("KARPACZ.RPL", Buffer.alloc(REPLAY_FILE_BYTES));
  await expect(status).toHaveText(asSet("Plik powtórki jest uszkodzony: suma kontrolna się nie zgadza."));

  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});
