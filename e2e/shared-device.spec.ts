import { isDeepStrictEqual } from "node:util";
import type { Locator, Page } from "@playwright/test";
import {
  button,
  contestRow,
  holdEnterInto,
  jumpCanvas,
  openCompetitionSetup,
  openMenu,
  openSetupAcrossKept,
  press,
  reloadGame,
  storedSave,
  TEXT,
} from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { box, goOnUntil, rowOf, setUp } from "./support/competition";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { playJump } from "./support/jump";
import { currentName, keepContest, sharedContest } from "./support/shared-device";

const pl = CATALOGS.pl;
const ONE = pl.sharedDevice;

const FIRST_RIVAL = "Aatu Lehtovaara";
const OTHER_RIVALS = { "Lars Hovden": false, "Matej Brezar": false, "Kenji Morioka": false };

const handOver = (page: Page) => page.locator(".hand-over-current");
const jumpButton = (page: Page) => page.getByRole("button", { name: ONE.jump, exact: true });
const winner = (page: Page) => page.locator(".contest-result-winner");
const resultButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Presses Skacz on the hand over screen, jumps, and goes on until `next` is on the screen. */
async function jumpFromHandOver(page: Page, traits: DeviceTraits, next: Locator): Promise<void> {
  await press(jumpButton(page), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  await goOnUntil(page, traits, next);
}

/** Sets up the individual competition of two players, with or without one rival, and starts it. */
async function startTwoPlayers(page: Page, traits: DeviceTraits, rival = false): Promise<void> {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 2": true, [FIRST_RIVAL]: rival, ...OTHER_RIVALS });
  await press(button(page, TEXT.contestStart), traits);
  await expect(handOver(page)).toBeVisible();
}

/** Goes on with a competition kept in the stored save, from its row of the menu. */
async function resume(page: Page, traits: DeviceTraits): Promise<void> {
  await press(contestRow(page, "individual"), traits);
  await press(page.getByRole("button", { name: pl.competition.resume, exact: true }), traits);
}

const contestOfSave = (save: unknown): unknown => {
  if (typeof save !== "object" || save === null) return null;
  const contest: unknown = Reflect.get(save, "contest");
  return contest;
};

const storedContest = async (page: Page): Promise<unknown> => contestOfSave(await storedSave(page));

/** A kept competition before its last jump, resumed and jumped to its result. */
async function playToResult(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await keepContest(page, sharedContest("last"));
  await resume(page, traits);
  await jumpFromHandOver(page, traits, winner(page));
}

/** What another window does: starts an individual competition of its own over the kept one, and returns it. */
async function startElsewhere(page: Page, traits: DeviceTraits): Promise<unknown> {
  await openMenu(page);
  await openSetupAcrossKept(page, traits, "individual");
  await press(button(page, TEXT.contestStart), traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.replaceYes}`) }), traits);
  await expect(handOver(page).or(page.locator(".contest-table"))).toBeVisible();
  const started = await storedContest(page);
  expect(started).not.toBeNull();
  return started;
}

/** Whether the stored competition is still this one, after a write under way has had its moment to land. */
async function stillStored(page: Page, competition: unknown): Promise<boolean> {
  // oxlint-disable-next-line playwright/no-wait-for-timeout -- nothing is to happen, so there is nothing to wait for
  await page.waitForTimeout(200);
  return isDeepStrictEqual(await storedContest(page), competition);
}

test("two players and a rival are handed over before each player's jump and see the result", async ({
  page,
  traits,
}) => {
  test.slow();
  await startTwoPlayers(page, traits, true);
  await expect(page.getByRole("heading", { name: TEXT.individual, level: 1 })).toBeVisible();
  await expect(page.getByText(ONE.nowJumps, { exact: true })).toBeVisible();
  await expect(page.locator(".screen-bar-name")).toHaveText(traits.touch ? ONE.handOverPhone : ONE.handOverSeat);
  const first = await currentName(page);
  expect(first).toMatch(/^Gracz [12]$/);
  await expect(page.locator(".screen-bar-value")).toHaveText(first);
  await jumpFromHandOver(page, traits, handOver(page));
  const second = await currentName(page);
  expect([first, second].toSorted()).toEqual(["Gracz 1", "Gracz 2"]);
  // After the round the board stands, with the rival on it.
  await jumpFromHandOver(page, traits, page.getByRole("table", { name: pl.competition.afterRound(1) }));
  await expect(rowOf(page, FIRST_RIVAL)).toBeVisible();
  const nextRound = page.getByRole("button", { name: pl.competition.nextRound, exact: true });
  await expect(nextRound).toBeFocused();
  await press(nextRound, traits);
  await expect(handOver(page)).toBeVisible();
  await expect(page.locator(".hand-over-facts")).toContainText(pl.competition.columns.jump(1));
  await jumpFromHandOver(page, traits, handOver(page));
  await jumpFromHandOver(page, traits, winner(page));
  await expect(page.getByText(ONE.finalNote, { exact: true })).toBeVisible();
  await expect(page.getByText(pl.screenBar.winner, { exact: true })).toBeVisible();
  await expect(page.locator(".contest-result-table tbody .contest-row")).toHaveCount(3);
  // The players are marked among the rivals.
  await expect(page.locator(".contest-result-table .contest-player")).toHaveCount(2);
  await expect(page.locator(".screen-bar-name")).toHaveText(ONE.longest);
  await expect(page.locator(".screen-bar-value")).not.toBeEmpty();
  await expect(page.getByRole("button", { name: pl.competition.saveToFile, exact: true })).toBeVisible();
  for (const name of [ONE.rematch, ONE.changePlayers, pl.jumpScreen.changeHill, pl.jumpScreen.exit]) {
    await expect(resultButton(page, name)).toBeVisible();
  }

  // Change hill opens the setup with the focus on the hills, and back returns to the result.
  await press(resultButton(page, pl.jumpScreen.changeHill), traits);
  await expect(page.locator('[aria-labelledby="hills-title"] .fold-heading-button')).toBeFocused();
  await expect.poll(() => storedContest(page)).toBeNull();
  await page.goBack();
  await expect(winner(page)).toBeVisible();
  // Change players opens it with the focus on the players.
  await press(resultButton(page, ONE.changePlayers), traits);
  await expect(page.locator('[aria-labelledby="players-title"] .fold-heading-button')).toBeFocused();
  await expect(box(page, "Gracz 2")).toBeChecked();
  await page.goBack();
  await expect(winner(page)).toBeVisible();
  // A rematch asks nothing and starts the same competition again.
  await press(resultButton(page, ONE.rematch), traits);
  await expect(handOver(page)).toBeVisible();
  await expect.poll(() => storedContest(page)).toMatchObject({ roundStarted: true });
});

test("the table opens the ordinary board and returns, and a reload keeps the hand over screen", async ({
  page,
  traits,
}) => {
  await startTwoPlayers(page, traits);
  const first = await currentName(page);
  await press(button(page, ONE.table), traits);
  await expect(page.getByRole("table", { name: pl.competition.startList })).toBeVisible();
  const back = page.getByRole("button", { name: pl.back, exact: true });
  await expect(back).toBeFocused();
  await press(back, traits);
  await expect(handOver(page)).toHaveText(first);
  // The leaving question returns the focus to the button that asked it.
  await press(button(page, pl.competition.leaveJump), traits);
  await press(page.getByRole("button", { name: new RegExp(`^${pl.competition.abandonBack}`) }), traits);
  await expect(page.locator("#hand-over-leave")).toBeFocused();
  await jumpFromHandOver(page, traits, handOver(page));
  const second = await currentName(page);
  await reloadGame(page);
  await resume(page, traits);
  await expect(handOver(page)).toHaveText(second);
  await expect(page.locator(".hand-over-facts")).toBeVisible();
});

test("a contest the previous release kept for players taking turns goes on", async ({ page, traits }) => {
  const contest = sharedContest("between");
  await openMenu(page);
  await keepContest(page, { ...contest, settings: { ...contest.settings, turns: true } });
  await resume(page, traits);
  await press(page.getByRole("button", { name: pl.competition.nextRound, exact: true }), traits);
  await expect(handOver(page)).toBeVisible();
  await expect.poll(async () => JSON.stringify(await storedContest(page))).not.toContain("turns");
});

test("a resumed result is kept by the way back and removed by the way to the menu", async ({ page, traits }) => {
  await openMenu(page);
  await keepContest(page, sharedContest("finished"));
  await resume(page, traits);
  await expect(winner(page)).toBeFocused();
  await page.goBack();
  const goOn = page.getByRole("button", { name: pl.competition.resume, exact: true });
  await expect(goOn).toBeVisible();
  expect(await storedContest(page)).not.toBeNull();
  await press(goOn, traits);
  await press(resultButton(page, pl.jumpScreen.exit), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await expect.poll(() => storedContest(page)).toBeNull();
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
  await keepContest(page, sharedContest("last"));
  await resume(page, traits);
  await press(jumpButton(page), traits);
  await expect(jumpCanvas(page)).toBeVisible();
  await playJump(page, traits);
  // The jump's own menu, over the jumper who has landed: out without seeing the result.
  await openMenuOfJump(page, traits);
  await press(button(page, TEXT.leaveContest), traits);
  // Scoped to the question: the jump's menu behind it has a row that starts with the same word.
  const question = page.getByRole("group", { name: pl.competition.abandonQuestion });
  await press(question.getByRole("button", { name: new RegExp(`^${pl.competition.abandonLeave}`) }), traits);
  await expect(page.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  await resume(page, traits);
  await expect(winner(page)).toBeVisible();
});

test("a competition another window started survives every way out of the result", async ({ context, traits }) => {
  test.slow();
  const ways = [
    (page: Page) => press(resultButton(page, pl.jumpScreen.exit), traits),
    (page: Page) => press(resultButton(page, ONE.changePlayers), traits),
    (page: Page) => press(resultButton(page, pl.jumpScreen.changeHill), traits),
    (page: Page) => press(resultButton(page, ONE.rematch), traits),
  ];
  for (const leave of ways) {
    const first = await context.newPage();
    await playToResult(first, traits);
    const second = await context.newPage();
    // The result on the first page is not left yet, so the second one asks before replacing it.
    const started = await startElsewhere(second, traits);
    await leave(first);
    await expect(winner(first)).toBeHidden();
    expect(await stillStored(second, started)).toBe(true);
    await first.close();
    await second.close();
  }
});

const REPLAYED = [
  { screen: "the shared result", players: 2, again: ONE.rematch, answer: pl.competition.replaceNo, keeps: true },
  {
    screen: "the finished board",
    players: 1,
    again: pl.competition.repeat,
    answer: pl.competition.replaceYes,
    keeps: false,
  },
];

for (const { screen, players, again, answer, keeps } of REPLAYED) {
  test(`playing again from ${screen} asks before it replaces what another window stored`, async ({
    context,
    traits,
  }) => {
    const first = await context.newPage();
    await openMenu(first);
    await keepContest(first, sharedContest("finished", { players, rivals: 1 }));
    await resume(first, traits);
    const playAgain = resultButton(first, again);
    await expect(playAgain).toBeVisible();
    const second = await context.newPage();
    const started = await startElsewhere(second, traits);
    await press(playAgain, traits);
    const question = first.getByRole("heading", { name: pl.competition.replaceTitle });
    await expect(question).toBeVisible();
    expect(await stillStored(second, started)).toBe(true);
    await first.goBack();
    await expect(playAgain).toBeFocused();
    await press(playAgain, traits);
    await press(first.getByRole("button", { name: new RegExp(`^${answer}`) }), traits);
    await expect(question).toBeHidden();
    await expect(playAgain).toBeHidden();
    expect(await stillStored(second, started)).toBe(keeps);
    // One back leaves the competition: its screen stands in the history once.
    await first.goBack();
    await expect(first.getByRole("button", { name: pl.competition.resume, exact: true })).toBeVisible();
  });
}

test("ending a competition leaves what another window stored", async ({ context, traits }) => {
  const first = await context.newPage();
  await openMenu(first);
  await keepContest(first, sharedContest("between", { players: 1, rivals: 1 }));
  await resume(first, traits);
  await expect(first.getByRole("button", { name: pl.competition.nextRound, exact: true })).toBeVisible();
  const second = await context.newPage();
  const started = await startElsewhere(second, traits);
  await press(first.locator("#contest-leave"), traits);
  await press(first.getByRole("button", { name: new RegExp(`^${pl.competition.abandonEnd}`) }), traits);
  await expect(first.getByRole("heading", { name: TEXT.menuHeading })).toBeVisible();
  expect(await stillStored(second, started)).toBe(true);
});

test("change players ticks the people of the finished game and keeps the saved names", async ({ page, traits }) => {
  await openMenu(page);
  await keepContest(page, sharedContest("finished", { names: ["Ala", "Ola"], rivals: 1 }));
  await resume(page, traits);
  await press(resultButton(page, ONE.changePlayers), traits);
  // The kept competition has names of its own; the setup keeps those of the save, which has none.
  await expect(box(page, "Gracz 2")).toBeChecked();
  await expect(box(page, "Ola")).toHaveCount(0);
  await expect(box(page, FIRST_RIVAL)).toBeChecked();
  await expect(box(page, "Lars Hovden")).not.toBeChecked();
  await press(button(page, TEXT.contestStart), traits);
  await expect(handOver(page)).toHaveText(/^Gracz [12]$/);
});

test("the system back leaves the hand over, and from its table returns to it", async ({ page, traits }) => {
  await startTwoPlayers(page, traits);
  const first = await currentName(page);
  const table = page.getByRole("table", { name: pl.competition.startList });
  await press(button(page, ONE.table), traits);
  await expect(table).toBeVisible();
  await page.goBack();
  await expect(handOver(page)).toHaveText(first);
  // The same after the leaving question asked from the table.
  await press(button(page, ONE.table), traits);
  await press(page.locator("#contest-leave"), traits);
  await page.goBack();
  await expect(table).toBeVisible();
  await page.goBack();
  await expect(handOver(page)).toHaveText(first);
  await page.goBack();
  await expect(button(page, TEXT.contestStart)).toBeVisible();
  await expect.poll(() => storedContest(page)).not.toBeNull();
});

test("two people jump a cup of two hills to its podium", async ({ context, traits }) => {
  test.slow();
  const page = await context.newPage();
  await openMenu(page);
  await keepContest(page, sharedContest("last", { hills: 2 }));
  await resume(page, traits);
  const named = (name: string) => page.getByRole("button", { name, exact: true });
  const classification = named(pl.competition.classification);
  await jumpFromHandOver(page, traits, classification);
  await press(classification, traits);
  await press(named(pl.competition.cupNext), traits);
  await jumpFromHandOver(page, traits, handOver(page));
  await jumpFromHandOver(page, traits, named(pl.competition.nextRound));
  await press(named(pl.competition.nextRound), traits);
  await jumpFromHandOver(page, traits, handOver(page));
  await jumpFromHandOver(page, traits, classification);
  await press(classification, traits);
  await press(named(pl.competition.podium), traits);
  await expect(page.getByRole("heading", { name: pl.competition.toCupEnd })).toBeVisible();
  await expect(page.locator(".cup-step-who")).toHaveCount(2);
  // Playing the cup again asks too, once another window has stored its own.
  const second = await context.newPage();
  const started = await startElsewhere(second, traits);
  await press(named(pl.competition.repeat), traits);
  await expect(page.getByRole("heading", { name: pl.competition.replaceTitle })).toBeVisible();
  expect(await stillStored(second, started)).toBe(true);
});

test("a long result table folds to the leading rows and every player's", async ({ page, traits }) => {
  await openMenu(page);
  await keepContest(page, sharedContest("finished", { players: 8, rivals: 8, points: 300 }));
  await resume(page, traits);
  const rows = page.locator(".contest-result-table tbody .contest-row");
  const players = page.locator(".contest-result-table tbody .contest-player");
  const whole = resultButton(page, pl.competition.wholeTable);
  await expect(whole).toHaveAttribute("aria-expanded", "false");
  await expect(players).toHaveCount(8);
  // The eight players lead: the best eight rows and the last one are left.
  await expect(rows).toHaveCount(9);
  await expect(page.getByRole("img", { name: pl.competition.skippedPlaces }).first()).toBeVisible();
  await press(whole, traits);
  await expect(rows).toHaveCount(16);
  await expect(resultButton(page, pl.competition.less)).toHaveAttribute("aria-expanded", "true");
});

/** Names that are hard to keep whole: the widest letters without a place to divide them, digits and two words. */
const LONG_NAMES = ["WWWWWWWWWWWWWWWW", "Bo\u017cydar \u0179r\u00f3d\u0142ski"];
const SIZES = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 820, height: 1180 },
  { width: 844, height: 390 },
];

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

test("who jumps and who won stand out with a whole name, and two falls stay apart", async ({ page, traits }) => {
  test.slow();
  const usual = page.viewportSize();
  await openMenu(page);
  await keepContest(page, sharedContest("last", { names: LONG_NAMES, fell: true }));
  await resume(page, traits);
  await expect(handOver(page)).toBeVisible();
  await expectStandingOut(page, ".hand-over-current", ".hand-over-now", ".hand-over-facts");

  await page.setViewportSize({ width: 320, height: 568 });
  await press(button(page, ONE.table), traits);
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
  await jumpFromHandOver(page, traits, winner(page));
  await expectStandingOut(page, ".contest-result-winner", ".contest-result-winner-label", ".contest-result-table");
});

test("a low window shows who jumps without scrolling, and a full table stays within the width", async ({
  page,
  traits,
}) => {
  const screen = page.locator("main.screen");
  await openMenu(page);
  await keepContest(page, sharedContest("last", { names: LONG_NAMES, rivals: 8 }));
  await resume(page, traits);
  // A phone held sideways, in the two sizes the screens must fit without scrolling.
  for (const size of [
    { width: 844, height: 390 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(size);
    const at = `${size.width}x${size.height}`;
    await expect(handOver(page), at).toBeInViewport({ ratio: 1 });
    await expect(jumpButton(page), at).toBeInViewport({ ratio: 1 });
    expect(await screen.evaluate((element) => element.scrollTop), at).toBe(0);
  }
  await keepContest(page, sharedContest("finished", { names: LONG_NAMES, rivals: 8 }));
  await resume(page, traits);
  await expect(page.locator(".contest-result-table tbody .contest-row")).toHaveCount(9);
  for (const size of [...SIZES, { width: 667, height: 375 }]) {
    await page.setViewportSize(size);
    const over = await screen.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(over, `${size.width}x${size.height}`).toBeLessThanOrEqual(0);
  }
});

const SHEET = /shared-device[^/]*\.css$/u;
/** The read of a worker off a registration that blocked workers leave out, as Chromium, Firefox and WebKit word it. */
const NO_WORKER = /reading 'active'|property "active"|\.active'\)/u;

test.describe("with the stylesheet of the shared device screens failing", () => {
  // A service worker would serve the stylesheet out of reach of the route.
  // Registration resolves to nothing while workers are blocked, which the page reports.
  test.use({
    serviceWorkers: "block",
    expectedProblems: new RegExp(`${NO_WORKER.source}|Failed to load resource|Stylesheet not loaded`, "u"),
  });

  test("the loading frame says so, keeps the finished game on the way back and tries again", async ({
    page,
    traits,
  }) => {
    await openMenu(page);
    await keepContest(page, sharedContest("finished"));
    const kept = await storedContest(page);
    let fail = true;
    await page.route(SHEET, (route) => (fail ? route.abort() : route.continue()));
    await resume(page, traits);
    await expect(page.getByText(ONE.loadError, { exact: true })).toBeVisible();
    await press(page.getByRole("button", { name: pl.back, exact: true }), traits);
    const goOn = page.getByRole("button", { name: pl.competition.resume, exact: true });
    await expect(goOn).toBeVisible();
    // oxlint-disable-next-line playwright/no-wait-for-timeout -- nothing is to happen, so there is nothing to wait for
    await page.waitForTimeout(200);
    expect(await storedContest(page)).toEqual(kept);
    await press(goOn, traits);
    await expect(page.getByText(ONE.loadError, { exact: true })).toBeVisible();
    fail = false;
    await press(page.getByRole("button", { name: pl.challenge.retry, exact: true }), traits);
    await expect(winner(page)).toBeVisible();
    // A rule only these screens' sheet has: the screen is drawn with it.
    await expect(page.locator(".contest-result")).toHaveCSS("display", "flex");
  });
});

test("the screens load once, and Enter held on one of them accepts nothing on the next", async ({ page, traits }) => {
  await openMenu(page);
  await openCompetitionSetup(page, traits);
  await setUp(page, traits, { "Gracz 2": true, [FIRST_RIVAL]: false, ...OTHER_RIVALS });
  await button(page, TEXT.contestStart).focus();
  await holdEnterInto(page, jumpButton(page));

  // Loaded now: going to the board and back shows no loading frame.
  await page.evaluate(() => {
    const seen: string[] = [];
    Reflect.set(globalThis, "__loadingSeen", seen);
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (
            node instanceof Element &&
            (node.matches(".shared-device-load") || node.querySelector(".shared-device-load") !== null)
          ) {
            seen.push("loading");
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await press(button(page, ONE.table), traits);
  await press(page.getByRole("button", { name: pl.back, exact: true }), traits);
  await expect(jumpButton(page)).toBeFocused();
  const loadingSeen: unknown = await page.evaluate((): unknown => {
    const seen: unknown = Reflect.get(globalThis, "__loadingSeen");
    return seen;
  });
  expect(loadingSeen).toEqual([]);

  // The setup opened on the players: their heading is a button that would fold them.
  await keepContest(page, sharedContest("finished"));
  await resume(page, traits);
  await expect(winner(page)).toBeFocused();
  await resultButton(page, ONE.changePlayers).focus();
  const players = page.locator('[aria-labelledby="players-title"] .fold-heading-button');
  await holdEnterInto(page, players);
  await expect(players).toHaveAttribute("aria-expanded", "true");
});
