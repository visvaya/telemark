import type { Locator } from "@playwright/test";
import { encodeInputs } from "../src/storage/input-codec";
import { replayFileText } from "../src/storage/replay-file";
import { ENGINE_REVISION } from "../src/storage/replay-shelf";
import { TEXT, button, chooseReplayFile, openMenu, press, replayRows } from "./support/app";
import { expect, test } from "./support/fixtures";
import { REPLAY_FILE_BYTES, openSeededReplays } from "./support/replays";
import { asSet, setWithin } from "./support/typeset-text";

// No file of the original game is available to the tests: playing a replay of the original is covered by
// src/ui/original-replay-choice.test.ts, and here only the screen and its refusals.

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
  // The stored replays are read once a broken file is looked at.
  await chooseReplayFile(page, { name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{") });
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

  const file = (name: string, buffer: Buffer) => ({ name, mimeType: "application/octet-stream", buffer });
  const status = page.getByRole("status");

  await chooseReplayFile(page, file("notatki.txt", Buffer.from("To nie jest powtórka.", "utf8")));
  await expect(status).toHaveText(asSet("To nie jest plik powtórki DSJ2 (.rpl) ani plik powtórek tej gry."));
  // Shown framed in red under the button that read the file.
  const note = page.locator(".framed-note");
  await expect(note).toHaveText(asSet("To nie jest plik powtórki DSJ2 (.rpl) ani plik powtórek tej gry."));
  await expect(note).toHaveClass(/error-frame/);

  // The right size, but not what the original writes: the checksum gives it away.
  await page.locator('input[type="file"]').setInputFiles(file("KARPACZ.RPL", Buffer.alloc(REPLAY_FILE_BYTES)));
  await expect(status).toHaveText(asSet("Plik powtórki jest uszkodzony: suma kontrolna się nie zgadza."));

  await press(button(page, TEXT.back), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
});

test("on a computer the actions of the replays start at the left edge of the content", async ({
  page,
  traits,
  viewport,
}) => {
  test.skip((viewport?.width ?? 0) < 768, "the computer layout");
  await openSeededReplays(page, traits);
  const rows = await page.evaluate(() => {
    const screen = document.querySelector(".screen.replays-screen");
    if (!(screen instanceof HTMLElement)) return null;
    const style = getComputedStyle(screen);
    const contentLeft = screen.getBoundingClientRect().left + Number(style.paddingLeft.replace("px", ""));
    const outset = Number(style.getPropertyValue("--row-outset").replace("px", ""));
    const actionRows = Array.from(document.querySelectorAll(".replays-screen .replay-actions .row"));
    const textLefts = actionRows
      .filter((row) => row.tagName === "BUTTON")
      .map((row) => {
        const range = document.createRange();
        range.selectNodeContents(row);
        return range.getBoundingClientRect().left;
      });
    return {
      contentLeft,
      textLefts,
      boxLeft: contentLeft - outset,
      boxLefts: actionRows.map((row) => row.getBoundingClientRect().left),
    };
  });
  expect(rows?.boxLefts.length ?? 0).toBeGreaterThan(0);
  for (const left of rows?.boxLefts ?? []) {
    expect(Math.abs(left - (rows?.boxLeft ?? 0)), "left edge of an action row").toBeLessThanOrEqual(1);
  }
  for (const left of rows?.textLefts ?? []) {
    expect(Math.abs(left - (rows?.contentLeft ?? 0)), "left edge of an action text").toBeLessThanOrEqual(1);
  }
});

/** A control's box, or an error that it is not drawn. */
async function drawnBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error("the control is not drawn");
  return box;
}

test("the clean-up field opens directly under Porządki, and Usuń najstarsze shares the left edge", async ({
  page,
  traits,
}) => {
  await openSeededReplays(page, traits);
  const tidyBox = await drawnBox(button(page, "Porządki"));
  const countBox = await drawnBox(page.getByRole("spinbutton", { name: /^Ile najstarszych usunąć/ }));
  const removeBox = await drawnBox(page.getByRole("button", { name: "Usuń najstarsze", exact: true }));
  const backBox = await drawnBox(button(page, "Wstecz"));
  expect(countBox.y).toBeGreaterThanOrEqual(tidyBox.y + tidyBox.height - 1);
  expect(removeBox.y).toBeGreaterThanOrEqual(countBox.y + countBox.height - 1);
  expect(backBox.y).toBeGreaterThanOrEqual(removeBox.y + removeBox.height - 1);
  const lefts = await page.evaluate(() => {
    const screen = document.querySelector(".screen.replays-screen");
    if (!(screen instanceof HTMLElement)) return null;
    const style = getComputedStyle(screen);
    const contentLeft = screen.getBoundingClientRect().left + Number(style.paddingLeft.replace("px", ""));
    const row = document.querySelector(".replay-remove-oldest .row");
    if (row === null) return null;
    const range = document.createRange();
    range.selectNodeContents(row);
    return { contentLeft, left: range.getBoundingClientRect().left };
  });
  expect(lefts).not.toBeNull();
  expect(Math.abs((lefts?.left ?? 0) - (lefts?.contentLeft ?? 0))).toBeLessThanOrEqual(2);
});
