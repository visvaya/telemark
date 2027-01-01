// A walk through the screens and states of the game that a player reaches without the files of the original, in a
// chosen language. A test of the translation stops at each one (`visit`): to read its words, to measure its layout
// or to take a picture of it. The words to press come from the catalog of the language.
import { expect, type Locator, type Page } from "@playwright/test";
import type { LanguageId } from "../../src/text/language";
import { press } from "./app";
import { CATALOGS, type Catalog } from "./catalogs";
import { apiWithYesterdaysJump, serveChallenge } from "./challenge-server";
import type { DeviceTraits } from "./fixtures";
import { pageNow, waitForPageTime } from "./jump";
import { REPLAY_FILE_BYTES, seedReplayShelf } from "./replays";
import { finishRound, roomWorld, serveRooms } from "./rooms-world";
import { keepTurnsContest, turnsContest } from "./turns";
import { asSet } from "./typeset-text";

interface Stop {
  page: Page;
  traits: DeviceTraits;
  language: LanguageId;
  /** Looks at the state the page is in, under this name. */
  visit: (state: string) => Promise<void>;
}

/** A stop with the words of its language. */
type Walk = Stop & { t: Catalog };

/** How long a jump may take from the gate until the jumper has stopped. */
const JUMP_TIMEOUT_MS = 45_000;
/** How long a press at the gate is given to start the jump. */
const START_WAIT_MS = 1000;
/** Into the jump far enough for the picture to show the inrun or the flight. */
const UNDER_WAY_MS = 1500;
/** Presses that take a competition on: after a jump, then over the boards of a whole cup. */
const PRESS_LIMIT = 60;

/**
 * A name as a pattern. Playwright reads every run of white space in a name, a no-break space too, as one space, and
 * leaves out soft hyphens.
 */
const escaped = (text: string): string =>
  text
    .replaceAll(String.fromCodePoint(0xad), "")
    .replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`)
    .replaceAll(/\s+/g, String.raw`\s+`);

const button = ({ page }: Walk, name: string): Locator => page.getByRole("button", { name, exact: true });
/** A button whose name goes on after its words, such as with the key that does the same. */
const startingWith = ({ page }: Walk, name: string): Locator =>
  page.getByRole("button", { name: new RegExp(`^${escaped(name)}`) });
const tap = (walk: Walk, target: Locator): Promise<void> => press(target, walk.traits);
const phoneLayout = (walk: Walk): boolean => walk.traits.touch || (walk.page.viewportSize()?.width ?? 0) < 768;
const heading = ({ page }: Walk, name: string): Locator => page.getByRole("heading", { name, exact: true });

/** Loads the game, which starts in the browser's language. */
async function start(walk: Walk): Promise<void> {
  await walk.page.goto("/");
  await expect(button(walk, walk.t.menu.training)).toBeVisible();
  await walk.page.evaluate(() => document.fonts.ready);
}

/** Opens a screen from the menu, looks at it and goes back. */
async function screenOfMenu(walk: Walk, item: string, title: string, state: string): Promise<void> {
  await tap(walk, button(walk, item));
  await expect(heading(walk, title)).toBeVisible();
  await walk.visit(state);
  await tap(walk, button(walk, walk.t.back));
  await expect(button(walk, walk.t.menu.training)).toBeVisible();
}

/** Opens a screen from "More", looks at it and goes back to "More". */
async function screenOfMore(walk: Walk, item: string, title: string, state: string): Promise<void> {
  await tap(walk, button(walk, item));
  await expect(heading(walk, title)).toBeVisible();
  await walk.visit(state);
  await tap(walk, button(walk, walk.t.back));
  await expect(heading(walk, walk.t.menu.more)).toBeVisible();
}

/** Chooses files in "More" that are not the original's and looks at what the screen says about each. */
async function wrongFiles(walk: Walk): Promise<void> {
  const { page, t, visit } = walk;
  const input = page.locator('input[type="file"]');
  const file = (name: string) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await input.setInputFiles(file("notes.txt"));
  await expect(page.getByText(t.gameFiles.noExe)).toBeVisible();
  await visit("more, the chosen file is not the game's");
  await input.setInputFiles(file("Dsj.exe"));
  await expect(page.getByText(t.gameFiles.unreadable)).toBeVisible();
  await visit("more, the chosen file cannot be read");
}

async function menuAndItsScreens(walk: Walk): Promise<void> {
  const { t, traits, visit, page } = walk;
  await start(walk);
  await visit("menu");
  await tap(walk, button(walk, t.menu.more));
  await expect(heading(walk, t.menu.more)).toBeVisible();
  await visit("more");
  await wrongFiles(walk);
  await screenOfMore(walk, t.menu.install, t.install.title, "install");
  await screenOfMore(walk, t.menu.about, t.about.title, "about");
  await screenOfMore(walk, t.about.privacy.title, t.about.privacy.title, "privacy");
  await tap(walk, button(walk, t.back));
  await expect(button(walk, t.menu.training)).toBeVisible();
  await screenOfMenu(walk, t.menu.outfit, t.outfit.title, "outfit");
  await screenOfMenu(walk, t.menu.howTo, t.howTo.title, "how to jump");
  await tap(walk, button(walk, t.menu.settings));
  await expect(heading(walk, t.settings.title)).toBeVisible();
  await visit("settings");
  const fold = button(walk, t.settings.sections.steering);
  await tap(walk, fold);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await visit("settings, a section folded");
  await tap(walk, fold);
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await tap(walk, button(walk, t.back));
  await expect(button(walk, t.menu.training)).toBeVisible();
  await tap(walk, button(walk, t.menu.training));
  await expect(heading(walk, t.menu.training)).toBeVisible();
  await visit("hill list");
  if (phoneLayout(walk)) {
    await tap(walk, page.getByRole("button", { name: new RegExp(escaped(t.ownHills["own-3"])) }).first());
    await expect(page.getByRole("heading", { level: 2, name: new RegExp(escaped(t.ownHills["own-3"])) })).toBeVisible();
    await visit("hill details");
    await tap(walk, button(walk, t.back));
    await expect(heading(walk, t.menu.training)).toBeVisible();
  }
  await tap(walk, button(walk, t.back));
  await expect(button(walk, t.menu.training)).toBeVisible();
  await screenOfMenu(walk, t.menu.replays, t.replays.title, "replays, none yet");
  // Last: a browser may close the page, which ends the walk.
  if (traits.desktop) {
    await tap(walk, button(walk, t.menu.quit));
    await expect(page.locator(".quit-note")).toBeVisible();
    await visit("menu, the game cannot close its tab");
  }
}

/** A file for the replay screen that brings `message`, which a catalog holds with "|" where a word may break. */
async function refusedImport(walk: Walk, name: string, buffer: Buffer, message: string, state: string): Promise<void> {
  const { page } = walk;
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "", buffer });
  await expect(page.getByRole("status")).toHaveText(asSet(message.replaceAll("|", "")));
  await walk.visit(state);
}

async function replaysScreen(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await seedReplayShelf(page);
  await tap(walk, button(walk, t.menu.replays));
  await expect(heading(walk, t.replays.title)).toBeVisible();
  await expect(page.getByRole("region", { name: t.replays.groups.loaded })).toBeVisible();
  await visit("replays");
  for (const group of [t.replays.groups.recent, t.replays.groups.loaded]) {
    const toggle = page.getByRole("heading", { level: 2, name: new RegExp(`^${escaped(group)}`) }).getByRole("button");
    if ((await toggle.getAttribute("aria-expanded")) === "false") await tap(walk, toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  }
  await visit("replays, all groups open");
  await tap(walk, button(walk, t.replays.selectAll));
  await visit("replays, all selected");
  await tap(walk, button(walk, t.replays.remove));
  await visit("replays, the question before removing");
  await tap(walk, button(walk, t.replays.leave));
  await tap(walk, button(walk, t.replays.selectNone));
  await tap(walk, button(walk, t.replays.removeOldest));
  await visit("replays, the question before removing the oldest");
  await tap(walk, button(walk, t.replays.leave));
  // The seeded jumps are not real ones: watching one finds that out.
  await tap(walk, page.getByRole("listitem").first().getByRole("button").first());
  await expect(page.getByRole("status")).not.toHaveText("");
  await visit("replays, a replay that does not play");
  const damaged = Buffer.alloc(REPLAY_FILE_BYTES);
  await refusedImport(walk, "jump.rpl", damaged, t.replays.damaged, "replays, a damaged file of the original");
  const other = Buffer.from("{}");
  await refusedImport(walk, "jump.json", other, t.replays.notReplayFile, "replays, a file that is no replay");
}

/** The setup of an individual competition, from the menu. */
async function openSetup(walk: Walk): Promise<void> {
  await tap(walk, button(walk, walk.t.competition.kinds.individual));
  await expect(heading(walk, walk.t.competition.kinds.individual)).toBeVisible();
}

/** The setup of a team competition, from the menu. */
async function openTeamSetup(walk: Walk): Promise<void> {
  await tap(walk, button(walk, walk.t.competition.kinds.team));
  await expect(heading(walk, walk.t.competition.kinds.team)).toBeVisible();
}

async function competitionSetup(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await openSetup(walk);
  await visit("competition setup");
  await tap(walk, page.locator("#setup-rival-0"));
  await expect(heading(walk, t.competition.rivalTitle)).toBeVisible();
  await visit("rival editor");
  await tap(walk, button(walk, t.competition.done));
  await expect(heading(walk, t.competition.kinds.individual)).toBeVisible();
  await tap(walk, button(walk, t.competition.clearHills));
  await tap(walk, page.getByRole("checkbox", { name: t.competition.takesPart(t.competition.playerName(1)) }));
  await visit("competition setup, nobody and no hill");
  await tap(walk, button(walk, t.competition.selectAllHills));
  await tap(walk, page.getByRole("checkbox", { name: t.competition.doubleCup, exact: true }));
  await visit("competition setup, a double cup of every hill");
  await page.locator('input[type="file"]').setInputFiles({ name: "c.json", mimeType: "", buffer: Buffer.from("{}") });
  await expect(page.getByRole("status")).not.toHaveText("");
  await visit("competition setup, a file that is no competition");
  await tap(walk, button(walk, t.back));
  await openTeamSetup(walk);
  await visit("team setup");
  const team = t.competition.teamName(1);
  await tap(walk, page.getByRole("button", { name: new RegExp(`^${escaped(team)}`) }));
  await expect(heading(walk, team)).toBeVisible();
  await visit("team edit, jumpers and colours");
  await tap(walk, page.locator(".contest-member-row").first());
  await visit("team edit, a jumper open");
}

/** The button that takes the competition on: the first of the screen's menu. */
const wayOn = ({ page }: Walk): Locator => page.locator(".screen-actions > button").first();

/** Leaves the competition on the board for the menu, looking at the question first. */
async function leaveCompetition(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await tap(walk, button(walk, t.competition.leaveJump));
  await expect(heading(walk, t.competition.abandonQuestion)).toBeVisible();
  await visit("competition board, the question before leaving");
  await tap(walk, page.getByRole("button", { name: new RegExp(`^${escaped(t.competition.abandonLeave)}`) }));
  await expect(button(walk, t.menu.training)).toBeVisible();
}

/** A competition of one player against nobody, up to the player's first jump. */
async function playersBoard(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await openSetup(walk);
  await tap(walk, startingWith(walk, t.competition.start));
  await expect(wayOn(walk)).toBeVisible();
  await visit("competition board, start list");
  await leaveCompetition(walk);
  await visit("menu, with a kept competition");
  // With a competition kept, its menu row opens the resume screen; a new one asks before replacing it.
  await tap(walk, startingWith(walk, t.competition.kinds.individual));
  await expect(
    page.getByRole("heading", { name: t.competition.kinds.individual, exact: true, level: 1 }),
  ).toBeVisible();
  // The second heading names the hill: it never repeats the kind above it.
  await expect(page.locator(".contest-state-title")).not.toHaveText(t.competition.kinds.individual);
  await visit("resume, a saved competition");
  await tap(walk, page.getByRole("button", { name: new RegExp(`^${escaped(t.competition.newCompetition)}`) }));
  await expect(
    page.getByRole("heading", { name: t.competition.kinds.individual, exact: true, level: 1 }),
  ).toBeVisible();
  await visit("new competition, over a saved one");
  await tap(walk, startingWith(walk, t.competition.start));
  await expect(heading(walk, t.competition.replaceTitle)).toBeVisible();
  await visit("competition setup, the question before replacing");
  await tap(walk, page.getByRole("button", { name: new RegExp(`^${escaped(t.competition.replaceNo)}`) }));
  const boards = [t.competition.startList, t.competition.duringRound(1), t.competition.afterRound(1)];
  await expect(page.getByRole("table", { name: new RegExp(`^(${boards.map(escaped).join("|")})$`) })).toBeVisible();
}

/** A press that the jump takes: on the left pad of a touch screen (with tilt, its half), else on the picture. */
async function pressPicture(walk: Walk): Promise<void> {
  const { page, traits } = walk;
  const pad = page.locator(".touch-pad-left");
  const box = await ((await pad.isVisible()) ? pad : page.locator("canvas")).boundingBox();
  if (box === null) throw new Error("the picture of the jump has no box");
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await (traits.touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
}

const said = async ({ page }: Walk): Promise<string> => (await page.locator("p[aria-live]").textContent()) ?? "";

/** Starts a jump and lets it run with no more presses until the jumper has stopped. */
async function jump(walk: Walk, state: string): Promise<void> {
  const { page, traits, t } = walk;
  // Seeing the start announced, and not just anything, keeps a press that misses from passing as a jump.
  const started = (timeout?: number) =>
    expect.poll(() => said(walk), timeout === undefined ? {} : { timeout }).toBe(t.announcement.jumpStarted);
  if (traits.touch) {
    // Spaced so that a press is not repeated while its start is on the way.
    await expect(async () => {
      await pressPicture(walk);
      await started(START_WAIT_MS);
    }).toPass();
  } else {
    const box = await page.locator("canvas").boundingBox();
    if (box === null) throw new Error("the picture of the jump has no box");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await started();
    await page.mouse.up();
  }
  // The picture runs on the page's clock: a moment of it shows the inrun or the flight.
  await waitForPageTime(page, (await pageNow(page)) + UNDER_WAY_MS);
  await walk.visit(`${state}, under way`);
  await expect.poll(() => said(walk), { timeout: JUMP_TIMEOUT_MS }).not.toBe(t.announcement.jumpStarted);
  await walk.visit(`${state}, over`);
}

/** The button of the jump screen's menu that goes back to the picture, whatever it is called there. */
const backToPicture = ({ page }: Walk): Locator => page.locator(".resume-button");

/** Opens the menu of the jump screen, over a replay too. */
async function openJumpMenu(walk: Walk, replaying = false): Promise<void> {
  const { pause, pauseKeyName } = walk.t.jumpScreen;
  const name = walk.traits.touch ? (replaying ? walk.t.competition.menu : pause) : pauseKeyName;
  await tap(walk, button(walk, name));
  await expect(backToPicture(walk)).toBeVisible();
}

/** The player's jump of a competition, with its menu, and the results after it. */
async function competitionJump(walk: Walk): Promise<void> {
  const { t, visit } = walk;
  await playersBoard(walk);
  await tap(walk, wayOn(walk));
  await expect(walk.page.locator("canvas")).toBeVisible();
  await visit("competition jump");
  await openJumpMenu(walk);
  await visit("competition jump, menu");
  await tap(walk, backToPicture(walk));
  await jump(walk, "competition jump");
  const board = heading(walk, t.competition.kinds.individual);
  await expect(async () => {
    if (!(await board.isVisible())) await pressPicture(walk);
    await expect(board).toBeVisible({ timeout: 500 });
  }).toPass();
  await visit("competition board, after a jump");
}

/** A cup of computer jumpers alone over two hills: every board, the standings and the end. */
async function cup(walk: Walk, kind: "individual" | "team"): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  if (kind === "individual") await openSetup(walk);
  else await openTeamSetup(walk);
  await tap(walk, button(walk, t.competition.clearHills));
  const hillBoxes = page.locator(".contest-hill-group").getByRole("checkbox");
  await tap(walk, hillBoxes.nth(0));
  await tap(walk, hillBoxes.nth(1));
  if (kind === "individual") {
    await tap(walk, page.getByRole("checkbox", { name: t.competition.takesPart(t.competition.playerName(1)) }));
  } else {
    await tap(walk, page.getByRole("button", { name: new RegExp(`^${escaped(t.competition.teamName(1))}`) }));
    const control = page.getByRole("combobox", { name: t.competition.teamControl, exact: true });
    await control.selectOption("cpu");
    await tap(walk, button(walk, t.competition.done));
  }
  await tap(walk, startingWith(walk, t.competition.start));
  await expect(page.getByRole("table", { name: t.competition.afterRound(1) })).toBeVisible();
  await visit(`${kind} cup, first results`);
  const standings = heading(walk, t.competition.classification);
  for (let presses = 0; presses < PRESS_LIMIT && !(await standings.isVisible()); presses++) {
    await tap(walk, wayOn(walk));
  }
  await expect(standings).toBeVisible();
  await visit(`${kind} cup, standings`);
  await tap(walk, wayOn(walk));
  for (let presses = 0; presses < PRESS_LIMIT && !(await standings.isVisible()); presses++) {
    await tap(walk, wayOn(walk));
  }
  await expect(standings).toBeVisible();
  await visit(`${kind} cup, final standings`);
  for (let presses = 0; presses < PRESS_LIMIT && !(await page.locator(".cup-podium").isVisible()); presses++) {
    await tap(walk, wayOn(walk));
  }
  await expect(page.locator(".cup-podium")).toBeVisible();
  await visit(`${kind} cup, end`);
}

/** The jump screen of the built-in hill, from the menu. */
async function openBuiltInHill(walk: Walk): Promise<void> {
  const { t, page } = walk;
  await tap(walk, button(walk, t.menu.training));
  await expect(heading(walk, t.menu.training)).toBeVisible();
  await tap(walk, page.getByRole("button", { name: new RegExp(escaped(t.ownHills["own-3"])) }).first());
  if (phoneLayout(walk)) {
    await expect(button(walk, t.challenge.jump)).toBeVisible();
    await tap(walk, button(walk, t.challenge.jump));
  }
  await expect(page.locator("canvas")).toBeVisible();
}

/** The jump screen before a jump: its menu, the panels of the menu and the pause over the picture. */
async function beforeJump(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await visit("jump at the gate");
  await openJumpMenu(walk);
  await visit("jump menu");
  for (const [item, state] of [
    [t.menu.howTo, "jump menu, how to jump"],
    [t.jumpScreen.changeHill, "jump menu, the list of hills"],
  ] as const) {
    await tap(walk, button(walk, item));
    await visit(state);
    await tap(walk, button(walk, t.back));
  }
  await tap(walk, backToPicture(walk));
  // What another window taking the focus sends to the game.
  await page.evaluate(() => globalThis.dispatchEvent(new Event("blur")));
  const held = button(walk, t.jumpScreen.held(walk.traits.touch));
  await expect(held).toBeVisible();
  await visit("jump held");
  await tap(walk, held);
}

/** After a jump: the menu, keeping it, its replay and that replay's menu. */
async function replayOfJump(walk: Walk): Promise<void> {
  const { t, visit } = walk;
  await openJumpMenu(walk);
  await visit("jump menu, after a jump");
  await tap(walk, startingWith(walk, t.jumpScreen.replay.keepLast));
  await expect(walk.page.getByRole("status").filter({ hasText: t.jumpScreen.replay.keptLast })).toBeVisible();
  await visit("jump menu, the jump kept");
  await tap(walk, startingWith(walk, t.jumpScreen.replay.watch));
  await expect(walk.page.locator("canvas")).toBeVisible();
  await visit("replay of the last jump");
  await openJumpMenu(walk, true);
  await visit("replay of the last jump, menu");
  // The controls under the picture stay in the page as inert buttons, so the menu's own row is named.
  const menu = walk.page.getByRole("dialog", { name: t.jumpScreen.menuName });
  await tap(walk, menu.getByRole("button", { name: t.jumpScreen.replay.end, exact: true }));
}

/** The replay screen with a kept jump of this walk, and that replay opened from there. */
async function keptReplay(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await tap(walk, button(walk, t.menu.replays));
  const kept = page.getByRole("region", { name: t.replays.groups.kept });
  await expect(kept).toBeVisible();
  await visit("replays, with a kept jump");
  await tap(walk, kept.getByRole("button", { name: new RegExp(`^${escaped(t.replays.watch)}`) }));
  await expect(page.locator("canvas")).toBeVisible();
  await visit("replay from the replay screen");
  await openJumpMenu(walk, true);
  await visit("replay from the replay screen, menu");
}

async function trainingJump(walk: Walk): Promise<void> {
  await start(walk);
  await openBuiltInHill(walk);
  await beforeJump(walk);
  await jump(walk, "jump");
  await replayOfJump(walk);
  await keptReplay(walk);
}

/** Tilt steering where the browser asks first and gives the sensor: the question, then a jump steered by tilting. */
async function tiltedJump(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await screenOfMenu(walk, t.menu.settings, t.settings.title, "settings, with a motion sensor");
  await screenOfMenu(walk, t.menu.howTo, t.howTo.title, "how to jump by tilting");
  await openBuiltInHill(walk);
  await expect(page.getByText(t.jumpScreen.tiltQuestion)).toBeVisible();
  await visit("jump, the question about tilting");
  await tap(walk, button(walk, t.jumpScreen.tiltYes));
  await expect(startingWith(walk, t.jumpScreen.leftPadTilt)).toBeVisible();
  await visit("jump at the gate, tilting");
  await openJumpMenu(walk);
  await visit("jump menu, tilting");
  await tap(walk, button(walk, t.menu.howTo));
  await visit("jump menu, how to jump by tilting");
  await tap(walk, button(walk, t.back));
  await tap(walk, backToPicture(walk));
  await jump(walk, "jump, tilting");
}

/** What the jump screen says when the player allows tilting and the browser refuses the sensor. */
async function refusedSensor(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await openBuiltInHill(walk);
  await tap(walk, button(walk, t.jumpScreen.tiltYes));
  await expect(page.getByRole("status").filter({ hasText: t.settings.tiltRefused })).toBeVisible();
  await visit("jump, the motion sensor refused");
}

/** What the jump screen says when the sensor gives no readings. */
async function silentSensor(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await openBuiltInHill(walk);
  await expect(page.getByRole("status").filter({ hasText: t.jumpScreen.tiltNoSensor })).toBeVisible();
  await visit("jump, the motion sensor silent");
}

/** The daily challenge: today before and after a jump, a past day, the deletion and a server out of reach. */
async function dailyChallenge(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  const texts = t.challenge;
  await serveChallenge(page, await apiWithYesterdaysJump());
  await start(walk);
  await tap(walk, button(walk, t.menu.challenge));
  await expect(page.getByText(texts.empty)).toBeVisible();
  await visit("daily challenge");
  const calendar = startingWith(walk, texts.calendar);
  if ((await calendar.getAttribute("aria-expanded")) === "false") await tap(walk, calendar);
  await visit("daily challenge, the calendar unfolded");
  await tap(walk, startingWith(walk, texts.jump));
  await expect(page.getByText(texts.nameMissing)).toBeVisible();
  await visit("daily challenge, no name");
  await page.getByRole("textbox", { name: texts.name }).fill("Jussi");
  await tap(walk, startingWith(walk, texts.jump));
  await expect(page.locator("canvas")).toBeVisible();
  await visit("challenge jump");
  await openJumpMenu(walk);
  await visit("challenge jump, menu");
  await tap(walk, backToPicture(walk));
  await jump(walk, "challenge jump");
  await expect(async () => {
    if (!(await heading(walk, texts.title).isVisible())) await pressPicture(walk);
    await expect(heading(walk, texts.title)).toBeVisible({ timeout: 500 });
  }).toPass();
  await visit("daily challenge, after a jump");
  await tap(walk, button(walk, texts.tableOfDay));
  await expect(page.getByRole("table", { name: texts.tableOfDay })).toContainText("Jussi");
  await visit("daily challenge, the table of the day");
  await tap(walk, button(walk, t.back));
  // The day's result stays after the table; the way on to the days is its own button.
  await tap(walk, button(walk, texts.backToChallenge));
  await tap(walk, button(walk, texts.previousDay));
  await expect(button(walk, texts.watchJump(texts.placeName(1, "Jussi")))).toBeVisible();
  await visit("daily challenge, a past day");
  await tap(walk, button(walk, texts.keptData));
  await tap(walk, button(walk, texts.forget));
  await visit("daily challenge, the question before deleting");
  await tap(walk, button(walk, texts.confirmForget));
  await expect(page.getByText(texts.forgetting)).toHaveCount(0);
  await visit("daily challenge, after deleting");
  // An answer the game cannot read counts as none, and the browser logs no error for it.
  await page.route("**/api/challenge/**", (route) => route.fulfill({ body: "" }));
  await tap(walk, button(walk, texts.nextDay));
  await expect(page.getByText(texts.offlineTitle)).toBeVisible();
  await visit("daily challenge, no server");
}

export interface Tour {
  name: string;
  /** For a tour of tilt steering, which only a touch screen has: the motion sensor of its browser. */
  sensor?: "asks-grant" | "asks-deny" | "silent";
  walk: (stop: Stop) => Promise<void>;
}

const tour = (name: string, steps: (walk: Walk) => Promise<void>, sensor?: Tour["sensor"]): Tour => ({
  name,
  ...(sensor === undefined ? {} : { sensor }),
  walk: (stop) => steps({ ...stop, t: CATALOGS[stop.language] }),
});

export const INDIVIDUAL_CUP = tour("a cup", (walk) => cup(walk, "individual"));

/** The tour of the boards with the most names: those of four teams. */
export const TEAM_CUP = tour("a team cup", (walk) => cup(walk, "team"));

/** The screens of multiplayer rooms: the choice, the list, making a room, the room, a player, its report and settings. */
async function rooms(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  const world = roomWorld({ listMode: "empty", bots: ["Jussi"] });
  await serveRooms(page, world);
  await start(walk);
  await tap(walk, button(walk, t.menu.multiplayer));
  await expect(heading(walk, t.menu.multiplayer)).toBeVisible();
  await visit("multiplayer");
  await tap(walk, button(walk, t.rooms.mode.join));
  await expect(heading(walk, t.rooms.mode.join)).toBeVisible();
  await visit("join with a code");
  await tap(walk, button(walk, t.back));
  await tap(walk, button(walk, t.rooms.mode.list));
  await expect(page.getByText(t.rooms.list.empty)).toBeVisible();
  await visit("room list, empty");
  world.listMode = "ok";
  world.listed = [
    {
      id: "a".repeat(32),
      access: "open",
      name: null,
      hostName: null,
      hillId: "own-3",
      hillCount: 1,
      players: 2,
      places: 8,
      state: "waiting",
    },
  ];
  await tap(walk, button(walk, t.rooms.list.refresh));
  await expect(page.locator(".rooms-list-row")).toHaveCount(1);
  await visit("room list, a room");
  await tap(walk, button(walk, t.rooms.mode.make));
  await expect(heading(walk, t.rooms.make.subtitle)).toBeVisible();
  await page.getByRole("textbox", { name: t.rooms.yourName }).fill("Jussi");
  await visit("making a room");
  await tap(walk, button(walk, t.rooms.make.submit));
  await expect(page.locator(".rooms-code")).toBeVisible();
  await visit("the room as leader");
  await tap(walk, button(walk, t.rooms.chat.rules));
  await expect(heading(walk, t.rooms.chat.rules)).toBeVisible();
  await visit("chat rules");
  await tap(walk, button(walk, t.rooms.rules.accept));
  await expect(page.locator(".rooms-code")).toBeVisible();
  await tap(walk, page.locator(".rooms-players").getByRole("button").first());
  await expect(heading(walk, "Jussi #2")).toBeVisible();
  await visit("a player screen");
  await tap(walk, button(walk, t.rooms.player.report));
  await expect(heading(walk, t.rooms.player.report)).toBeVisible();
  await visit("reporting a message");
  await tap(walk, button(walk, t.back));
  await tap(walk, button(walk, t.back));
  await expect(page.locator(".rooms-code")).toBeVisible();
  await tap(walk, button(walk, t.rooms.room.settings));
  await expect(heading(walk, t.rooms.room.settings)).toBeVisible();
  await visit("room settings");
  await tap(walk, button(walk, t.back));
  await expect(page.locator(".rooms-code")).toBeVisible();
  await tap(walk, button(walk, t.rooms.room.leave));
  await expect(heading(walk, t.rooms.questions.leave)).toBeVisible();
  await visit("the question before leaving");
  await tap(walk, button(walk, t.rooms.questions.stay));
  await expect(page.locator(".rooms-code")).toBeVisible();
  await tap(walk, startingWith(walk, t.rooms.room.start));
  await expect(page.locator(".game canvas")).toBeVisible();
  await visit("the jump of a room");
  await jump(walk, "the jump of a room");
  const roomAction = page
    .locator(".touch-pad-left.main-action:visible, .after-jump-hints .hint-button.main-action:visible")
    .first();
  const ownDistance = page.locator(".rooms-own-distance");
  await expect(async () => {
    if (!(await ownDistance.isVisible())) await tap(walk, roomAction);
    await expect(ownDistance).toBeVisible({ timeout: 500 });
  }).toPass();
  const made = world.rooms.at(-1);
  if (made === undefined) throw new Error("the made room is gone");
  await visit("the room after a jump");
  finishRound(made);
  await expect(page.getByRole("table", { name: t.competition.afterRound(1) })).toBeVisible();
  await visit("the room between rounds");
  await tap(walk, button(walk, t.rooms.between.next));
  await expect(page.locator(".game canvas")).toBeVisible();
  finishRound(made);
  await expect(page.getByRole("table", { name: t.rooms.result.note })).toBeVisible();
  await visit("the room at the end");
  await tap(walk, button(walk, t.rooms.result.rematch));
  await expect(page.locator(".rooms-code")).toBeVisible();
  await page.goto("/?invalid=1#room=346793");
  await expect(heading(walk, t.menu.multiplayer)).toBeVisible();
  await expect(page.getByRole("textbox", { name: t.rooms.join.codeLabel })).toHaveValue("346793");
  const nameBox = page.getByRole("textbox", { name: t.rooms.yourName });
  if (await nameBox.isVisible()) await nameBox.fill("Jussi");
  await tap(walk, button(walk, t.rooms.join.submit));
  await expect(heading(walk, t.rooms.room.unreachableTitle)).toBeVisible();
  await visit("a room that cannot be reached");
}

/** The screens of turns on one device: the choice, the setup, the hand over, the board and the result. */
async function turns(walk: Walk): Promise<void> {
  const { t, page, visit } = walk;
  await start(walk);
  await tap(walk, button(walk, t.menu.multiplayer));
  await expect(page.getByRole("heading", { name: t.rooms.mode.turnsTitle, level: 2 })).toBeVisible();
  await visit("multiplayer");
  await tap(walk, button(walk, t.rooms.mode.turnsPick));
  await expect(page.locator("#turns-start")).toBeVisible();
  await visit("turns setup");
  const second = page.getByRole("checkbox", { name: t.competition.takesPart(t.competition.playerName(2)) });
  await tap(walk, second);
  await expect(second).not.toBeChecked();
  await visit("turns setup, one player");
  await tap(walk, second);
  await expect(second).toBeChecked();
  await tap(walk, startingWith(walk, t.turns.start));
  await expect(page.locator(".turns-current")).toBeVisible();
  await visit("turns, hand over");
  await tap(walk, button(walk, t.turns.table));
  await expect(page.getByRole("table", { name: t.competition.startList })).toBeVisible();
  await visit("turns, the board from the table");
  await tap(walk, button(walk, t.back));
  await expect(page.locator(".turns-current")).toBeVisible();

  await keepTurnsContest(page, turnsContest("between"));
  await tap(walk, button(walk, t.menu.multiplayer));
  await expect(page.getByRole("heading", { name: t.rooms.mode.turnsTitle, level: 2 })).toBeVisible();
  await tap(walk, button(walk, t.competition.resume));
  await expect(page.getByRole("table", { name: t.competition.afterRound(1) })).toBeVisible();
  await visit("turns, the board after the first round");
  await tap(walk, button(walk, t.competition.nextRound));
  await expect(page.locator(".turns-current")).toBeVisible();
  await visit("turns, hand over in the second round");

  await keepTurnsContest(page, turnsContest("finished"));
  await tap(walk, button(walk, t.menu.multiplayer));
  await expect(page.getByRole("heading", { name: t.rooms.mode.turnsTitle, level: 2 })).toBeVisible();
  await tap(walk, button(walk, t.competition.resume));
  await expect(page.getByText(t.turns.finalNote)).toBeVisible();
  await visit("turns, the result");
}

/** The tour of the screens with the least room for a word. */
export const ROOMS = tour("the screens of multiplayer rooms", rooms);

export const TOURS: readonly Tour[] = [
  tour("the menu and its screens", menuAndItsScreens),
  tour("the replay screen", replaysScreen),
  tour("the setup of a competition", competitionSetup),
  tour("a jump of a competition", competitionJump),
  INDIVIDUAL_CUP,
  TEAM_CUP,
  tour("a training jump and its replays", trainingJump),
  tour("a jump steered by tilting", tiltedJump, "asks-grant"),
  tour("a refused motion sensor", refusedSensor, "asks-deny"),
  tour("a silent motion sensor", silentSensor, "silent"),
  tour("the daily challenge", dailyChallenge),
  ROOMS,
  tour("turns on one device", turns),
];
