import type { Page } from "@playwright/test";
import { ROOM } from "../src/multiplayer/room-rules";
import { HUD_TOP_RIGHT_RESERVED_PX } from "../src/render/jump-view-hud";
import { announcement, press, storedSave, TEXT } from "./support/app";
import {
  centerOf,
  finishedOutcome,
  frameNow,
  jumpIntoFlight,
  playJump,
  startWithMouse,
  startWithTouch,
} from "./support/jump";
import { letGo } from "./support/frame-gate";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { jumpOverlayProblems } from "./support/layout-audit";
import {
  button,
  goOnFromJump,
  heading,
  joinAsOwn,
  joinByLink,
  joinRunningRound,
  ownStageRoom,
  pl,
  seat,
} from "./support/rooms-app";
import {
  addRoom,
  dropSockets,
  finishRound,
  forceRemove,
  roomChat,
  roomView,
  roomWorld,
  setPlayerFlying,
  setPlayerScore,
} from "./support/rooms-world";
import { SOFT_HYPHEN } from "./support/typeset-text";

const START = new RegExp(`^${pl.rooms.room.start}`);
const OWN_NAME = "Jussi";

/** A bot of the room by name, which the test set in flight or scored. */
function botOf(room: ReturnType<typeof addRoom>, name: string) {
  const player = room.playerByName(name);
  if (player === undefined) throw new TypeError(`no bot named ${name} in the room`);
  return player;
}

/** Leaves the gate of the running jump of a room. */
async function leaveTheGate(page: Page, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? startWithTouch(page, await centerOf(button(page, TEXT.leftPad))) : startWithMouse(page));
}

/** Opens the menu of the jump: by key on a computer, by the pause button on a phone. */
async function openJumpMenu(page: Page, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? press(button(page, TEXT.pause), traits) : page.keyboard.press("Escape"));
  await expect(page.getByText(pl.rooms.jump.roundGoesOn)).toBeVisible();
}

async function startRound(page: Page, traits: DeviceTraits): Promise<void> {
  await press(button(page, START), traits);
  await expect(page.getByRole("img", { name: /^Skok na skoczni/ })).toBeVisible();
}

/** Starts a round in the room on its own hill, with the jump open for the test to play. */
async function startOwnHillRound(page: Page, traits: DeviceTraits) {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  const jump = page.getByRole("img", { name: /^Skok na skoczni/ });
  return { world, room, jump };
}

test("one whole jump of a room reaches the server and the record under the room name, with the plate of the others", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola", "Hania"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  const plate = page.locator(".live-plate");
  await expect(plate).toBeVisible();
  await expect(plate).toHaveAttribute("aria-hidden", "true");
  // The two others, under the time left to leave the gate.
  await expect(plate.locator(".live-plate-row")).toHaveCount(3);
  await expect(plate.locator(".live-plate-row").first()).toContainText(pl.rooms.jump.timeToStart);
  await expect(plate).toContainText("Ola");
  await expect(plate).toContainText(pl.rooms.state.gate);
  const ola = botOf(room, "Ola");
  const hania = botOf(room, "Hania");
  setPlayerFlying(room, ola.id);
  await expect(plate).toContainText(pl.rooms.state.flying);
  setPlayerScore(room, hania.id, { distanceM: 95, points: 60, fell: false });
  await expect(plate).toContainText(/95/);
  expect(await jumpOverlayProblems(page)).toEqual([]);

  await playJump(page, traits);
  await expect.poll(() => world.messages.filter(({ message }) => message["type"] === "jump")).toHaveLength(1);
  await expect.poll(() => world.messages.filter(({ message }) => message["type"] === "phase")).toHaveLength(1);
  await expect.poll(() => room.playerByName(OWN_NAME)?.scores[0] ?? null).not.toBeNull();
  await goOnFromJump(page, traits);
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  await expect.poll(() => storedSave(page)).toMatchObject({ records: { "own-3": { holder: OWN_NAME } } });
});

test("a long name stays whole in the jump, the record, a report and what a screen reader hears", async ({
  page,
  traits,
}) => {
  const long = "Konstantynopolit";
  const other = "Wojciechowska";
  const world = roomWorld({ bots: [other] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, long);
  expect(await page.locator(".rooms-player-own .contest-entry-name").textContent()).toContain(SOFT_HYPHEN);

  roomChat(world, room, { id: "bot-1", name: other }, "Cześć");
  const live = page.locator(".rooms-chat-said");
  await expect(live).toContainText(`${other}: Cześć`);
  expect(await live.textContent()).not.toContain(SOFT_HYPHEN);

  await press(button(page, new RegExp(`^${other}`)), traits);
  await expect(heading(page, other, 2)).toBeVisible();
  await press(button(page, pl.rooms.player.report), traits);
  const link = page.locator(".rooms-report-line").first();
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  const body = decodeURIComponent((href ?? "").slice((href ?? "").indexOf("&body=") + 6));
  expect(body).toContain(other);
  expect(body).not.toContain(SOFT_HYPHEN);
  await press(button(page, pl.back), traits);
  await press(button(page, pl.back), traits);

  await startRound(page, traits);
  await playJump(page, traits);
  await expect.poll(() => room.playerByName(long)?.scores[0] ?? null).not.toBeNull();
  await goOnFromJump(page, traits);
  await expect.poll(() => storedSave(page)).toMatchObject({ records: { "own-3": { holder: long } } });
  const holder = await page.evaluate(() => {
    const raw = localStorage.getItem("telemark.save");
    if (raw === null) return "";
    const save: unknown = JSON.parse(raw);
    if (typeof save !== "object" || save === null) return "";
    const records: unknown = Reflect.get(save, "records");
    if (typeof records !== "object" || records === null) return "";
    const record: unknown = Reflect.get(records, "own-3");
    if (typeof record !== "object" || record === null) return "";
    const found: unknown = Reflect.get(record, "holder");
    return typeof found === "string" ? found : "";
  });
  expect(holder).toBe(long);
  expect(holder).not.toContain(SOFT_HYPHEN);
});

test("a connection lost in the air and back before the end keeps the jump and sends the jump once", async ({
  page,
  traits,
}) => {
  const { world, room, jump } = await startOwnHillRound(page, traits);
  await jumpIntoFlight(page, traits);
  dropSockets(room);
  await expect(jump).toBeVisible();
  await letGo(page);
  await finishedOutcome(page);
  await expect.poll(() => world.messages.filter(({ message }) => message["type"] === "jump")).toHaveLength(1);
  await expect.poll(() => room.playerByName(OWN_NAME)?.scores[0] ?? null).not.toBeNull();
  await goOnFromJump(page, traits);
  expect(world.messages.filter(({ message }) => message["type"] === "jump")).toHaveLength(1);
});

test("the round ends in the air: the jump goes on, then the room says the round ended and it does not count", async ({
  page,
  traits,
}) => {
  const { world, room, jump } = await startOwnHillRound(page, traits);
  await jumpIntoFlight(page, traits);
  await expect.poll(() => world.messages.some(({ message }) => message["type"] === "phase")).toBe(true);
  finishRound(room);
  await expect(jump).toBeVisible();
  await letGo(page);
  await finishedOutcome(page);
  await goOnFromJump(page, traits);
  await expect(page.getByText(pl.rooms.jump.roundEnded)).toBeVisible();
  await expect(page.getByText(pl.rooms.jump.notCounted)).toBeVisible();
});

test("a new round while the old jump is shown replaces the old jump with a fresh one", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  await leaveTheGate(page, traits);
  const oldFrame = await frameNow(page);
  room.startRound(2);
  await expect.poll(() => frameNow(page)).toBeLessThan(oldFrame);
  await expect(page.getByRole("img", { name: /^Skok na skoczni/ })).toBeVisible();
  await playJump(page, traits);
  await expect
    .poll(() =>
      world.messages.filter(({ message }) => message["type"] === "jump").map(({ message }) => message["round"]),
    )
    .toEqual([2]);
  await expect.poll(() => room.playerByName(OWN_NAME)?.scores[1] ?? null).not.toBeNull();
  expect(room.playerByName(OWN_NAME)?.scores[0] ?? null).toBeNull();
  await goOnFromJump(page, traits);
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
});

test("a player removed in the air sees the end of the room at once", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  await jumpIntoFlight(page, traits);
  const own = room.playerByName(OWN_NAME)?.id ?? "";
  forceRemove(room, own);
  await expect(page.getByText(pl.rooms.endReasons.removed)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Skok na skoczni/ })).toHaveCount(0);
});

test("leaving the room from the jump menu asks over the jump, staying keeps the open menu, leaving leaves", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  const jump = page.getByRole("img", { name: /^Skok na skoczni/ });
  await openJumpMenu(page, traits);
  await press(button(page, pl.rooms.room.leave), traits);
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await expect(jump).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  expect(
    await page.evaluate(() => {
      const active = document.activeElement;
      return active instanceof Element && active.closest(".game") !== null;
    }),
  ).toBe(false);
  // The resume button of the open menu behind the question is inert and cannot take the focus.
  const resume = button(page, TEXT.contestResumeJump);
  await expect(resume).toHaveCount(1);
  await resume.focus();
  await expect(resume).not.toBeFocused();
  // Escape closes the question first and leaves the open menu and the jump untouched.
  await page.keyboard.press("Escape");
  await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);
  await expect(page.getByText(pl.rooms.jump.roundGoesOn)).toBeVisible();
  await expect(jump).toBeVisible();

  // A link to another room asks the same way without taking the jump away.
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await expect(jump).toBeVisible();
  await press(button(page, pl.rooms.questions.stay), traits);
  await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);
  await expect(jump).toBeVisible();

  await press(button(page, pl.rooms.room.leave), traits);
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await press(button(page, pl.rooms.questions.confirmLeave), traits);
  await expect(heading(page, pl.rooms.mode.list, 2)).toBeVisible();
  await expect(jump).toHaveCount(0);
  expect(world.messages.some(({ message }) => message["type"] === "leave")).toBe(true);
});

test("a link to another room followed during a jump and stayed keeps the jump and its focus", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  const jump = page.getByRole("img", { name: /^Skok na skoczni/ });
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (canvas !== null) canvas.dataset["kept"] = "1";
  });
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await expect(jump).toBeVisible();
  await press(button(page, pl.rooms.questions.stay), traits);
  await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);
  await expect(jump).toHaveAttribute("data-kept", "1");
  await expect(jump).toBeFocused();
});

test("a device clock an hour off plays the room jump by the server's time", async ({ page, traits }) => {
  await page.addInitScript(() => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + 3_600_000;
  });
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  await playJump(page, traits);
  await expect.poll(() => room.playerByName(OWN_NAME)?.scores[0] ?? null).not.toBeNull();
  await goOnFromJump(page, traits);
  await expect(page.getByText(pl.rooms.jump.timeOver)).toHaveCount(0);
});

test("a late joiner goes to the room and is told from which round they jump", async ({ page, traits }) => {
  await joinRunningRound(page, traits, OWN_NAME);
  await expect(page.locator(".rooms-table")).toBeVisible();
  await expect(page.getByText(pl.rooms.jump.fromRound(2))).toBeVisible();
  await expect(page.locator(".rooms-own-distance")).toHaveCount(0);
  await expect(page.getByRole("img", { name: /^Skok na skoczni/ })).toHaveCount(0);
});

test("the menu stays open over the jump while the round goes on for the others", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  await openJumpMenu(page, traits);
  await expect(page.locator(".live-plate")).toHaveCount(0);
  await expect(announcement(page)).toHaveText("");
  const ola = botOf(room, "Ola");
  setPlayerFlying(room, ola.id);
  setPlayerScore(room, ola.id, { distanceM: 88, points: 50, fell: false });
  await expect(page.getByText(pl.rooms.jump.roundGoesOn)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Skok na skoczni/ })).toBeVisible();
  await press(button(page, TEXT.contestResumeJump), traits);
  await expect(page.getByText(pl.rooms.jump.roundGoesOn)).toBeHidden();
  await expect(page.locator(".live-plate")).toBeVisible();
  await expect(page.locator(".live-plate")).toContainText(/88/);
});

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Whether the plate keeps to the free places: outside the picture in a narrow upright window, else in the sky above
 * the inrun, beside the start light where the window is short and on the left side where it is tall.
 */
function plateHolds(shown: { canvas: Box; plate: Box }, width: number, height: number): boolean {
  const { canvas, plate } = shown;
  if (width <= 600 && height > width) return plate.bottom <= canvas.top + 1 || plate.top >= canvas.bottom - 1;
  const sky = plate.top >= canvas.top - 1 && plate.bottom <= canvas.top + (canvas.bottom - canvas.top) * 0.27;
  if (height <= 600) return sky && plate.right <= canvas.right - (canvas.right - canvas.left) * 0.14;
  return sky && plate.right <= canvas.left + width * 0.55;
}

/** How each row of the plate stands: on one line, inside the box, with what is left of a long name. */
function plateRows(page: Page) {
  return page.evaluate((softHyphen) => {
    const plate = document.querySelector(".live-plate") ?? document.documentElement;
    const box = plate.getBoundingClientRect();
    return Array.from(plate.querySelectorAll(".live-plate-row:not(.live-plate-rest)"), (row) => {
      const name = row.querySelector<HTMLElement>(".live-plate-name") ?? document.body;
      const state = row.querySelector<HTMLElement>(".live-plate-state") ?? document.body;
      const nameBox = name.getBoundingClientRect();
      const stateBox = state.getBoundingClientRect();
      const probe = document.createElement("span");
      probe.style.cssText = "position: absolute; visibility: hidden; white-space: nowrap";
      probe.textContent = `${name.textContent.replaceAll(softHyphen, "").slice(0, 6)}\u2026`;
      name.append(probe);
      const sixLettersPx = probe.getBoundingClientRect().width;
      probe.remove();
      const clipped = name.scrollWidth > name.clientWidth + 1;
      return {
        name: name.textContent.replaceAll(softHyphen, ""),
        state: state.textContent,
        oneLine: Math.abs(nameBox.top + nameBox.bottom - stateBox.top - stateBox.bottom) <= 4,
        inside:
          nameBox.left >= box.left - 0.5 && stateBox.right <= box.right + 0.5 && nameBox.right <= stateBox.left + 0.5,
        stateWhole: state.scrollWidth <= state.clientWidth + 1,
        readable:
          !clipped || (name.clientWidth >= sixLettersPx - 1 && getComputedStyle(name).textOverflow === "ellipsis"),
        clipped,
      };
    });
  }, SOFT_HYPHEN);
}

/** Names of the longest length the server lets in: wide letters, digits and words with and without places to divide. */
const WIDE_NAME = "W".repeat(16);
const DIGIT_NAME = "1234567890123456";
const OFFLINE_NAME = "M".repeat(16);
const PLATE_NAMES = [
  WIDE_NAME,
  DIGIT_NAME,
  OFFLINE_NAME,
  "Konstantynopolit",
  "bcdfghjklmnpqrst",
  "Przemys\u0142aw Wielk",
  "9876543210987654",
];

/** Where the plate and the picture of the jump stand. */
function plateAndPicture(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const rect = (document.querySelector(selector) ?? document.documentElement).getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    return { canvas: box(".game canvas"), plate: box(".live-plate") };
  });
}

/** What is wrong with the plate as it stands now; empty when its rows can be read and it keeps to its place. */
async function plateProblems(page: Page, width: number, height: number): Promise<string[]> {
  const rows = await plateRows(page);
  const shown = await plateAndPicture(page);
  return [
    ...rows
      .filter((row) => !row.oneLine || !row.inside || !row.stateWhole || !row.readable)
      .map((row) => `the row of ${row.name} cannot be read: ${JSON.stringify(row)}`),
    // A wide window has the room for the longest name; a phone cuts it with an ellipsis.
    ...rows.filter((row) => width >= 820 && row.clipped).map((row) => `the name ${row.name} is clipped`),
    ...(plateHolds(shown, width, height) ? [] : [`the plate is out of its place: ${JSON.stringify(shown)}`]),
    ...(await jumpOverlayProblems(page)),
  ];
}

/** A room jump with the plate full: a fall beside its distance, a flight, a lost connection and more players. */
async function openFullPlate(page: Page, traits: DeviceTraits): Promise<void> {
  const world = roomWorld({ bots: PLATE_NAMES });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  const plate = page.locator(".live-plate");
  await expect(plate).toBeVisible();
  // The time to start, two of the others and the count of the rest: the time takes the third one's line.
  await expect(plate.locator(".live-plate-row")).toHaveCount(4);
  await expect(plate).toContainText("+5");
  // The last to change stand first: the fall and the lost connection are the two shown on the gate.
  setPlayerFlying(room, botOf(room, DIGIT_NAME).id);
  botOf(room, OFFLINE_NAME).connected = false;
  roomView(room);
  setPlayerScore(room, botOf(room, WIDE_NAME).id, { distanceM: 188.25, points: 60, fell: true });
  await expect(plate).toContainText(pl.rooms.state.offline);
  await expect(plate).toContainText(pl.competition.fell);
}

for (const [width, height] of [
  [390, 844],
  [320, 568],
  [844, 390],
  [820, 1180],
  [1280, 800],
] as const) {
  test(`the plate of the others stands clear of every named part at ${width}x${height}`, async ({ page, traits }) => {
    await page.setViewportSize({ width, height });
    await openFullPlate(page, traits);
    expect(await plateProblems(page, width, height)).toEqual([]);
  });
}

// The two short windows with the least room: the plate stands beside the start light there. The smaller one
// has to cut the longest name, the other holds it whole.
for (const [width, height, cuts] of [
  [844, 390, false],
  [568, 320, true],
] as const) {
  test(`the number of a long name is never cut, clear of the wind and the lights at ${width}x${height}`, async ({
    page,
    traits,
  }) => {
    await page.setViewportSize({ width, height });
    const world = roomWorld();
    ownStageRoom(world, {
      hostSeat: seat({ id: "p-host", key: "host-key", name: "Ola", host: true }),
      others: [
        // The two longest states: a fall beside a distance of three digits, and a lost connection.
        seat({
          id: "p-one",
          key: "one-key",
          name: WIDE_NAME,
          scores: [{ distanceM: 188.25, points: 60, fell: true }, null],
        }),
        seat({ id: "p-two", key: "two-key", name: WIDE_NAME, connected: false }),
      ],
    });
    const picture = page.getByRole("img", { name: /^Skok na skoczni/ });
    await joinAsOwn(page, traits, "ACDEFG", world, OWN_NAME, undefined, picture);
    const row = page.locator(".live-plate-row").filter({ hasText: "#2" });
    await expect(row).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // The letters of the number against every box around them that cuts what sticks out of it.
    const seen = await row.evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node !== null && !(node.textContent ?? "").includes("#")) node = walker.nextNode();
      if (node === null) return { width: 0, cutBy: ["no number"], nameCut: false };
      const range = document.createRange();
      range.setStart(node, (node.textContent ?? "").indexOf("#"));
      range.setEnd(node, (node.textContent ?? "").length);
      const letters = range.getBoundingClientRect();
      const cutBy: string[] = [];
      for (let box = node.parentElement; box !== null && box !== element.parentElement; box = box.parentElement) {
        if (getComputedStyle(box).overflowX !== "visible" && letters.right > box.getBoundingClientRect().right + 0.5) {
          cutBy.push(box.className);
        }
      }
      const name = element.querySelector(".live-plate-name");
      return { width: letters.width, cutBy, nameCut: name !== null && name.scrollWidth > name.clientWidth + 1 };
    });
    expect(seen.cutBy).toEqual([]);
    expect(seen.width).toBeGreaterThan(0);
    expect(seen.nameCut).toBe(cuts);
    // The pause button is a named part; the wind box and the start light are drawn in the picture, and the
    // columns reserved for them begin with a gap of 4 left of the light, which is not the light.
    expect(await jumpOverlayProblems(page)).toEqual([]);
    const clearPx = await page.evaluate((reservedPx) => {
      const canvas = document.querySelector<HTMLCanvasElement>(".game canvas");
      const plate = document.querySelector(".live-plate");
      if (canvas === null || plate === null) return -1;
      const drawn = canvas.getBoundingClientRect();
      return drawn.right - (reservedPx * drawn.width) / canvas.width - plate.getBoundingClientRect().right;
    }, HUD_TOP_RIGHT_RESERVED_PX - 4);
    expect(clearPx).toBeGreaterThanOrEqual(0);
    // No text of the plate reaches past its edge: the states are never cut, so the plate has to hold them.
    const pastPx = await page.locator(".live-plate").evaluate((plate) => {
      const edge = plate.getBoundingClientRect().right;
      const parts = plate.querySelectorAll(".live-plate-name, .live-plate-number, .live-plate-state");
      return Math.max(...Array.from(parts, (part) => part.getBoundingClientRect().right - edge));
    });
    expect(pastPx).toBeLessThanOrEqual(0);
  });
}

// On a short screen the plate leaves in the air, which has a test of its own.
for (const [width, height] of [
  [390, 844],
  [820, 1180],
  [1280, 800],
] as const) {
  test(`the plate stays clear of every named part in the air at ${width}x${height}`, async ({ page, traits }) => {
    await page.setViewportSize({ width, height });
    await openFullPlate(page, traits);
    await jumpIntoFlight(page, traits);
    await expect(page.locator(".game.in-flight")).toBeVisible();
    await expect(page.locator(".live-plate")).toBeVisible();
    expect(await plateProblems(page, width, height)).toEqual([]);
  });
}

test("a plate that gets its first row during the jump stands at its place", async ({ page, traits }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const world = roomWorld();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  // Alone on the gate the plate holds the time to start and nothing else.
  await expect(page.locator(".live-plate-row")).toHaveText([new RegExp(`^${pl.rooms.jump.timeToStart}`)]);
  room.players.push(seat({ id: "p-later", key: "later-key", name: "Ola" }));
  roomView(room);
  await expect(page.locator(".live-plate-row")).toHaveCount(2);
  const place = await page.locator(".live-plate").evaluate((plate) => plate.style.getPropertyValue("--plate-left"));
  expect(place).not.toBe("");
  expect(await plateProblems(page, 1280, 800)).toEqual([]);
});

test("the plate keeps its width as the seconds to start lose a digit", async ({ page, traits }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world, OWN_NAME);
  await startRound(page, traits);
  const plate = page.locator(".live-plate");
  const seconds = plate.locator(".live-plate-time .live-plate-state");
  await expect(seconds).toBeVisible();
  // The round is cut short, so that the time to start has two digits for a moment.
  room.roundEndsAtMs = Date.now() + ROOM.JUMP_ROOM_MS + 12_000;
  roomView(room);
  await expect(seconds).toHaveText(pl.rooms.countdown.seconds(11));
  const widthPx = () => plate.evaluate((element) => element.getBoundingClientRect().width);
  const twoDigitsPx = await widthPx();
  await expect(seconds).toHaveText(pl.rooms.countdown.seconds(9));
  // Within a pixel: the engines round the sum of the letters differently.
  expect(await widthPx()).toBeCloseTo(twoDigitsPx, 0);
});

/** The touch pads whose words do not fit them. */
function squeezedPads(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll(".touch-pad"))
      .filter((pad) => pad.scrollHeight > pad.clientHeight + 1)
      .map((pad) => pad.textContent),
  );
}

for (const [width, height] of [
  [320, 568],
  [844, 390],
] as const) {
  test(`the plate leaves a short screen in the air and comes back after a fall at ${width}x${height}`, async ({
    page,
    traits,
  }) => {
    await page.setViewportSize({ width, height });
    await openFullPlate(page, traits);
    // A computer has no pads: on a phone they must be there for the check of their words to say anything.
    expect((await page.locator(".touch-pad:visible").count()) > 0).toBe(traits.touch);
    expect(await squeezedPads(page)).toEqual([]);
    await jumpIntoFlight(page, traits);
    await expect(page.locator(".game.in-flight")).toBeVisible();
    await expect(page.locator(".live-plate")).toBeHidden();
    expect(await squeezedPads(page)).toEqual([]);
    expect(await jumpOverlayProblems(page)).toEqual([]);
    // Nothing is pressed for the landing, so the jumper falls.
    await letGo(page);
    expect((await finishedOutcome(page)).kind).toBe("fell");
    await expect(page.locator(".live-plate")).toBeVisible();
    expect(await squeezedPads(page)).toEqual([]);
    expect(await plateProblems(page, width, height)).toEqual([]);
  });
}
