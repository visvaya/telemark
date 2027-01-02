// What a player reads on the room screens, measured in boxes: whole names, clear columns, nothing over anything else.
import type { Page } from "@playwright/test";
import type { ListedRoomView } from "../src/multiplayer/room-list";
import { ROOM } from "../src/multiplayer/room-rules";
import type { LanguageId } from "../src/text/language";
import { press } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { layoutProblems } from "./support/layout-audit";
import {
  button,
  expectAxe,
  joinAsOwn,
  joinByLink,
  openRooms,
  OWN_PLAYER_ID,
  ownStageRoom,
  pl,
  seat,
} from "./support/rooms-app";
import { addRoom, finishRound, roomView, roomWorld, serveRooms } from "./support/rooms-world";
import { SOFT_HYPHEN } from "./support/typeset-text";

const SIZES = [
  [320, 568],
  [390, 844],
  [844, 390],
  [820, 1180],
  [1280, 800],
] as const;

/** Names of the longest length the server lets in, one of them with no place to divide it. */
const LONG = "Konstantynopolit";
const SPACED = "Przemysław Wielk";
const WIDE = "WWWWWWWWWWWWWWWW";

interface LobbyRow {
  name: string;
  nameLines: number;
  nameRight: number;
  nameFirstBottom: number;
  nameColour: string;
  stateTop: number;
  stateLeft: number;
  stateRight: number;
  stateColour: string;
  arrowColour: string;
}

/** The boxes of the lobby: each player's name and state, and what shares their right edge. */
function lobby(page: Page) {
  return page.evaluate(() => {
    const element = (selector: string, root: ParentNode = document) =>
      root.querySelector<HTMLElement>(selector) ?? document.documentElement;
    const right = (selector: string) => element(selector).getBoundingClientRect().right;
    // The boxes of the text itself: a box around a word would count as a line of its own.
    const lineBoxes = (node: Element) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(text);
        rects.push(...Array.from(range.getClientRects()).filter((rect) => rect.width > 1));
      }
      return rects;
    };
    const grey = document.createElement("span");
    grey.style.color = "var(--tone-grey)";
    element(".screen").append(grey);
    const greyColour = getComputedStyle(grey).color;
    grey.remove();
    const rows = Array.from(document.querySelectorAll(".rooms-players .row"), (row): LobbyRow => {
      const name = element(".contest-entry-name", row);
      const state = element(".row-value", row);
      const lines = lineBoxes(name);
      const stateBox = state.getBoundingClientRect();
      const arrow = row.querySelector("svg");
      return {
        name: name.textContent,
        nameLines: new Set(lines.map((rect) => Math.round(rect.top))).size,
        nameRight: Math.max(...lines.map((rect) => rect.right)),
        nameFirstBottom: lines[0]?.bottom ?? 0,
        nameColour: getComputedStyle(name).color,
        stateTop: stateBox.top,
        stateLeft: stateBox.left,
        stateRight: stateBox.right,
        stateColour: getComputedStyle(state).color,
        arrowColour: arrow === null ? "" : getComputedStyle(arrow).color,
      };
    });
    return {
      rows,
      greyColour,
      countRight: right(".rooms-side .fold-heading .row-value"),
      accessRight: right(".rooms-code-access"),
      fieldRight: right(".rooms-chat-input"),
      fieldWidth: element(".rooms-chat-input").getBoundingClientRect().width,
      chatWidth: element(".rooms-chat").getBoundingClientRect().width,
    };
  });
}

async function openLobby(page: Page, traits: DeviceTraits): Promise<void> {
  const world = roomWorld({ bots: [LONG, "Ola", "Hania", SPACED, WIDE, "Marek", "Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world);
  await expect(page.locator(".rooms-players .row")).toHaveCount(8);
  const away = room.players.find((player) => player.name === "Marek");
  if (away !== undefined) away.connected = false;
  roomView(room);
  await expect(page.locator(".rooms-players")).toContainText(pl.rooms.state.offline);
}

/** A name takes two lines at most; on a phone the words for leading the room after the leader's have a line of their own. */
const mostLines = (name: string | null, width: number) =>
  width < 480 && name?.endsWith(pl.rooms.room.host("")) === true ? 3 : 2;

/** What is wrong with the lobby's boxes; empty when a player can read it. */
function lobbyProblems(shown: Awaited<ReturnType<typeof lobby>>, width: number): string[] {
  const off = (a: number, b: number) => Math.abs(a - b) > 1;
  const rows = shown.rows.flatMap((row) =>
    [
      row.nameLines > mostLines(row.name, width) && "takes too many lines",
      row.stateTop >= row.nameFirstBottom && "has the state under the first line",
      row.nameRight > row.stateLeft + 0.5 && "runs into the state",
      row.stateColour !== shown.greyColour && "has a state that is not grey",
      off(row.stateRight, shown.countRight) && "has the state off the right edge",
    ]
      .filter((problem) => problem !== false)
      .map((problem) => `${row.name} ${problem}`),
  );
  const own = shown.rows.find((row) => row.arrowColour !== "");
  const rest = [
    own?.nameColour !== own?.arrowColour && "the own row is not in the colour of its arrow",
    own === undefined && "no row is marked as the player's",
    off(shown.fieldWidth, shown.chatWidth) && "the chat field is narrower than the chat",
    off(shown.fieldRight, shown.countRight) && "the chat field ends off the right edge",
    // In one column the code line ends on the same edge; in two it heads the other column.
    width < 1100 && off(shown.accessRight, shown.countRight) && "the code line ends off the right edge",
  ].filter((problem) => problem !== false);
  return [...rows, ...rest];
}

for (const [width, height] of SIZES) {
  test(`the lobby keeps names whole and one right edge at ${width}x${height}`, async ({ page, traits }) => {
    await page.setViewportSize({ width, height });
    await openLobby(page, traits);
    const shown = await lobby(page);
    expect(lobbyProblems(shown, width), JSON.stringify(shown)).toEqual([]);
  });
}

/** Text at twice its size: the styles set sizes in pixels, so each element's size is doubled in place. */
async function doubleText(page: Page): Promise<void> {
  await page.evaluate(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>("body *"));
    const sizes = elements.map((element) => Number(getComputedStyle(element).fontSize.replace("px", "")));
    elements.forEach((element, at) => element.style.setProperty("font-size", `${(sizes[at] ?? 0) * 2}px`, "important"));
  });
}

test("the lobby at twice the text size shows names in words and the whole code", async ({ page, traits }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openLobby(page, traits);
  await doubleText(page);
  const shown = await lobby(page);
  for (const row of shown.rows) expect(row.nameLines, row.name).toBeLessThanOrEqual(3);
  const code = await page.locator(".rooms-code").evaluate((element) => ({
    hidden: element.scrollWidth - element.clientWidth,
    right: element.getBoundingClientRect().right,
  }));
  expect(code.hidden).toBeLessThanOrEqual(1);
  expect(code.right).toBeLessThanOrEqual(390);
});

/** The result table: how wide it is, how close its texts come and whether the headings stand over their values. */
function resultTable(page: Page) {
  return page.evaluate(() => {
    const element = (selector: string) => document.querySelector(selector) ?? document.documentElement;
    const table = element(".rooms-table");
    const textBoxes = (node: Element) => {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      for (let text = walker.nextNode(); text !== null; text = walker.nextNode()) {
        // A text kept for screen readers alone sits in a box of one pixel.
        if ((text.parentElement?.getBoundingClientRect().width ?? 0) <= 1) continue;
        const range = document.createRange();
        range.selectNodeContents(text);
        rects.push(...Array.from(range.getClientRects()).filter((rect) => rect.width > 1));
      }
      return rects;
    };
    // Two texts on one line with less than a column gap between them.
    const meet = (first: DOMRect[], second: DOMRect[]) =>
      first.some((a) =>
        second.some(
          (b) =>
            Math.abs(a.top + a.bottom - b.top - b.bottom) < 16 && Math.max(b.left - a.right, a.left - b.right) < 15.5,
        ),
      );
    const tight = Array.from(table.querySelectorAll("tr"))
      .filter((row) => {
        const cells = Array.from(row.children, (cell) => textBoxes(cell));
        return cells.some((first, at) => cells.slice(at + 1).some((second) => meet(first, second)));
      })
      .map((row) => row.textContent);
    const rightOf = (cell: Element) => Math.max(...textBoxes(cell).map((rect) => rect.right));
    const astray = [".contest-jump-1", ".contest-jump-2", ".contest-total"].flatMap((column) => {
      const head = element(`.rooms-table thead ${column}`);
      if (textBoxes(head).length === 0) return [];
      return Array.from(table.querySelectorAll(`tbody ${column}`))
        .filter((cell) => Math.abs(rightOf(cell) - rightOf(head)) > 1.5)
        .map((cell) => `${column}: ${cell.textContent}`);
    });
    const names = Array.from(table.querySelectorAll(".rooms-table-name"), (name) => ({
      name: name.textContent,
      lines: new Set(textBoxes(name).map((rect) => Math.round(rect.top))).size,
    }));
    const falls = Array.from(table.querySelectorAll(".contest-fell"), (fell) => {
      const distance = fell.parentElement?.querySelector(".contest-distance") ?? fell;
      return Math.abs(textBoxes(fell)[0]?.top ?? 0) - Math.abs(textBoxes(distance)[0]?.top ?? 0);
    });
    const primary = element(".rooms-primary").getBoundingClientRect();
    const box = table.getBoundingClientRect();
    const label = element(".rooms-winner-label").getBoundingClientRect();
    const winner = element(".rooms-winner");
    return {
      short: Math.round(primary.width - box.width),
      tight,
      astray,
      names,
      falls,
      winnerGapPx: winner.getBoundingClientRect().top - label.bottom,
      winnerSizePx: Number(getComputedStyle(winner).fontSize.replace("px", "")),
    };
  });
}

for (const [width, height] of SIZES) {
  test(`the result table has clear columns over the whole column at ${width}x${height}`, async ({ page, traits }) => {
    await page.setViewportSize({ width, height });
    const fall = { distanceM: 188.25, points: 210, fell: true };
    const world = roomWorld();
    const others = [LONG, WIDE, SPACED].map((name, at) =>
      seat({ id: `p-${at}`, key: `key-${at}`, name, scores: [fall, fall] }),
    );
    ownStageRoom(world, { phase: "finished", ownScores: [fall, { distanceM: 90, points: 214, fell: false }], others });
    await joinAsOwn(page, traits, "ACDEFG", world);
    await expect(page.getByRole("table", { name: pl.rooms.result.note })).toBeVisible();
    const shown = await resultTable(page);
    const seen = JSON.stringify(shown);
    expect(Math.abs(shown.short), seen).toBeLessThanOrEqual(1);
    expect(shown.tight, seen).toEqual([]);
    expect(shown.astray, seen).toEqual([]);
    for (const { name, lines } of shown.names)
      expect(lines, `${name}: ${seen}`).toBeLessThanOrEqual(mostLines(name, width));
    for (const offset of shown.falls) expect(Math.abs(offset), seen).toBeLessThanOrEqual(2);
    expect(shown.winnerGapPx, seen).toBeLessThanOrEqual(4);
    expect(shown.winnerSizePx, seen).toBeGreaterThanOrEqual(40);
  });
}

function listed(
  id: string,
  access: ListedRoomView["access"],
  name: string,
  hostName: string,
  players: number,
): ListedRoomView {
  return {
    id: id.repeat(32),
    access,
    name,
    hostName,
    players,
    places: 8,
    hillId: "own-3",
    hillCount: 1,
    state: "waiting",
  };
}

const LISTED: ListedRoomView[] = [
  listed("a", "open", "Piątkowe skoki", "Ola", 3),
  listed("b", "closed", "Klub Orlik", "Trener", 6),
  listed("c", "open", LONG, SPACED, 8),
  listed("d", "open", WIDE, WIDE, 2),
];

/** The boxes of the room list: the headings and, for each room, its five facts. */
function roomList(page: Page) {
  return page.evaluate(() => {
    const boxes = (root: Element, selectors: string[]) =>
      selectors.map((selector) => {
        const element = root.querySelector(selector) ?? document.documentElement;
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = Array.from(range.getClientRects()).filter((rect) => rect.width > 1);
        return {
          left: element.getBoundingClientRect().left,
          textLeft: Math.min(...lines.map((rect) => rect.left)),
          textRight: Math.max(...lines.map((rect) => rect.right)),
          top: Math.min(...lines.map((rect) => rect.top)),
          firstBottom: lines[0]?.bottom ?? 0,
          colour: getComputedStyle(element).color,
        };
      });
    const fields = ["name", "leader", "hill", "players", "state"].map((field) => `.rooms-list-${field}`);
    const head = Array.from(document.querySelectorAll(".rooms-list-head span"), (span) => {
      return span.getBoundingClientRect().left;
    });
    const rows = Array.from(document.querySelectorAll(".rooms-list-row"), (row) => ({
      full: row.getAttribute("aria-disabled") === "true",
      colour: getComputedStyle(row).color,
      contentRight:
        row.getBoundingClientRect().right -
        Number(getComputedStyle(row).paddingRight.replace("px", "")) -
        Number(getComputedStyle(row).borderRightWidth.replace("px", "")),
      fields: boxes(row, fields),
    }));
    return { head, rows };
  });
}

type ListRow = Awaited<ReturnType<typeof roomList>>["rows"][number];

/** A wide list: each fact starts under its heading and ends before the next one. */
function columnProblems(row: ListRow, head: number[]): string[] {
  return row.fields.flatMap((field, at) => {
    const next = row.fields[at + 1];
    return [
      Math.abs(field.textLeft - (head[at] ?? 0)) > 1 && `column ${at} is not under its heading`,
      // A column filled to its end still stands apart from the next one.
      next !== undefined && next.textLeft - field.textRight < 24 && `column ${at} stands close to the next`,
    ].filter((problem) => problem !== false);
  });
}

/** A narrow list: places on the first line and state on the second, both on the right, clear of the rest. */
function stackedProblems(row: ListRow): string[] {
  const [name, leader, hill, players, state] = row.fields;
  if (!name || !leader || !hill || !players || !state) return ["a row lacks a field"];
  const off = (right: number) => Math.abs(right - row.contentRight) > 2;
  return [
    off(players.textRight) && "the places are not in the right column",
    off(state.textRight) && "the state is not in the right column",
    players.top >= name.firstBottom && "the places are under the first line",
    state.top <= players.top && "the state is not under the places",
    name.textRight >= players.textLeft && "the name runs into the places",
    Math.max(leader.textRight, hill.textRight) >= state.textLeft && "the leader or hill runs into the state",
  ].filter((problem) => problem !== false);
}

/** A full room is unavailable as a whole, but its leader and hill can still be read. */
function fullRoomProblems(row: ListRow): string[] {
  const [name, leader] = row.fields;
  return [
    row.full && name?.colour !== row.colour && "a full room is named like an open one",
    row.full && leader?.colour === row.colour && "the leader of a full room is as dim as the row",
  ].filter((problem) => problem !== false);
}

function listProblems(shown: Awaited<ReturnType<typeof roomList>>, width: number): string[] {
  return shown.rows.flatMap((row, at) =>
    [...(width >= 1280 ? columnProblems(row, shown.head) : stackedProblems(row)), ...fullRoomProblems(row)].map(
      (problem) => `room ${at}: ${problem}`,
    ),
  );
}

for (const [width, height] of SIZES) {
  test(`the room list keeps each fact in its column at ${width}x${height}`, async ({ page, traits }) => {
    await page.setViewportSize({ width, height });
    await serveRooms(page, roomWorld({ listed: LISTED }));
    await openRooms(page, traits);
    await press(button(page, pl.rooms.mode.list), traits);
    await expect(page.locator(".rooms-list-row")).toHaveCount(LISTED.length);
    const shown = await roomList(page);
    expect(listProblems(shown, width), JSON.stringify(shown)).toEqual([]);
  });
}

test("a long state text leaves a full room most of its width for the name at 320x568", async ({ page, traits }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await serveRooms(page, roomWorld({ listed: LISTED }));
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.list), traits);
  const full = page.locator('.rooms-list-row[aria-disabled="true"]');
  // The German text of a full room is the longest a state has in the rows.
  await full.locator(".rooms-list-state").evaluate((element, text) => {
    element.replaceChildren(text);
  }, CATALOGS.de.rooms.list.full);
  const share = await full.evaluate((row) => {
    const name = row.querySelector(".rooms-list-name")?.getBoundingClientRect().width ?? 0;
    return name / row.getBoundingClientRect().width;
  });
  expect(share).toBeGreaterThanOrEqual(0.4);
});

/** Names of the longest length the server lets in: wide letters, digits, words with and without places to divide. */
const EIGHT = [LONG, WIDE, "1234567890123456", SPACED, "M".repeat(16), "bcdfghjklmnpqrst", "9876543210987654"];

/**
 * Words divided at the end of a line although they would fit a line by themselves: a name with its number and role
 * breaks at a space first.
 */
function wordsSplitEarly(page: Page, within = ".screen-frame"): Promise<string[]> {
  return page.evaluate(
    ({ softHyphen, root }) => {
      const problems: string[] = [];
      const walker = document.createTreeWalker(document.querySelector(root) ?? document.body, 4);
      /** The box whose lines the text runs in. */
      const lineHolder = (element: Element): Element =>
        getComputedStyle(element).display.startsWith("inline") && element.parentElement !== null
          ? lineHolder(element.parentElement)
          : element;
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const parent = node.parentElement;
        // The label of an action is prose, divided as on every button of the game; a row of the list holds names.
        if (parent?.closest(".sr-only, option, .main-action:not(.rooms-list-row)") !== null) continue;
        for (const { 0: word, index } of (node.textContent ?? "").matchAll(/[^ ]+/gu)) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          const tops = new Set(Array.from(range.getClientRects(), (rect) => Math.round(rect.top)));
          if (tops.size < 2) continue;
          const holder = lineHolder(parent);
          const style = getComputedStyle(holder);
          const line =
            holder.clientWidth -
            Number(style.paddingLeft.replace("px", "")) -
            Number(style.paddingRight.replace("px", ""));
          const probe = document.createElement("span");
          probe.style.cssText = "position: absolute; white-space: nowrap";
          probe.textContent = word.replaceAll(softHyphen, "");
          parent.append(probe);
          const whole = probe.getBoundingClientRect().width;
          probe.remove();
          if (whole <= line)
            problems.push(`"${probe.textContent}" in .${holder.className} is divided although a line holds it`);
        }
      }
      return problems;
    },
    { softHyphen: SOFT_HYPHEN, root: within },
  );
}

async function expectReadable(page: Page, screen: string): Promise<void> {
  await expectAxe(page, screen);
  expect(await layoutProblems(page), `layout problems on "${screen}"`).toEqual([]);
  expect(await wordsSplitEarly(page), `words divided on "${screen}"`).toEqual([]);
}

const JUMPED = { distanceM: 188.25, points: 210, fell: true };

/** The other seven of a full room; the first half of them has jumped both rounds. */
const sevenSeats = (jumped: number) =>
  EIGHT.map((name, at) =>
    seat({ id: `p-${at}`, key: `key-${at}`, name, ...(at < jumped ? { scores: [JUMPED, JUMPED] } : {}) }),
  );

const NARROWEST = [
  [320, 568, "pl", "pl-PL"],
  [320, 568, "de", "de-DE"],
  [390, 844, "pl", "pl-PL"],
  [820, 1180, "pl", "pl-PL"],
  [1280, 800, "pl", "pl-PL"],
] as const;

for (const [width, height, language, locale] of NARROWEST) {
  test.describe(`a full room with the longest names at ${width}x${height} in ${language}`, () => {
    test.use({ locale, viewport: { width, height } });
    const t = CATALOGS[language];

    test("shows the list whole", async ({ page, traits }) => {
      await serveRooms(
        page,
        roomWorld({ listed: EIGHT.map((name, at) => listed(String(at), "open", name, EIGHT[6 - at] ?? name, 8)) }),
      );
      await page.goto("/");
      await press(button(page, t.menu.multiplayer), traits);
      await press(button(page, t.rooms.mode.list), traits);
      await expect(page.locator(".rooms-list-row")).toHaveCount(EIGHT.length);
      await expectReadable(page, "the list");
    });

    for (const phase of ["lobby", "round", "between", "finished"] as const) {
      test(`shows the ${phase} screen whole`, async ({ page, traits }) => {
        await openFullRoom(page, traits, phase, t);
        await expect(page.locator(phase === "lobby" ? ".rooms-players .row" : ".rooms-table")).not.toHaveCount(0);
        await expectReadable(page, phase);
      });
    }
  });
}

/** A full room in a phase, led by the page player under a name with a number. */
async function openFullRoom(
  page: Page,
  traits: DeviceTraits,
  phase: "lobby" | "round" | "between" | "finished",
  catalog = pl,
): Promise<void> {
  const world = roomWorld();
  const own = seat({
    id: OWN_PLAYER_ID,
    key: "k".repeat(43),
    name: "Gracz 1",
    host: true,
    ...(phase === "lobby" ? {} : { scores: [JUMPED, phase === "finished" ? JUMPED : null] }),
  });
  const jumped = { lobby: 0, round: 4, between: 7, finished: 7 }[phase];
  addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillId: "own-3",
    phase,
    round: phase === "finished" ? 2 : 1,
    hostId: own.id,
    players: [own, ...sevenSeats(jumped)],
    ...(phase === "round"
      ? { roundSeed: 1234, roundStartsAtMs: Date.now(), roundEndsAtMs: Date.now() + ROOM.ROUND_MS }
      : {}),
  });
  await joinAsOwn(page, traits, "ACDEFG", world, "Gracz 1", catalog);
}

test("the leader's lobby at twice the text size keeps words whole and the chat's placeholder", async ({
  page,
  traits,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFullRoom(page, traits, "lobby");
  // At the size a player starts with, a hint that fits is as large as what is typed.
  await page.setViewportSize({ width: 1280, height: 844 });
  const sizes = await page.locator(".rooms-chat-input").evaluate((input) => ({
    typed: getComputedStyle(input).fontSize,
    hint: getComputedStyle(input, "::placeholder").fontSize,
  }));
  expect(sizes.hint).toBe(sizes.typed);
  await page.setViewportSize({ width: 390, height: 844 });
  await doubleText(page);
  // The room code at twice the size is wider than the screen and takes two lines.
  expect((await layoutProblems(page)).filter((problem) => !problem.includes('class="rooms-code"'))).toEqual([]);
  const hints = Object.entries(CATALOGS).map(
    ([language, catalog]) => [language, catalog.rooms.chat.placeholder] as const,
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await cutHints(page, hints), `hints cut off at ${width} px`).toEqual([]);
  }
});

/** Of the hints, those that the chat field would show only in part, with the pixels that miss. */
function cutHints(page: Page, hints: readonly (readonly [string, string])[]): Promise<string[]> {
  return page.locator(".rooms-chat-input").evaluate((input, texts) => {
    const style = getComputedStyle(input);
    const room =
      input.clientWidth - Number(style.paddingLeft.replace("px", "")) - Number(style.paddingRight.replace("px", ""));
    const probe = document.createElement("span");
    probe.style.cssText = "position: absolute; white-space: nowrap";
    probe.style.font = style.font;
    probe.style.letterSpacing = style.letterSpacing;
    document.body.append(probe);
    const cut = texts.flatMap(([language, text]) => {
      // The field as it stands in that language: its size follows from the length of its hint and its letters.
      input.setAttribute("lang", language);
      probe.lang = language;
      input.style.setProperty("--hint-chars", String(text.length));
      const hint = getComputedStyle(input, "::placeholder");
      probe.style.fontSize = hint.fontSize;
      probe.textContent = text;
      const missing = probe.getBoundingClientRect().width - room;
      return missing > 1 ? [`${text}: ${Math.round(missing)} px at ${hint.fontSize}`] : [];
    });
    probe.remove();
    return cut;
  }, hints);
}

test("the row of a ready leader breaks before the role, not inside a word", async ({ page, traits }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const world = roomWorld();
  const host = seat({ id: "p-host", key: "h".repeat(43), name: "Ola", host: true, ready: true });
  addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3", hostId: host.id, players: [host] });
  await joinByLink(page, traits, "ACDEFG", world);
  await expect(page.locator(".rooms-players .contest-entry")).toHaveCount(2);
  expect(await wordsSplitEarly(page, ".rooms-players")).toEqual([]);
});

test("the chat keeps one width while the others jump, between the rounds and at the end", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the chat stands beside the table in a computer's window");
  await page.setViewportSize({ width: 1280, height: 800 });
  const world = roomWorld();
  const room = ownStageRoom(world, { ownScores: [JUMPED, JUMPED], others: sevenSeats(3) });
  await joinAsOwn(page, traits, "ACDEFG", world);
  const widthOfChat = async () => (await page.locator(".rooms-side").boundingBox())?.width;
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  const waiting = await widthOfChat();
  finishRound(room);
  await expect(page.getByRole("table", { name: pl.competition.afterRound(1) })).toBeVisible();
  const between = await widthOfChat();
  await press(button(page, pl.rooms.between.next), traits);
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  finishRound(room);
  await expect(page.getByRole("table", { name: pl.rooms.result.note })).toBeVisible();
  expect([waiting, between, await widthOfChat()]).toEqual([320, 320, 320]);
});

/** A browser locale of each language of the game. */
const LOCALES: readonly (readonly [LanguageId, string])[] = [
  ["pl", "pl-PL"],
  ["en", "en-US"],
  ["de", "de-DE"],
  ["nb", "nb-NO"],
  ["sl", "sl-SI"],
  ["fi", "fi-FI"],
  ["fr", "fr-FR"],
  ["ja", "ja-JP"],
  ["cs", "cs-CZ"],
  ["sk", "sk-SK"],
];

for (const [language, locale] of LOCALES) {
  test.describe(`the new room form in ${language}`, () => {
    test.use({ locale });

    test("keeps its places whole above the bar at 1280x800", async ({ page, traits }) => {
      test.skip(!traits.desktop, "a computer's window");
      const t = CATALOGS[language];
      await page.setViewportSize({ width: 1280, height: 800 });
      await serveRooms(page, roomWorld());
      await page.goto("/");
      await press(button(page, t.menu.multiplayer), traits);
      await press(button(page, t.rooms.mode.make), traits);
      const places = await page.locator(".rooms-stepper-row").boundingBox();
      const bar = await page.locator(".screen-bar").boundingBox();
      expect(places).not.toBeNull();
      expect((places?.y ?? 0) + (places?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
    });
  });
}
