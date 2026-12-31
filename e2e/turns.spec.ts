import type { BrowserContext, Locator, Page } from "@playwright/test";
import {
  button,
  contestRow,
  holdEnterInto,
  jumpCanvas,
  keptLines,
  openCompetitionSetup,
  openMenu,
  openSetupAcrossKept,
  press,
  reloadGame,
  SAVE_KEY,
  storedSave,
  TEXT,
} from "./support/app";
import { OWN_HILLS } from "../src/game/hill-choice";
import { CATALOGS } from "./support/catalogs";
import { box, goOnUntil, rowOf } from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playJump } from "./support/jump";
import { currentTurnsName, keepTurnsContest, openMultiplayer, turnsContest } from "./support/turns";

const pl = CATALOGS.pl;
const TURN = pl.turns;

const startButton = (page: Page) => page.locator("#turns-start");

/** Presses Skacz on the hand over screen, jumps, and goes on until `next` is on the screen. */
async function jumpFromTurn(page: Page, traits: DeviceTraits, next: Locator): Promise<void> {
  await press(page.getByRole("button", { name: TURN.jump, exact: true }), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  await goOnUntil(page, traits, next);
}

/** Opens the setup of turns from the menu, where there is no kept game of turns. */
async function openFreshTurnsSetup(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
}

/** From a kept game between the rounds to the result, through the second round's two jumps. */
async function playSecondRoundToResult(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("between"));
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  await expect(page.getByRole("table", { name: pl.competition.afterRound(1) })).toBeVisible();
  await press(page.getByRole("button", { name: pl.competition.nextRound, exact: true }), traits);
  await jumpFromTurn(page, traits, page.locator(".turns-current"));
  await jumpFromTurn(page, traits, page.locator(".turns-result"));
}

const contestOfSave = (save: unknown): unknown => {
  if (typeof save !== "object" || save === null) return null;
  const contest: unknown = Reflect.get(save, "contest");
  return contest;
};

/** Keeps an ordinary competition through the leaving question and ends in the main menu. */
async function keepOrdinary(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await press(button(page, TEXT.contestStart), traits);
  await expect(page.locator(".contest-table")).toBeVisible();
  await press(button(page, TEXT.contestAbandon), traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.abandonLeave}`) }), traits);
  await expect(keptLines(page)).toHaveCount(1);
}

/** Opens turns over a kept game and its replace question. */
async function askToReplaceFromTurns(page: Page, traits: DeviceTraits): Promise<void> {
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  await press(startButton(page), traits);
  await expect(page.getByRole("heading", { name: pl.competition.replaceTitle, level: 2 })).toBeVisible();
}

async function keepOrdinaryAndAskToReplace(page: Page, traits: DeviceTraits): Promise<void> {
  await keepOrdinary(page, traits);
  await askToReplaceFromTurns(page, traits);
}

/** Puts the kept game on a hill of the original, which this device has not loaded, so it cannot be resumed. */
async function moveKeptGameToMissingHill(page: Page): Promise<void> {
  await page.evaluate(
    ({ key, hills }) => {
      const stored = String(localStorage.getItem(key));
      localStorage.setItem(
        key,
        hills.reduce((now, id) => now.replaceAll(`"${id}"`, '"dsj-2"'), stored),
      );
    },
    { key: SAVE_KEY, hills: OWN_HILLS.map((hill) => hill.id) },
  );
  await reloadGame(page);
}

/** Goes back to the kept game from the question of turns and asks its resume screen for a new one. */
async function newGameInsteadOfTheKept(page: Page, traits: DeviceTraits): Promise<void> {
  await askToReplaceFromTurns(page, traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.replaceNo}`) }), traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.newCompetition}`) }), traits);
}

test("two people play two rounds, see the result and rematch with a changed name", async ({ page, traits }) => {
  test.slow();
  await openMenu(page);
  await openMultiplayer(page, traits);
  await expect(page.getByRole("heading", { name: pl.rooms.mode.turnsTitle, level: 2 })).toBeVisible();
  await expect(page.getByText(pl.rooms.mode.turnsIntro)).toBeVisible();
  await expect(page.getByRole("heading", { name: pl.rooms.mode.subtitle, level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: pl.rooms.mode.list, exact: true })).toBeVisible();
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: pl.menu.multiplayer, level: 1 })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(8);
  await expect(box(page, "Gracz 1")).toBeChecked();
  await expect(box(page, "Gracz 2")).toBeChecked();
  await expect(box(page, "Gracz 3")).not.toBeChecked();
  await expect(page.locator(".turns-plain-row").filter({ hasText: TURN.rounds })).toContainText("2");
  await expect(page.locator(".turns-plain-row").filter({ hasText: pl.competition.cpus })).toContainText(TURN.noRivals);
  await expect(page.getByRole("combobox", { name: pl.hills.columnHill })).toHaveValue("own-3");
  // One player ticked: the button is off and the reason is linked to it.
  await press(box(page, "Gracz 2"), traits);
  await expect(startButton(page)).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText(TURN.needTwo, { exact: true })).toBeVisible();
  await expect(startButton(page)).toHaveAccessibleDescription(TURN.needTwo);
  await press(box(page, "Gracz 2"), traits);
  await expect(startButton(page)).not.toHaveAttribute("aria-disabled", "true");

  await press(startButton(page), traits);
  const turn = page.locator(".turns-current");
  await expect(turn).toBeVisible();
  await expect(page.getByText(TURN.nowJumps, { exact: true })).toBeVisible();
  await expect(page.locator(".screen-bar-name")).toHaveText(traits.touch ? TURN.handOverPhone : TURN.handOverSeat);
  const first = await currentTurnsName(page);
  expect(first).toMatch(/^Gracz [12]$/);
  await expect(page.locator(".screen-bar-value")).toHaveText(first);
  await jumpFromTurn(page, traits, turn);
  const second = await currentTurnsName(page);
  expect(second).toMatch(/^Gracz [12]$/);
  expect(second).not.toBe(first);
  await jumpFromTurn(page, traits, page.getByRole("table", { name: pl.competition.afterRound(1) }));
  await expect(rowOf(page, "Gracz 1")).toBeVisible();
  await expect(rowOf(page, "Gracz 2")).toBeVisible();
  await expect(page.locator(".contest-player")).toHaveCount(0);
  const nextRound = page.getByRole("button", { name: pl.competition.nextRound, exact: true });
  await expect(nextRound).toBeFocused();
  await press(nextRound, traits);
  await expect(turn).toBeVisible();
  await expect(page.getByText(`${pl.competition.round(2)}${pl.punctuation.list}${TURN.jumpOf(1, 2)}`)).toBeVisible();
  await expect(page.locator(".turns-facts")).toContainText(pl.competition.columns.jump(1));
  const secondRoundFirst = await currentTurnsName(page);
  await jumpFromTurn(page, traits, turn);
  expect(await currentTurnsName(page)).not.toBe(secondRoundFirst);
  await expect(page.getByText(`${pl.competition.round(2)}${pl.punctuation.list}${TURN.jumpOf(2, 2)}`)).toBeVisible();
  await jumpFromTurn(page, traits, page.locator(".turns-result"));
  await expect(page.getByText(TURN.finalNote, { exact: true })).toBeVisible();
  await expect(page.getByText(pl.screenBar.winner, { exact: true })).toBeVisible();
  await expect(page.locator(".turns-winner")).toHaveText(/Gracz [12]/);
  await expect(page.locator(".turns-result-table tbody .contest-row")).toHaveCount(2);
  for (const name of ["Gracz 1", "Gracz 2"]) {
    const row = rowOf(page, name);
    await expect(row).toBeVisible();
    await expect(row.locator(".contest-jump")).toHaveCount(2);
    await expect(row.locator(".contest-total")).not.toHaveText("-");
  }
  await expect(page.locator(".turns-result-table .contest-player")).toHaveCount(0);
  await expect(page.locator(".turns-result-table .contest-arrow")).toHaveCount(0);
  await expect(page.locator(".screen-bar-name")).toHaveText(TURN.longest);
  await expect(page.locator(".screen-bar-value")).not.toBeEmpty();
  for (const label of [TURN.rematch, TURN.changePlayers, pl.jumpScreen.changeHill, pl.jumpScreen.exit]) {
    await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  }

  // Change hill opens the setup with the focus on the hill, and back returns to the result.
  await press(page.getByRole("button", { name: pl.jumpScreen.changeHill, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  await expect(page.getByRole("combobox", { name: pl.hills.columnHill })).toBeFocused();
  await press(page.getByRole("button", { name: pl.back, exact: true }), traits);
  await expect(page.getByText(TURN.finalNote, { exact: true })).toBeVisible();
  // Change players opens the setup with the focus on the players; edit a name and come back.
  await press(page.getByRole("button", { name: TURN.changePlayers, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  await expect(page.locator(".turns-players .fold-heading-button")).toBeFocused();
  await press(page.getByRole("button", { name: "Gracz 2", exact: true }), traits);
  await expect(page.getByRole("heading", { name: "Gracz 2", level: 1 })).toBeVisible();
  await page.getByRole("textbox", { name: pl.competition.personName, exact: true }).fill("Ola");
  await press(page.getByRole("button", { name: pl.competition.done, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  await expect(page.locator("#turns-player-1")).toBeFocused();
  await expect(page.locator("#turns-player-1")).toContainText("Ola");
  await press(page.getByRole("button", { name: pl.back, exact: true }), traits);
  await expect(page.getByText(TURN.finalNote, { exact: true })).toBeVisible();
  // A rematch starts fresh with the current names.
  await press(page.getByRole("button", { name: TURN.rematch, exact: true }), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  const rematchFirst = await currentTurnsName(page);
  expect(["Gracz 1", "Ola"]).toContain(rematchFirst);
  await jumpFromTurn(page, traits, page.locator(".turns-current"));
  const rematchSecond = await currentTurnsName(page);
  expect([rematchFirst, rematchSecond].toSorted()).toEqual(["Gracz 1", "Ola"]);
});

test("a game of turns opens its board from the table and keeps the hand over screen after a reload", async ({
  page,
  traits,
}) => {
  await openFreshTurnsSetup(page, traits);
  await press(startButton(page), traits);
  const turn = page.locator(".turns-current");
  await expect(turn).toBeVisible();
  const first = await currentTurnsName(page);
  await press(page.getByRole("button", { name: TURN.table, exact: true }), traits);
  await expect(page.getByRole("table", { name: pl.competition.startList })).toBeVisible();
  const back = page.getByRole("button", { name: pl.back, exact: true });
  await expect(back).toBeFocused();
  await press(back, traits);
  await expect(turn).toHaveText(first);
  await jumpFromTurn(page, traits, turn);
  const afterJump = await currentTurnsName(page);
  const jumpText = `${pl.competition.round(1)}${pl.punctuation.list}${TURN.jumpOf(2, 2)}`;
  await expect(page.getByText(jumpText, { exact: true })).toBeVisible();
  await reloadGame(page);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await openMultiplayer(page, traits);
  const resume = page.getByRole("button", { name: pl.competition.resume, exact: true });
  await expect(resume).toBeVisible();
  await expect(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true })).toBeVisible();
  await press(resume, traits);
  await expect(turn).toBeVisible();
  expect(await currentTurnsName(page)).toBe(afterJump);
  await expect(page.getByText(jumpText, { exact: true })).toBeVisible();
  await expect(page.locator(".turns-facts")).toBeVisible();
});

test("a kept individual contest is never replaced silently by turns, and the questions name the mode", async ({
  page,
  traits,
}) => {
  await keepOrdinaryAndAskToReplace(page, traits);
  await expect(page.getByRole("heading", { name: pl.menu.multiplayer, exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Wróć do zapisanych/ })).toBeFocused();
  await press(page.getByRole("button", { name: /^Wróć do zapisanych/ }), traits);
  await expect(page.locator(".contest-table")).toBeVisible();
  await press(button(page, TEXT.contestAbandon), traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.abandonEnd}`) }), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();

  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  await press(startButton(page), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  await press(page.getByRole("button", { name: pl.competition.leaveJump, exact: true }), traits);
  await expect(page.getByRole("heading", { name: pl.menu.multiplayer, exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: pl.competition.abandonQuestion, level: 2 })).toBeVisible();
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.abandonBack}`) }), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
});

test("a kept game of turns, finished or not, is named before anything replaces it", async ({ page, traits }) => {
  const question = page.getByRole("heading", { name: pl.competition.replaceTitle, level: 2 });
  const named = page.locator(".contest-state-line");
  const pick = page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true });
  await openMenu(page);
  // Closed before its result was left: nobody may have seen it.
  await keepTurnsContest(page, turnsContest("finished"));
  await expect(keptLines(page)).toHaveCount(1);
  await openMultiplayer(page, traits);
  await expect(page.getByRole("button", { name: pl.competition.resume, exact: true })).toBeVisible();
  await press(pick, traits);
  await press(startButton(page), traits);
  await expect(question).toBeVisible();
  await expect(named).toContainText(`${pl.menu.multiplayer}${pl.punctuation.list}${pl.competition.keptFinal}`);

  await openMenu(page);
  await openSetupAcrossKept(page, traits, "individual");
  await press(button(page, TEXT.contestStart), traits);
  await expect(question).toBeVisible();
  await expect(named).toContainText(`${pl.menu.multiplayer}${pl.punctuation.list}${pl.competition.keptFinal}`);
  // Going back to the saved game shows its result.
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.replaceNo}`) }), traits);
  await expect(page.locator(".turns-result")).toBeVisible();

  await openMenu(page);
  await keepTurnsContest(page, turnsContest("between"));
  await openMultiplayer(page, traits);
  await press(pick, traits);
  await press(startButton(page), traits);
  await expect(question).toBeVisible();
});

test("a rematch from the result on the screen asks nothing", async ({ page, traits }) => {
  test.slow();
  await playSecondRoundToResult(page, traits);
  await press(page.getByRole("button", { name: TURN.rematch, exact: true }), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  await expect.poll(async () => contestOfSave(await storedSave(page))).toMatchObject({ roundStarted: true });
});

/** A page at a kept game of turns of this stage, resumed, and a second one that keeps another game since. */
async function resumedBesideAnother(context: BrowserContext, traits: DeviceTraits, stage: "between" | "finished") {
  const first = await context.newPage();
  await openMenu(first);
  await keepTurnsContest(first, turnsContest(stage));
  await openMultiplayer(first, traits);
  await press(first.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  // The board between the rounds and the result both hold one table.
  await expect(first.locator(".contest-table")).toBeVisible();
  const second = await context.newPage();
  await openMenu(second);
  // Alike in every name and jump, so only the draw tells the two apart.
  await keepTurnsContest(second, turnsContest(stage, { seed: 8 }));
  const another = contestOfSave(await storedSave(second));
  return { first, second, another };
}

/** What the second page finds stored, once a write of the first had its moment to land. */
async function storedAfterLeaving(first: Page, second: Page): Promise<unknown> {
  await expect(first.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await first.waitForTimeout(200);
  return contestOfSave(await storedSave(second));
}

test("ending a game of turns keeps another one a second window holds", async ({ context, traits }) => {
  const { first, second, another } = await resumedBesideAnother(context, traits, "between");
  await press(button(first, TEXT.contestAbandon), traits);
  await press(first.getByRole("button", { name: new RegExp(`^${pl.competition.abandonEnd}`) }), traits);
  expect(await storedAfterLeaving(first, second)).toEqual(another);
});

test("leaving a result of turns keeps another finished game a second window holds", async ({ context, traits }) => {
  const { first, second, another } = await resumedBesideAnother(context, traits, "finished");
  await press(first.getByRole("button", { name: pl.jumpScreen.exit, exact: true }), traits);
  expect(await storedAfterLeaving(first, second)).toEqual(another);
});

test("the stages of turns have no loading frame, and the focus goes straight to the control", async ({
  page,
  traits,
}) => {
  await openFreshTurnsSetup(page, traits);
  await page.evaluate(() => {
    const seen: string[] = [];
    Reflect.set(globalThis, "__turnsLoadingSeen", seen);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element && (node.matches(".turns-load") || node.querySelector(".turns-load") !== null)) {
            seen.push("loading");
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await press(startButton(page), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  await expect(page.getByRole("button", { name: TURN.jump, exact: true })).toBeFocused();
  await press(page.getByRole("button", { name: TURN.table, exact: true }), traits);
  await expect(page.getByRole("table", { name: pl.competition.startList })).toBeVisible();
  await expect(page.getByRole("button", { name: pl.back, exact: true })).toBeFocused();
  const loadingSeen: unknown = await page.evaluate((): unknown => {
    const seen: unknown = Reflect.get(globalThis, "__turnsLoadingSeen");
    return seen;
  });
  expect(loadingSeen).toEqual([]);
});

test("leaving the result for the main menu removes the finished game", async ({ page, traits }) => {
  test.slow();
  await playSecondRoundToResult(page, traits);
  await press(page.getByRole("button", { name: pl.jumpScreen.exit, exact: true }), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect.poll(async () => contestOfSave(await storedSave(page))).toBeNull();
  await openMultiplayer(page, traits);
  await expect(page.getByRole("button", { name: pl.competition.resume, exact: true })).toHaveCount(0);
});

test("confirming the replace question starts the new game", async ({ page, traits }) => {
  await keepOrdinaryAndAskToReplace(page, traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.replaceYes}`) }), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  const kept = contestOfSave(await storedSave(page));
  expect(kept).toMatchObject({ settings: { turns: true } });
});

/** Every way out of a result of turns that is on the screen, and what shows that it was taken. */
function waysOutOfResult(traits: DeviceTraits): readonly {
  readonly leave: (page: Page) => Promise<void>;
  readonly left: (page: Page) => Promise<void>;
}[] {
  return [
    {
      leave: (page) => press(page.getByRole("button", { name: pl.jumpScreen.exit, exact: true }), traits),
      left: (page) => expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible(),
    },
    {
      leave: (page) => press(page.getByRole("button", { name: TURN.changePlayers, exact: true }), traits),
      left: (page) => expect(startButton(page)).toBeVisible(),
    },
    {
      leave: (page) => press(page.getByRole("button", { name: pl.jumpScreen.changeHill, exact: true }), traits),
      left: (page) => expect(startButton(page)).toBeVisible(),
    },
    {
      leave: async (page) => {
        await page.goBack();
      },
      left: (page) => expect(page.locator(".turns-result")).toHaveCount(0),
    },
  ];
}

/** A finished game of turns in the stored save, at the choice of multiplayer that offers to resume it. */
async function atKeptFinishedGame(page: Page, traits: DeviceTraits) {
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("finished"));
  const kept = contestOfSave(await storedSave(page));
  await openMultiplayer(page, traits);
  return { kept, resume: page.getByRole("button", { name: pl.competition.resume, exact: true }) };
}

test("a new game from the resume screen of a game of turns opens the setup of turns", async ({ page, traits }) => {
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("between"));
  await moveKeptGameToMissingHill(page);
  await newGameInsteadOfTheKept(page, traits);
  await expect(startButton(page)).toBeVisible();
  // The setup was under the resume screen already: it does not stand there twice.
  await expect.poll(() => page.evaluate(() => history.state as unknown)).toEqual({ screen: "turns-setup", depth: 2 });
  await page.goBack();
  await expect(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true })).toBeVisible();
});

test("a new game asked for from turns opens their setup, also over a kept ordinary competition", async ({
  page,
  traits,
}) => {
  await keepOrdinary(page, traits);
  await moveKeptGameToMissingHill(page);
  await newGameInsteadOfTheKept(page, traits);
  await expect(startButton(page)).toBeVisible();
});

test("a new game asked for from the menu opens the ordinary setup, also over a kept game of turns", async ({
  page,
  traits,
}) => {
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("between"));
  await openSetupAcrossKept(page, traits, "individual");
  await expect(button(page, TEXT.contestStart)).toBeVisible();
});

test("every way out of a resumed result removes the finished game", async ({ page, traits }) => {
  for (const { leave, left } of waysOutOfResult(traits)) {
    const { resume } = await atKeptFinishedGame(page, traits);
    await press(resume, traits);
    await expect(page.locator(".turns-result")).toBeVisible();
    await leave(page);
    await left(page);
    await expect.poll(async () => contestOfSave(await storedSave(page))).toBeNull();
  }
});

test("an ordinary competition started in a second page survives every way out of the result in the first", async ({
  context,
  traits,
}) => {
  test.slow();
  for (const { leave, left } of waysOutOfResult(traits)) {
    const first = await context.newPage();
    await playSecondRoundToResult(first, traits);
    const second = await context.newPage();
    await openMenu(second);
    await openSetupAcrossKept(second, traits, "individual");
    await press(button(second, TEXT.contestStart), traits);
    // The result on the first page is not left yet, so the second one asks before replacing it.
    await press(second.getByRole("button", { name: new RegExp(`^${pl.competition.replaceYes}`) }), traits);
    await expect(second.locator(".contest-table")).toBeVisible();
    const started = JSON.stringify(contestOfSave(await storedSave(second)));
    expect(started).not.toBe("null");
    await leave(first);
    await left(first);
    // Gives a write of the leaving window its moment to land in the storage.
    await first.waitForTimeout(200);
    expect(JSON.stringify(contestOfSave(await storedSave(second)))).toBe(started);
    await first.close();
    await second.close();
  }
});

/** Names that are hard to keep whole: the widest letters without a place to divide them, digits and two words. */
const LONG_NAMES = [
  "WWWWWWWWWWWWWWWW",
  "1234567890123456",
  "Zdzis\u0142aw G\u0105ska",
  "Bo\u017cydar \u0179r\u00f3d\u0142ski",
];
const NARROW = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];
const SIZES = [...NARROW, { width: 820, height: 1180 }, { width: 844, height: 390 }];

/** How many lines each element's text takes, and its words that are divided between two of them. */
const linesOf = (names: Locator) =>
  names.evaluateAll((elements) =>
    elements.map((element) => {
      const node = element.firstChild;
      const text = node?.textContent ?? "";
      const all: number[] = [];
      const divided: string[] = [];
      for (const word of text.matchAll(/[^ ]+/gu)) {
        const tops = new Set<number>();
        for (let at = word.index; at < word.index + word[0].length; at++) {
          if (node === null || text.charCodeAt(at) === 173) continue;
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          const rect = range.getBoundingClientRect();
          if (rect.width >= 2) tops.add(Math.round(rect.top));
        }
        all.push(...tops);
        if (tops.size > 1) divided.push(word[0]);
      }
      return { lines: new Set(all).size, divided };
    }),
  );

/**
 * The name of who jumps or won: its size against the largest other text under the title, and the room between it,
 * the label above it and what follows it.
 */
const standingOf = (page: Page, name: string, label: string, next: string) =>
  page.evaluate(
    ([nameAt, labelAt, nextAt]) => {
      const find = (selector: string) => document.querySelector(selector) ?? document.body;
      const sizeOf = (element: Element) => Number(getComputedStyle(element).fontSize.replace("px", ""));
      const shown = find(nameAt ?? "");
      const others = [...document.querySelectorAll(".screen *:not(.screen-header *), .screen-bar *")].filter(
        (element) =>
          element !== shown &&
          [...element.childNodes].some(
            (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
          ) &&
          element.getBoundingClientRect().width > 1,
      );
      const nameBox = shown.getBoundingClientRect();
      return {
        largerBy: sizeOf(shown) - Math.max(...others.map(sizeOf)),
        above: nameBox.top - find(labelAt ?? "").getBoundingClientRect().bottom,
        below: find(nextAt ?? "").getBoundingClientRect().top - nameBox.bottom,
      };
    },
    [name, label, next],
  );

async function expectStandingOut(page: Page, name: string, label: string, next: string): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const at = `${size.width}x${size.height}`;
    expect(await linesOf(page.locator(name)), at).toEqual([expect.objectContaining({ divided: [] })]);
    const standing = await standingOf(page, name, label, next);
    expect(standing.largerBy, at).toBeGreaterThan(0);
    expect(standing.above, at).toBeLessThanOrEqual(12);
    expect(standing.below, at).toBeGreaterThanOrEqual(12);
  }
}

/**
 * Puts the window back before a jump: in a narrow one the hints after it wrap into two rows, and a press in the
 * middle of the picture opens the replay.
 */
async function restoreViewport(page: Page, size: ReturnType<Page["viewportSize"]>): Promise<void> {
  if (size !== null) await page.setViewportSize(size);
}

test("the setup keeps names whole and shows why the start is off without scrolling", async ({ page, traits }) => {
  await openMenu(page);
  await page.evaluate(
    ({ key, names }) => {
      const playerDetails = names.map((name) => ({ name }));
      const settings = { competition: { playerDetails } };
      localStorage.setItem(key, JSON.stringify({ schemaVersion: 2, records: {}, settings }));
    },
    { key: SAVE_KEY, names: LONG_NAMES },
  );
  await reloadGame(page);
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await expect(startButton(page)).toBeVisible();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const at = `${size.width}x${size.height}`;
    for (const { lines, divided } of await linesOf(page.locator(".turns-players-list .contest-entry-name"))) {
      expect(divided, at).toEqual([]);
      expect(lines, at).toBeLessThanOrEqual(2);
    }
  }
  // In two columns the headings of both stand on one line.
  for (const size of SIZES.filter(({ width }) => width >= 768)) {
    await page.setViewportSize(size);
    const tops = await page
      .locator(".turns-setup-col h2:not(.fold-heading)")
      .evaluateAll((headings) => headings.map((heading) => heading.getBoundingClientRect().top));
    expect(tops[1], `${size.width}x${size.height}`).toBe(tops[0]);
  }
  await press(page.locator(".turns-players-list input").nth(1), traits);
  for (const size of NARROW) {
    await page.setViewportSize(size);
    await page.locator("main.screen").evaluate((screen) => screen.scrollTo(0, 0));
    await expect(page.locator("#turns-need-two")).toBeInViewport({ ratio: 1 });
  }
});

/** A phone held sideways, in the two sizes the screens must fit without scrolling. */
const LOW_SIZES = [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
];

test("a low window shows who jumps and the players without scrolling", async ({ page, traits }) => {
  for (const size of LOW_SIZES) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await openFreshTurnsSetup(page, traits);
    const screen = page.locator("main.screen");
    const hill = page.locator(".turns-hill-row .row-value");
    await expect(page.locator(".turns-players-list > li").first(), at).toBeInViewport({ ratio: 1 });
    await expect(hill, at).toBeInViewport({ ratio: 1 });
    expect(await hill.evaluate((value) => value.getClientRects().length), at).toBe(1);
    expect(
      await hill.evaluate((value) => value.scrollHeight / Number(getComputedStyle(value).lineHeight.replace("px", ""))),
      at,
    ).toBeLessThan(1.5);
    expect(await screen.evaluate((element) => element.scrollTop), at).toBe(0);

    await keepTurnsContest(page, turnsContest("last", { names: [LONG_NAMES[0] ?? "", LONG_NAMES[3] ?? ""] }));
    await openMultiplayer(page, traits);
    await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
    await expect(page.getByRole("button", { name: TURN.jump, exact: true }), at).toBeFocused();
    await expect(page.locator(".turns-current"), at).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: TURN.jump, exact: true }), at).toBeInViewport({ ratio: 1 });
    expect(await screen.evaluate((element) => element.scrollTop), at).toBe(0);
    await page.evaluate(() => localStorage.clear());
  }
});

test("who jumps and who won stand out with a whole name, and two falls stay apart", async ({ page, traits }) => {
  test.slow();
  const usual = page.viewportSize();
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("last", { names: LONG_NAMES, fell: true }));
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  await expect(page.locator(".turns-current")).toBeVisible();
  await expectStandingOut(page, ".turns-current", ".turns-now", ".turns-facts");

  await page.setViewportSize({ width: 320, height: 568 });
  await press(page.getByRole("button", { name: TURN.table, exact: true }), traits);
  const falls = page.locator(".contest-table tbody tr").first().locator("td span.contest-fell");
  await expect(falls).toHaveCount(2);
  const gaps = await page.locator(".contest-table tbody tr").evaluateAll((rows) =>
    rows.flatMap((row) => {
      const [first, second] = [...row.querySelectorAll("td span.contest-fell")].map((one) =>
        one.getBoundingClientRect(),
      );
      return first === undefined || second === undefined ? [] : [second.left - first.right];
    }),
  );
  for (const gap of gaps) expect(gap).toBeGreaterThan(3);
  expect(gaps.length).toBeGreaterThan(0);
  await press(page.getByRole("button", { name: pl.back, exact: true }), traits);

  await restoreViewport(page, usual);
  await jumpFromTurn(page, traits, page.locator(".turns-result"));
  await expectStandingOut(page, ".turns-winner", ".turns-winner-label", ".turns-result-table");
});

/** The menu of a jump whose jumper has landed: it has no row that goes back to the game. */
async function openMenuOfJump(page: Page, traits: DeviceTraits): Promise<void> {
  if (traits.touch) {
    const pause = button(page, TEXT.pause);
    // On a phone held sideways the pause row stands among the hints instead of the corner button.
    await press((await pause.isVisible()) ? pause : button(page, /^Pauza$/), traits);
  } else await page.keyboard.press("Escape");
}

test("a game left after its last jump, before the result was shown, still shows it", async ({ page, traits }) => {
  test.slow();
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("last"));
  await openMultiplayer(page, traits);
  const resume = page.getByRole("button", { name: pl.competition.resume, exact: true });
  await press(resume, traits);
  await press(page.getByRole("button", { name: TURN.jump, exact: true }), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  // The jump's own menu, over the jumper who has landed: out without seeing the result.
  await openMenuOfJump(page, traits);
  await press(button(page, TEXT.leaveContest), traits);
  // Scoped to the question: the jump's menu behind it has a row that starts with the same word.
  const question = page.getByRole("group", { name: pl.competition.abandonQuestion });
  await press(question.getByRole("button", { name: new RegExp(`^${pl.competition.abandonLeave}`) }), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await openMultiplayer(page, traits);
  await press(resume, traits);
  await expect(page.locator(".turns-winner")).toBeVisible();
});

/**
 * Counts the writes of the save from now on; gives back the reader of the count. The page tells of each write and the
 * count is kept by the test, which can read it also while a loop of writes keeps the page from answering.
 */
async function countSaveWrites(page: Page): Promise<() => number> {
  let written = 0;
  page.on("console", (message) => {
    if (message.text() === "save written") written += 1;
  });
  await page.evaluate((key) => {
    const write: unknown = Reflect.get(Storage.prototype, "setItem");
    Storage.prototype.setItem = function setItem(name: string, value: string) {
      // oxlint-disable-next-line no-console -- how the test hears of a write
      if (name === key) console.debug("save written");
      if (typeof write === "function") Reflect.apply(write, this, [name, value]);
    };
  }, SAVE_KEY);
  return () => written;
}

const TURNS_CSS = /turns[^/]*\.css$/u;
const TURNS_MODULE = /turns-entry[^/]*\.js$/u;
/** The read of a worker off a registration that blocked workers leave out, as Chromium, Firefox and WebKit word it. */
const NO_WORKER = /reading 'active'|property "active"|\.active'\)/u;

test.describe("with the stylesheet of turns held back", () => {
  // A service worker would serve the stylesheet out of reach of the route.
  // Registration resolves to nothing while workers are blocked, which the page reports.
  test.use({ serviceWorkers: "block", expectedProblems: NO_WORKER });

  test("choosing turns, going back from the loading frame and choosing again does not write in a loop", async ({
    page,
    traits,
  }) => {
    const moduleIn = page.waitForEvent("requestfinished", (request) => TURNS_MODULE.test(request.url()));
    await openMenu(page);
    const gate = Promise.withResolvers<undefined>();
    let asked = 0;
    await page.route(TURNS_CSS, async (route) => {
      asked += 1;
      await gate.promise;
      await route.continue();
    });
    const writes = await countSaveWrites(page);
    await openMultiplayer(page, traits);
    const pick = page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true });
    await press(pick, traits);
    await expect.poll(() => asked).toBeGreaterThan(0);
    await expect(page.getByText(TURN.loading, { exact: true })).toBeVisible();
    // The module arrives and runs meanwhile: only the stylesheet is still missing when turns are chosen again. The
    // page's import of the same address resolves once the game's own has, as both share the module.
    const address = (await moduleIn).url();
    await page.evaluate(async (url) => {
      await import(url);
    }, address);
    await page.goBack();
    await press(pick, traits);
    // Pressed once more where the button was, as after a press that did nothing. From inside the page, without
    // waiting for the press to be handled; with the loading frame shown there is no button left to press.
    await pick.evaluateAll((buttons) => {
      setTimeout(() => {
        for (const one of buttons) if (one instanceof HTMLElement) one.click();
      }, 0);
    });
    // Both counts are taken while the stylesheet is held: a loop of writes would go on between them.
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- nothing is to happen, so there is nothing to wait for
    await page.waitForTimeout(500);
    const settled = writes();
    expect(settled).toBeLessThanOrEqual(4);
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- nothing is to happen, so there is nothing to wait for
    await page.waitForTimeout(500);
    expect(writes()).toBe(settled);
    await expect(page.getByText(TURN.loading, { exact: true })).toBeVisible();
    gate.resolve(undefined);
    await expect(startButton(page)).toBeVisible();
  });

  test("the loading frame has a way back", async ({ page, traits }) => {
    await openMenu(page);
    const gate = Promise.withResolvers<undefined>();
    await page.route(TURNS_CSS, async (route) => {
      await gate.promise;
      await route.continue();
    });
    await openMultiplayer(page, traits);
    const pick = page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true });
    await press(pick, traits);
    await expect(page.getByText(TURN.loading, { exact: true })).toBeVisible();
    await press(page.getByRole("button", { name: pl.back, exact: true }), traits);
    await expect(pick).toBeVisible();
    gate.resolve(undefined);
  });
});

test.describe("with the stylesheet of turns held back and a finished game kept", () => {
  test.use({ serviceWorkers: "block", expectedProblems: NO_WORKER });

  test("resuming it and going back before its result is drawn keeps it", async ({ page, traits }) => {
    const { kept, resume } = await atKeptFinishedGame(page, traits);
    const gate = Promise.withResolvers<undefined>();
    await page.route(TURNS_CSS, async (route) => {
      await gate.promise;
      await route.continue();
    });
    await press(resume, traits);
    await expect(page.getByText(TURN.loading, { exact: true })).toBeVisible();
    await page.goBack();
    await expect(resume).toBeVisible();
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- nothing is to happen, so there is nothing to wait for
    await page.waitForTimeout(200);
    expect(contestOfSave(await storedSave(page))).toEqual(kept);
    gate.resolve(undefined);
    await press(resume, traits);
    await expect(page.locator(".turns-result")).toBeVisible();
  });
});

test.describe("with the stylesheet of turns failing", () => {
  test.use({
    serviceWorkers: "block",
    expectedProblems: new RegExp(`${NO_WORKER.source}|Failed to load resource|Stylesheet not loaded`, "u"),
  });

  test("the loading frame says so and trying again loads the screens", async ({ page, traits }) => {
    await openMenu(page);
    let fail = true;
    await page.route(TURNS_CSS, (route) => (fail ? route.abort() : route.continue()));
    await openMultiplayer(page, traits);
    await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
    await expect(page.getByText(TURN.loadError, { exact: true })).toBeVisible();
    fail = false;
    await press(page.getByRole("button", { name: pl.challenge.retry, exact: true }), traits);
    await expect(startButton(page)).toBeVisible();
    // A rule only the turns sheet has: the screens are drawn with it.
    await expect(page.locator(".turns-setup-col").first()).toHaveCSS("display", "flex");
  });

  test("resuming a finished game and going back from the failed frame keeps it", async ({ page, traits }) => {
    const { kept, resume } = await atKeptFinishedGame(page, traits);
    await page.route(TURNS_CSS, (route) => route.abort());
    const outs = [
      () => press(page.getByRole("button", { name: pl.back, exact: true }), traits),
      async () => {
        await page.goBack();
      },
    ];
    for (const out of outs) {
      await press(resume, traits);
      await expect(page.getByText(TURN.loadError, { exact: true })).toBeVisible();
      await out();
      await expect(resume).toBeVisible();
      // oxlint-disable-next-line playwright/no-wait-for-timeout -- nothing is to happen, so there is nothing to wait for
      await page.waitForTimeout(200);
      expect(contestOfSave(await storedSave(page))).toEqual(kept);
    }
  });
});

test("Enter held on one screen of turns accepts nothing on the next", async ({ page, traits }) => {
  const jump = page.getByRole("button", { name: TURN.jump, exact: true });
  // The setup moves the focus to its heading on entry, and a button focused before that would lose it again. The
  // loading frame before it has a heading of the same name, so the button is waited for first.
  const focusStart = async () => {
    await expect(startButton(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: pl.menu.multiplayer, level: 1 })).toBeFocused();
    await startButton(page).focus();
  };
  await openFreshTurnsSetup(page, traits);
  await focusStart();
  await holdEnterInto(page, jump);

  // The question before a kept competition is replaced: the safe answer has the focus and stays unanswered.
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("finished"));
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.rooms.mode.turnsPick, exact: true }), traits);
  await focusStart();
  await holdEnterInto(page, page.getByRole("button", { name: new RegExp(`^${pl.competition.replaceNo}`) }));

  // The setup opened on the players: their heading is a button that would fold them.
  await openMenu(page);
  await openMultiplayer(page, traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  await expect(page.locator(".turns-winner")).toBeFocused();
  await page.getByRole("button", { name: TURN.changePlayers, exact: true }).focus();
  const players = page.locator(".turns-players .fold-heading-button");
  await holdEnterInto(page, players);
  await expect(players).toHaveAttribute("aria-expanded", "true");
});

test("back from a finished game resumed from the menu goes to the menu in one step", async ({ page, traits }) => {
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("finished"));
  await press(contestRow(page, "individual"), traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
  await expect(page.locator(".turns-result")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state as unknown)).toEqual({ screen: "menu", depth: 0 });
  await expect.poll(async () => contestOfSave(await storedSave(page))).toBeNull();
});
