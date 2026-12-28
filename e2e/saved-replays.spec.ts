import { readFile } from "node:fs/promises";
import type { Locator, Page } from "@playwright/test";
import {
  chooseReplayFile,
  announcement,
  backToMenu,
  button,
  closeJumpControls,
  openJumpControls,
  openJumpFromStart,
  openMenu,
  openReplays,
  press,
  reloadGame,
  replayRows,
  settingSwitch,
  showBuiltInHillDetails,
  storedSave,
  TEXT,
} from "./support/app";
import { encodeInputs } from "../src/storage/input-codec";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { jumpAndGoOnEarly, playCleanJump } from "./support/jump";
import { ageStoredReplays, QUESTION_GONE_MS, REMOVE_OF_A_REPLAY } from "./support/replays";
import { asSet, setPatternSource } from "./support/typeset-text";

/** The landing of a jump followed by an early start of the next one, tried up to three times. */
async function earlyStartLanding(page: Page, traits: DeviceTraits): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const distance = await jumpAndGoOnEarly(page, traits);
    if (distance !== null) return distance;
  }
  return null;
}

// A second press that comes before the screen is drawn again is told what the first one did.
test("a jump asked to be kept twice at once is told as kept already", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) globalThis.dispatchEvent(new KeyboardEvent("keydown", { key: "s", code: "KeyS" }));
  });
  await expect(page.locator(".keep-note")).toHaveText("Ten skok jest już zachowany.");
});

test("a record keeps its replay, a jump can be kept by hand, and both stay after a reload", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  const landed = await playCleanJump(page, traits);

  // Kept by hand once; a second time it is the same jump.
  await openJumpControls(page, traits);
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByText("Ostatni skok jest zachowany")).toBeVisible();
  await press(button(page, TEXT.keepLast), traits);
  await expect(page.getByText("Ten skok jest już zachowany.")).toBeVisible();
  // The note stays while the menu is open: it is read at the player's pace, not after a few seconds.
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- waits past the 5 s the note used to stay
  await page.waitForTimeout(5500);
  await expect(page.getByText("Ten skok jest już zachowany.")).toBeVisible();
  await closeJumpControls(page, traits);
  // Opened again without a new jump, the menu does not bring the old note back.
  await openJumpControls(page, traits);
  await expect(page.getByText("Ten skok jest już zachowany.")).toHaveCount(0);
  await closeJumpControls(page, traits);

  // A reload reads the replays back from the browser's store.
  await reloadGame(page);
  await openReplays(page, traits);
  const distance = landed.distance ?? "";
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(1);
  await expect(replayRows(page, "Rekordy skoczni")).toContainText(`${distance} m`);
  await expect(replayRows(page, "Rekordy skoczni")).toContainText(/\d+,\d\sKB/);
  await expect(replayRows(page, "Zachowane")).toHaveCount(1);

  // The hill list offers the record's replay beside the hill (in the hill's details on a phone).
  await backToMenu(page, traits);
  await press(button(page, TEXT.training), traits);
  await showBuiltInHillDetails(page, traits);
  await press(button(page, "Powtórka rekordu: Ćwiczebna K90"), traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  await openReplays(page, traits);

  // Watched from here, it plays to the same landing.
  await press(replayRows(page, "Zachowane").getByRole("button", { name: "Obejrzyj" }), traits);
  await expect(announcement(page)).toHaveText(/^Powtórka skoku\./);
  await expect(announcement(page)).toContainText(`Lądowanie: ${landed.distance ?? ""} metra`, { timeout: 30_000 });

  // Removed after a second press that confirms it.
  await openReplays(page, traits);
  const remove = replayRows(page, "Zachowane").getByRole("button", { name: REMOVE_OF_A_REPLAY });
  await press(remove, traits);
  await expect(remove).toHaveText("Na pewno usunąć?");
  await expect(remove).toHaveAccessibleName(/^Na pewno usunąć powtórkę .+[?]$/);
  // What a press of a replay's button tells is shown under that replay, framed.
  await expect(replayRows(page, "Zachowane").locator(".framed-note")).toHaveText(
    new RegExp(`^${setPatternSource("Usuniesz, gdy jeszcze raz wybierzesz")}`),
  );
  await press(remove, traits);
  await expect(page.getByRole("region", { name: "Zachowane" })).toHaveCount(0);
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(1);
  // The focus went to the next replay of the list, and the screen said what was done.
  await expect(replayRows(page, "Ostatnie skoki").getByRole("checkbox")).toBeFocused();
  await expect(page.getByRole("status")).toHaveText(asSet("Usunięto powtórek: 1."));
});

test("keeping or removing replays leaves the focus on the list, and a question not answered takes its note away", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  const recent = replayRows(page, "Ostatnie skoki");

  // The button that kept the replay is gone; the focus stays on its row.
  await press(recent.getByRole("button", { name: /^Zachowaj: / }), traits);
  await expect(recent.getByRole("checkbox")).toBeFocused();
  await expect(page.getByRole("status")).toHaveText(asSet("Zachowano."));

  // The question of a first press goes with its note when the selection changes or the count of the clean-up does.
  const remove = recent.getByRole("button", { name: REMOVE_OF_A_REPLAY });
  await press(remove, traits);
  await expect(recent.locator(".framed-note")).toHaveCount(1);
  await recent.getByRole("checkbox").check();
  // Within a moment, not after the 5 s in which the question would lapse on its own.
  await expect(recent.locator(".framed-note")).toHaveCount(0, { timeout: QUESTION_GONE_MS });
  await expect(remove).toHaveText("Usuń");
  const removeOldest = button(page, /^(Usuń najstarsze|Na pewno usunąć [0-9]+ powtór(?:kę|ki|ek)[?])$/);
  await press(removeOldest, traits);
  await expect(removeOldest).toHaveText("Na pewno usunąć 2 powtórki?");
  await expect(page.locator(".framed-note")).toHaveCount(1);
  await page.getByRole("spinbutton", { name: /^Ile najstarszych/ }).fill("5");
  await expect(page.locator(".framed-note")).toHaveCount(0, { timeout: QUESTION_GONE_MS });
  await expect(removeOldest).toHaveText("Usuń najstarsze");

  // The question of a first press goes, with its note, when nobody answers it.
  await press(remove, traits);
  await expect(recent.locator(".framed-note")).toHaveCount(1);
  await expect(recent.locator(".framed-note")).toHaveCount(0, { timeout: 8000 });
  await expect(remove).toHaveText("Usuń");
  await expect(page.getByRole("status")).toHaveText("");

  // Everything removed: the focus goes to the heading of the screen.
  await press(button(page, "Zaznacz wszystkie"), traits);
  const removeSelected = button(page, /^(Usuń zaznaczone|Na pewno usunąć) /);
  await press(removeSelected, traits);
  await press(removeSelected, traits);
  await expect(page.getByText("Nie ma jeszcze zapisanych powtórek.")).toBeVisible();
  await expect(page.getByRole("heading", { name: TEXT.replays })).toBeFocused();
  await expect(page.getByRole("status")).toHaveText(asSet("Usunięto powtórek: 3."));
});

test("a record whose next jump was started before the jumper stopped keeps its replay after a reload", async ({
  page,
  traits,
}) => {
  test.skip(traits.touch, "the next jump is started with the mouse");
  await openJumpFromStart(page, traits);
  const distance = await earlyStartLanding(page, traits);
  expect(distance, "a clean landing followed by an early start of the next jump").not.toBeNull();

  // The jump that set the record was left while its jumper still slid out; its replay is stored all the same.
  await reloadGame(page);
  await openReplays(page, traits);
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(1);
  await expect(replayRows(page, "Rekordy skoczni")).toContainText(`${distance ?? ""} m`);
  await backToMenu(page, traits);
  await press(button(page, TEXT.training), traits);
  await showBuiltInHillDetails(page, traits);
  await expect(button(page, "Powtórka rekordu: Ćwiczebna K90")).toBeVisible();
});

test("the replay screen keeps the last jumps and switches the clean-up on; the settings, the ghost", async ({
  page,
  traits,
}) => {
  await openReplays(page, traits);
  const recent = button(page, /^Zapisuj ostatnie skoki: /);
  await expect(recent).toHaveText("Zapisuj ostatnie skoki: 5");
  // Their names say the value, so they do not claim to be pressed as well.
  await expect(button(page, /^Suwak powtórki: /)).not.toHaveAttribute("aria-pressed");
  // Each of the two terms is explained in a note under its button, which the button names as its description.
  await expect(button(page, /^Suwak powtórki: /)).toHaveAccessibleDescription(/^Suwak pod obrazem powtórki/);
  await press(recent, traits);
  await expect(recent).toHaveText("Zapisuj ostatnie skoki: 10");
  const age = page.getByRole("checkbox", { name: "Usuwaj powtórki starsze niż (dni)" });
  await age.check();
  await expect(page.getByRole("spinbutton", { name: "Usuwaj powtórki starsze niż (dni)" })).toHaveValue("30");
  // The ghost of the record is a setting of the jumps: on from the start, and it can be switched off.
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  await expect(recent).toHaveCount(0);
  const ghost = settingSwitch(page, "Duch rekordu");
  await expect(ghost).toBeChecked();
  await expect(ghost).toHaveAccessibleDescription(/półprzezroczysty duch/);
  await press(ghost, traits);
  await expect(ghost).not.toBeChecked();
  await openReplays(page, traits);
  await expect(recent).toHaveText("Zapisuj ostatnie skoki: 10");
  await expect(age).toBeChecked();
  await openMenu(page);
  await press(button(page, TEXT.settings), traits);
  await expect(settingSwitch(page, "Duch rekordu")).not.toBeChecked();
});

test("replays go out to a file and come back from it, each once", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await expect(replayRows(page, "Rekordy skoczni")).toHaveCount(1);
  // The last jumps are kept from the start: the same jump is there a second time.
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(1);
  // A jump on this game's own hill has no file of the original: the original does not know the hill.
  await expect(page.getByRole("button", { name: /^Eksportuj do pliku DSJ2/ })).toHaveCount(0);
  // The export to files of the original is not offered for now.
  await expect(button(page, /do \.rpl/)).toHaveCount(0);

  // All selected, the button lets go of them all; then all again.
  await press(button(page, "Zaznacz wszystkie"), traits);
  await press(button(page, "Odznacz wszystkie"), traits);
  await expect(button(page, "Eksportuj zaznaczone (0)")).toBeVisible();
  await press(button(page, "Zaznacz wszystkie"), traits);
  const exported = page.waitForEvent("download");
  await press(button(page, "Eksportuj zaznaczone (2)"), traits);
  const download = await exported;
  // Two replays go out as an archive with a file for each, named after the moment of the export to the second.
  expect(download.suggestedFilename()).toMatch(/^telemark-powtorki_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.zip$/);
  const path = await download.path();

  // Read back, the jump goes among the read ones, once; a second time it is there already.
  const chooser = page.locator('input[type="file"]');
  await chooser.setInputFiles(path);
  await expect(page.getByRole("status")).toHaveText(asSet("Wczytano powtórek: 1; już zachowanych: 1."));
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
  await expect(page.locator(".framed-note")).toHaveText(asSet("Wczytano powtórek: 1; już zachowanych: 1."));
  await chooser.setInputFiles(path);
  await expect(page.getByRole("status")).toHaveText(asSet("Wczytano powtórek: 0; już zachowanych: 2."));

  // The selected ones go after a second press.
  await press(button(page, "Zaznacz wszystkie"), traits);
  const removeSelected = button(page, /^(Usuń zaznaczone|Na pewno usunąć) /);
  await press(removeSelected, traits);
  await expect(removeSelected).toHaveText("Na pewno usunąć 3 powtórki?");
  await press(removeSelected, traits);
  await expect(page.getByText("Nie ma jeszcze zapisanych powtórek.")).toBeVisible();
});

const AGE = "Usuwaj powtórki starsze niż (dni)";

/** A jump kept as the last one, ten days old, and the replay screen open on it. */
async function openReplaysWithOldJump(page: Page, traits: DeviceTraits): Promise<Locator> {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await ageStoredReplays(page, 10);
  await openReplays(page, traits);
  const recent = replayRows(page, "Ostatnie skoki");
  await expect(recent).toHaveCount(1);
  return recent;
}

test("a replay that the clean-up would remove at once is not kept, and the screen says so", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await ageStoredReplays(page, 40, { records: true });
  await openReplays(page, traits);
  // The rule removes the aged last jump at once; the hill record, which it never removes, stays.
  await page.getByRole("checkbox", { name: AGE }).check();
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(0);
  const record = replayRows(page, "Rekordy skoczni");
  await press(record.getByRole("button", { name: /^Zachowaj na stałe: / }), traits);
  const note = "Nie zachowano. Zasada usuwania powtórek z ustawień usunęłaby ją od razu.";
  await expect(record.locator(".framed-note")).toHaveText(asSet(note));
  await expect(record.locator(".framed-note")).toHaveClass(/error-frame/);
  await expect(page.getByRole("status")).toHaveText(asSet(note));
  await expect(page.getByRole("region", { name: "Zachowane" })).toHaveCount(0);
  // The copy that was refused is not on the shelf after a reload either.
  await reloadGame(page);
  await expect(page.getByRole("region", { name: "Zachowane" })).toHaveCount(0);
});

/** On the replay screen after one jump: a file with that jump, as one of two months ago. */
async function fileOfAnOldJump(page: Page, traits: DeviceTraits) {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await replayRows(page, "Ostatnie skoki").getByRole("checkbox").check();
  const exported = page.waitForEvent("download");
  await press(button(page, "Eksportuj zaznaczone (1)"), traits);
  const text = await readFile(await (await exported).path(), "utf8");
  // The same replay as a jump of two months ago.
  const twoMonthsAgo = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const buffer = Buffer.from(text.replaceAll(/"dateIso":"[^"]*"/g, `"dateIso":"${twoMonthsAgo}"`));
  return { name: "old.json", mimeType: "application/json", buffer };
}

/** A file of `days` replays, one a day up to yesterday, each large enough that a few fill the smallest size rule. */
function fileOfLargeReplays(name: string, days: number, seed: number) {
  const replays = Array.from({ length: days }, (_day, i) => ({
    id: `${name}-${i}`,
    kind: "kept",
    // A hill the game does not have: such a replay is read without being played through.
    hill: { id: "no-such-hill", name: `${name} ${i}`, kPointM: 90 },
    dateIso: new Date(Date.now() - (days - i) * 86_400_000).toISOString(),
    result: { distanceM: 80 + i, points: 100, fell: false },
    newRecord: false,
    engineRevision: 1,
    replay: {
      kind: "own",
      seed: seed + i,
      inputs: encodeInputs(Array.from({ length: 8000 }, () => ({ left: false, right: false, dy: 1 }))),
    },
  }));
  const text = JSON.stringify({ format: "telemark-replays", formatVersion: 2, replays });
  return { name: `${name}.json`, mimeType: "application/json", buffer: Buffer.from(text) };
}

test("the screen tells of older replays the size rule removed, but not of a copy of the replay just kept", async ({
  page,
  traits,
}) => {
  await openReplays(page, traits);
  const chooser = page.locator('input[type="file"]');
  const size = "Usuwaj najstarsze, gdy powtórki ważą więcej niż (MB)";
  await page.getByRole("checkbox", { name: size }).check();
  await page.getByRole("spinbutton", { name: size }).fill("0.1");
  await page.getByRole("spinbutton", { name: size }).press("Enter");
  // Nine of about 11 kB fit under 100 kB, a tenth does not.
  await chooseReplayFile(page, fileOfLargeReplays("Stara", 9, 1));
  const loaded = replayRows(page, "Wczytane");
  await expect(loaded).toHaveCount(9);

  // The oldest is kept and its copy among the read ones goes: nothing is lost, and the note is on the row that stays.
  await press(loaded.filter({ hasText: "Stara 0" }).getByRole("button", { name: /^Zachowaj/ }), traits);
  const kept = replayRows(page, "Zachowane");
  await expect(kept.locator(".framed-note")).toHaveText(asSet("Zachowano."));
  await expect(kept.getByRole("checkbox")).toBeFocused();
  await expect(loaded).toHaveCount(8);

  // A file of one more takes the place of the oldest, and the screen says so.
  await chooser.focus();
  await chooser.setInputFiles(fileOfLargeReplays("Nowa", 1, 100));
  await expect(page.getByRole("status")).toHaveText(
    asSet("Wczytano powtórek: 1. Zasada usuwania powtórek z ustawień usunęła starsze powtórki: 1."),
  );
});

test("a file slow to read follows the clean-up as it is set when the file arrives", async ({ page, traits }) => {
  const file = await fileOfAnOldJump(page, traits);
  await page.getByRole("checkbox", { name: AGE }).check();
  // The file arrives only when the test lets it, as one from a slow source does.
  await page.evaluate(() => {
    Blob.prototype.arrayBuffer = function slow(this: Blob) {
      return new Promise<ArrayBuffer>((resolve) => {
        Reflect.set(globalThis, "releaseFile", () => resolve(new Response(this).arrayBuffer()));
      });
    };
  });
  await page.locator('input[type="file"]').setInputFiles(file);
  // Left and opened again without loading the page, which would drop the file.
  await backToMenu(page, traits);
  await press(button(page, TEXT.replays), traits);
  await page.getByRole("checkbox", { name: AGE }).uncheck();
  await page.evaluate(() => {
    const release: unknown = Reflect.get(globalThis, "releaseFile");
    if (typeof release === "function") Reflect.apply(release, undefined, []);
  });
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
});

test("a file of old replays is told as left out, not as read, while the clean-up would remove them", async ({
  page,
  traits,
}) => {
  const file = await fileOfAnOldJump(page, traits);
  await page.getByRole("checkbox", { name: AGE }).check();
  await page.locator('input[type="file"]').setInputFiles(file);
  const said = "Wczytano powtórek: 0. Pominięte, bo zasada usuwania powtórek z ustawień usunęłaby je od razu: 1.";
  await expect(page.getByRole("status")).toHaveText(asSet(said));
  await expect(page.locator(".framed-note")).toHaveClass(/error-frame/);
  await expect(page.getByRole("region", { name: "Wczytane" })).toHaveCount(0);
});

const afterTwoFrames = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

test("a clean-up rule takes the number typed in it only when the field is left", async ({ page, traits }) => {
  const stored = (days: number) =>
    expect.poll(async () => JSON.stringify(await storedSave(page))).toContain(`"maxAgeDays":${days}`);
  const recent = await openReplaysWithOldJump(page, traits);
  await page.getByRole("checkbox", { name: AGE }).check();
  await stored(30);
  const field = page.getByRole("spinbutton", { name: AGE });

  // Cleared to type another number, the field stays empty; the 3 on the way to 365 deletes the ten-day-old jump
  // if it is taken at once.
  await field.fill("");
  await expect(field).toHaveValue("");
  await field.fill("3");
  await afterTwoFrames(page);
  await expect(recent).toHaveCount(1);
  await field.fill("365");
  await field.blur();
  await stored(365);
  await expect(recent).toHaveCount(1);
  // Enter keeps the number too: 3 days is what the player asked for, and the jump goes.
  await field.fill("3");
  await field.press("Enter");
  await stored(3);
  await expect(recent).toHaveCount(0);
  // Left empty, the field goes back to the number that is kept.
  await field.fill("");
  await field.blur();
  await expect(field).toHaveValue("3");
  await stored(3);
});

test("switching a clean-up rule off with a number half typed does not apply that number", async ({ page, traits }) => {
  const recent = await openReplaysWithOldJump(page, traits);
  const rule = page.getByRole("checkbox", { name: AGE });
  const field = page.getByRole("spinbutton", { name: AGE });
  await rule.check();
  // By the pointer.
  await field.fill("3");
  await press(rule, traits);
  await expect(rule).not.toBeChecked();
  await afterTwoFrames(page);
  await expect(recent).toHaveCount(1);
  // By the keyboard: back from the field to the box, and the box off.
  await rule.check();
  await expect(field).toHaveValue("30");
  await field.fill("3");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  await expect(rule).not.toBeChecked();
  await afterTwoFrames(page);
  await expect(recent).toHaveCount(1);
});

test("removing the oldest replays asks first, and an empty or zero count removes nothing", async ({ page, traits }) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  const recent = replayRows(page, "Ostatnie skoki");
  await expect(recent).toHaveCount(1);
  const count = page.getByRole("spinbutton", { name: /^Ile najstarszych usunąć/ });
  const removeOldest = button(page, /^(Usuń najstarsze|Na pewno usunąć 1 powtórkę[?])$/);

  // Empty or zero is no count: nothing is asked, nothing goes.
  for (const typed of ["", "0"]) {
    await count.fill(typed);
    await expect(removeOldest).toHaveAttribute("aria-disabled", "true");
    // Playwright does not click what is aria-disabled; the click is sent all the same, as a screen reader's would.
    await removeOldest.dispatchEvent("click");
    await expect(removeOldest).toHaveText("Usuń najstarsze");
  }
  await expect(recent).toHaveCount(1);

  // The first press only asks; the second removes.
  await count.fill("5");
  await press(removeOldest, traits);
  await expect(removeOldest).toHaveText("Na pewno usunąć 1 powtórkę?");
  await expect(recent).toHaveCount(1);
  await press(removeOldest, traits);
  await expect(recent).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText(asSet("Usunięto powtórek: 1."));
});

test("removing the oldest replays asks again when the replays changed between the two presses", async ({
  page,
  traits,
}) => {
  await openJumpFromStart(page, traits);
  await playCleanJump(page, traits);
  await openReplays(page, traits);
  await press(button(page, "Zaznacz wszystkie"), traits);
  const exported = page.waitForEvent("download");
  await press(button(page, "Eksportuj zaznaczone (2)"), traits);
  const path = await (await exported).path();
  const removeOldest = button(page, /^(Usuń najstarsze|Na pewno usunąć [0-9]+ powtór(?:kę|ki|ek)[?])$/);

  await press(removeOldest, traits);
  await expect(removeOldest).toHaveText("Na pewno usunąć 1 powtórkę?");
  // A replay read from a file joins the ones that can be removed: the press that asked was for other replays.
  await page.locator('input[type="file"]').setInputFiles(path);
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
  // Pressed again at once, it asks about the replays there are now and removes none.
  await press(removeOldest, traits);
  await expect(removeOldest).toHaveText("Na pewno usunąć 2 powtórki?");
  await expect(replayRows(page, "Ostatnie skoki")).toHaveCount(1);
  await expect(replayRows(page, "Wczytane")).toHaveCount(1);
});
