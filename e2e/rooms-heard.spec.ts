// What the screens of rooms and turns show is also said, in an order that makes sense to someone who cannot see it.
import type { Page } from "@playwright/test";
import { ROOM } from "../src/multiplayer/room-rules";
import { effectsRun, openMenu, press, TEXT } from "./support/app";
import { expect, test, type DeviceTraits } from "./support/fixtures";
import { centerOf, playJump, startWithMouse, startWithTouch } from "./support/jump";
import {
  button,
  goOnFromJump,
  heading,
  joinAsOwn,
  joinByLink,
  joinRunningRound,
  openRooms,
  ownStageRoom,
  pl,
  seat,
} from "./support/rooms-app";
import { addRoom, dropSockets, finishRound, roomChat, roomView, roomWorld, serveRooms } from "./support/rooms-world";
import { keepTurnsContest, openMultiplayer, turnsContest } from "./support/turns";

const START = new RegExp(`^${pl.rooms.room.start}`);

async function leaveTheGate(page: Page, traits: DeviceTraits): Promise<void> {
  await (traits.touch ? startWithTouch(page, await centerOf(button(page, TEXT.leftPad))) : startWithMouse(page));
}

const pause = (page: Page, ms: number) =>
  page.evaluate((time) => new Promise<void>((resolve) => setTimeout(resolve, time)), ms);
const JUMP_PICTURE = /^Skok na skoczni/;
const HOST = () => seat({ id: "p-host", key: "host-key", name: "Ola", host: true });

/** Marks the statuses on the page now: a text that arrives in one of them arrives in a region already known. */
async function markStatuses(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const status of document.querySelectorAll('[role="status"]'))
      if (status instanceof HTMLElement) status.dataset["before"] = "";
  });
}

const saidBefore = (page: Page, text: string) => page.locator('[role="status"][data-before]').filter({ hasText: text });

/** A room in the lobby led by another player, with the page player in it. */
async function joinAsGuest(page: Page, traits: DeviceTraits) {
  const world = roomWorld();
  const host = HOST();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3", hostId: host.id, players: [host] });
  await joinByLink(page, traits, "ACDEFG", world);
  return { world, room, host };
}

test("a lost connection and its return are said in a status that was on the page before", async ({ page, traits }) => {
  const { room } = await joinAsGuest(page, traits);
  await markStatuses(page);
  dropSockets(room);
  await expect(saidBefore(page, pl.rooms.room.reconnecting)).toHaveCount(1);
  await expect(saidBefore(page, pl.rooms.room.reconnected)).toHaveCount(1);
  await expect(page.getByText(pl.rooms.room.reconnecting)).toHaveCount(0);
});

test("a change of the count of the ready is said in a status that was on the page before", async ({ page, traits }) => {
  await joinAsGuest(page, traits);
  await markStatuses(page);
  // The host counts as ready while connected: the own box makes it two of two.
  await press(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck }), traits);
  await expect(saidBefore(page, pl.rooms.room.readyCount(2, 2))).toHaveCount(1);
});

test("the phase is said when it changes, not on every entry of the room screen", async ({ page, traits }) => {
  const world = roomWorld();
  ownStageRoom(world, { phase: "finished" });
  await joinAsOwn(page, traits, "ACDEFG", world);
  const status = page.getByRole("status");
  await effectsRun(page);
  await expect(status.filter({ hasText: pl.rooms.result.note })).toHaveCount(0);
  await press(button(page, pl.rooms.result.rematch), traits);
  await expect(status.filter({ hasText: pl.rooms.room.lobbyBack })).toHaveCount(1);
  await press(button(page, pl.rooms.room.settings), traits);
  await expect(heading(page, pl.rooms.room.settings, 2)).toBeVisible();
  await press(button(page, pl.back), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
  await effectsRun(page);
  await expect(status.filter({ hasText: pl.rooms.room.lobbyBack })).toHaveCount(0);
});

test("the count of the ready is not said in a phase that does not show it", async ({ page, traits }) => {
  const world = roomWorld();
  const room = ownStageRoom(world, { phase: "between", hostSeat: HOST() });
  await joinAsOwn(page, traits, "ACDEFG", world);
  room.players.push(seat({ id: "p-later", key: "later-key", name: "Zosia" }));
  roomView(room);
  await expect(page.getByText("Zosia").first()).toBeAttached();
  await effectsRun(page);
  const anyCount = new RegExp(pl.rooms.room.readyCount(0, 0).replaceAll("0", String.raw`\d+`));
  await expect(page.getByRole("status").filter({ hasText: anyCount })).toHaveCount(0);
});

test("a line of the chat is said with the chat folded", async ({ page, traits }) => {
  const { world, room, host } = await joinAsGuest(page, traits);
  await press(button(page, new RegExp(`^${pl.rooms.room.chat}`)), traits);
  await expect(page.getByRole("textbox", { name: pl.rooms.chat.field })).toHaveCount(0);
  await markStatuses(page);
  roomChat(world, room, host, "Dzień dobry");
  await expect(saidBefore(page, "Dzień dobry")).toHaveCount(1);
});

test("the line that two players are needed is said in a status that stays", async ({ page, traits }) => {
  await openMenu(page);
  await openMultiplayer(page, traits);
  await press(button(page, pl.rooms.mode.turnsPick), traits);
  await expect(page.locator("#turns-start")).toBeVisible();
  await markStatuses(page);
  await press(page.getByRole("checkbox", { name: "Gracz 2" }), traits);
  await expect(saidBefore(page, pl.turns.needTwo)).toHaveCount(1);
});

test("chat turned off and a silenced player are said when it happens", async ({ page, traits }) => {
  const { room } = await joinAsGuest(page, traits);
  await markStatuses(page);
  room.chatOn = false;
  roomView(room);
  await expect(saidBefore(page, pl.rooms.chat.off)).toHaveCount(1);
  for (const own of room.players.filter((player) => player.name === "Jussi")) own.silenced = true;
  room.chatOn = true;
  roomView(room);
  await expect(saidBefore(page, pl.rooms.chat.silenced)).toHaveCount(1);
});

test("a refreshed list of rooms says how many it shows", async ({ page, traits }) => {
  const listed = {
    id: "a".repeat(32),
    access: "open" as const,
    name: "Piątkowe skoki",
    hostName: "Ola",
    hillId: "own-3",
    hillCount: 1,
    players: 3,
    places: 8,
    state: "waiting" as const,
  };
  await serveRooms(page, roomWorld({ listed: [listed] }));
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.list), traits);
  await expect(page.locator(".rooms-list-row")).toHaveCount(1);
  await markStatuses(page);
  await press(button(page, pl.rooms.list.refresh), traits);
  await expect(saidBefore(page, `${pl.rooms.list.barName} 1`)).toHaveCount(1);
});

test("the state of another player is a status on the screen about them", async ({ page, traits }) => {
  await joinAsGuest(page, traits);
  await press(button(page, /^Ola/), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await expect(page.locator(".rooms-stack > p.note")).toHaveRole("status");
});

test("the fields a room cannot be entered without say that they are required", async ({ page, traits }) => {
  await serveRooms(page, roomWorld());
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.join), traits);
  for (const name of [pl.rooms.join.codeLabel, pl.rooms.yourName])
    await expect(page.getByRole("textbox", { name })).toHaveAttribute("aria-required", "true");
  await press(button(page, pl.back), traits);
  await press(button(page, pl.rooms.mode.make), traits);
  await expect(page.getByRole("textbox", { name: pl.rooms.yourName })).toHaveAttribute("aria-required", "true");
  await expect(page.getByRole("textbox", { name: pl.rooms.make.roomName })).toHaveAttribute("aria-required", "false");
});

test("the screen of turns that still loads has its line read with the heading", async ({ page, traits }) => {
  // The screens of turns are never answered for, so the frame that waits for them stays.
  await page.route("**/assets/turns-entry*", () => undefined);
  await openMenu(page);
  await openMultiplayer(page, traits);
  await press(button(page, pl.rooms.mode.turnsPick), traits);
  await expect(heading(page, pl.menu.multiplayer)).toHaveAccessibleDescription(pl.turns.loading);
});

test("the screen of rooms that still loads has its line read with the heading", async ({ page, traits }) => {
  // The screens of rooms are never answered for, so the frame that waits for them stays.
  await page.route("**/assets/rooms-entry*", () => undefined);
  await openMenu(page);
  await press(button(page, pl.menu.multiplayer), traits);
  await expect(heading(page, pl.menu.multiplayer)).toHaveAccessibleDescription(pl.rooms.loader.waiting);
});

test("the focus on the heading after a jump tells the own distance, then the own row", async ({ page, traits }) => {
  const world = roomWorld();
  const room = ownStageRoom(world, {
    hostSeat: HOST(),
    ownScores: [{ distanceM: 92.5, points: 118.5, fell: false }, null],
  });
  await joinAsOwn(page, traits, "ACDEFG", world);
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
  await expect(heading(page, pl.menu.multiplayer)).toHaveAccessibleDescription(/92,50/);
  finishRound(room);
  await expect(page.getByText(pl.rooms.between.byItself)).toBeVisible();
  await expect(heading(page, pl.menu.multiplayer)).toHaveAccessibleDescription(/Jussi.*92,50.*118,5/);
});

test("the focus on the heading tells why there was no jump", async ({ page, traits }) => {
  await joinRunningRound(page, traits, "Jussi");
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
  await expect(heading(page, pl.menu.multiplayer)).toHaveAccessibleDescription(pl.rooms.jump.fromRound(2));
});

test("a refusal of the jump that comes later is said in a status that was on the page before", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, START), traits);
  await expect(page.getByRole("img", { name: JUMP_PICTURE })).toBeVisible();
  await playJump(page, traits);
  await goOnFromJump(page, traits);
  await expect(page.locator(".rooms-table")).toBeVisible();
  await markStatuses(page);
  room.refuse(room.playerByName("Jussi")?.key ?? "", "tooFast");
  await expect(saidBefore(page, pl.rooms.endReasons.tooFast)).toHaveCount(1);
});

/** Every part of a table that does not state its role, which a style that lays the table out as a grid takes away. */
const PARTS_WITHOUT_ROLE =
  "thead:not([role=rowgroup]), tbody:not([role=rowgroup]), tr:not([role=row]), " +
  "thead th:not([role=columnheader]), tbody th:not([role=rowheader]), td:not([role=cell])";

/** The cells of the header row that are taken out of the page, so a screen reader counts fewer headers than cells. */
const removedHeaders = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("table thead th"))
      .filter((cell) => getComputedStyle(cell).display === "none")
      .map((cell) => cell.className),
  );

test("the table of a room states its roles and keeps every header on the narrowest phone", async ({ page, traits }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const world = roomWorld();
  ownStageRoom(world, {
    phase: "finished",
    hostSeat: HOST(),
    ownScores: [
      { distanceM: 92.5, points: 118.5, fell: false },
      { distanceM: 88, points: 110, fell: true },
    ],
  });
  await joinAsOwn(page, traits, "ACDEFG", world);
  const table = page.getByRole("table", { name: pl.rooms.result.note });
  await expect(table).toHaveAttribute("role", "table");
  await expect(table.locator(PARTS_WITHOUT_ROLE)).toHaveCount(0);
  await expect(table.getByRole("columnheader")).toHaveCount(5);
  await expect(table.getByRole("row").nth(1).getByRole("cell")).toHaveCount(4);
  await expect(table.getByRole("row").nth(1).getByRole("rowheader")).toHaveCount(1);
  expect(await removedHeaders(page)).toEqual([]);
});

test("the table of turns keeps every header on the narrowest phone", async ({ page, traits }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openMenu(page);
  await keepTurnsContest(page, turnsContest("finished"));
  await openMultiplayer(page, traits);
  await press(button(page, pl.competition.resume), traits);
  await expect(page.locator(".turns-result-table")).toBeVisible();
  expect(await removedHeaders(page)).toEqual([]);
  const winner = page.locator(".turns-winner");
  await expect(winner).toBeFocused();
  await expect(winner).toHaveAccessibleDescription(pl.screenBar.winner);
});

test("a row of the list of rooms names the leader and pauses after the room", async ({ page, traits }) => {
  const world = roomWorld({
    listed: [
      {
        id: "a".repeat(32),
        access: "open",
        name: "Piątkowe skoki",
        hostName: "Ola",
        hillId: "own-3",
        hillCount: 1,
        players: 3,
        places: 8,
        state: "waiting",
      },
    ],
  });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.list), traits);
  const leader = `Piątkowe skoki ?, ${pl.rooms.list.columns.leader} ?Ola`;
  await expect(page.locator(".rooms-list-row")).toHaveAccessibleName(new RegExp(leader));
});

test("the screen of a new room starts at its heading, with the fields after it", async ({ page, traits }) => {
  await serveRooms(page, roomWorld());
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.make), traits);
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
  await expect(heading(page, pl.menu.multiplayer)).toHaveAccessibleDescription(pl.rooms.make.subtitle);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("textbox", { name: pl.rooms.yourName })).toBeFocused();
});

test("the safe answer of a question tells what the other one does", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  addRoom(world, { code: "ACDEFG", access: "hidden", hillId: "own-3" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, pl.rooms.room.leave), traits);
  const stay = button(page, pl.rooms.questions.stay);
  await expect(stay).toBeFocused();
  await expect(stay).toHaveAccessibleDescription(pl.rooms.questions.leaveLeader);
});

test("the gate says the time to start once on entering and once when 15 s are left", async ({ page, traits }) => {
  test.slow();
  const world = roomWorld();
  const room = ownStageRoom(world, { hostSeat: HOST() });
  room.roundEndsAtMs = Date.now() + ROOM.JUMP_ROOM_MS + 22_000;
  await joinAsOwnAtGate(page, traits, world);
  const said = page.getByRole("status").filter({ hasText: pl.rooms.jump.timeToStart });
  const row = page.locator(".live-plate-row").filter({ hasText: pl.rooms.jump.timeToStart });
  await expect(said).toHaveText(new RegExp(`^${pl.rooms.jump.timeToStart} (1[6-9]|2[0-2]) s$`));
  const first = await said.innerText();
  await expect(row).toBeVisible();
  await expect(said).toHaveText(`${pl.rooms.jump.timeToStart} ${pl.rooms.countdown.seconds(15)}`, { timeout: 10_000 });
  expect(first).not.toContain(" 15 s");
  await expect(row).toContainText(pl.rooms.countdown.seconds(12), { timeout: 10_000 });
  await expect(said).toHaveText(`${pl.rooms.jump.timeToStart} ${pl.rooms.countdown.seconds(15)}`);
  // The time runs out on the gate: the room says so.
  await expect(page.locator(".rooms-table")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(pl.rooms.jump.timeOver)).toBeVisible();
  await expect(said).toHaveCount(0);
});

test("the time to start leaves the screen once the jumper has left the gate", async ({ page, traits }) => {
  const world = roomWorld();
  ownStageRoom(world, { hostSeat: HOST() });
  await joinAsOwnAtGate(page, traits, world);
  const row = page.locator(".live-plate-row").filter({ hasText: pl.rooms.jump.timeToStart });
  await expect(row).toBeVisible();
  await leaveTheGate(page, traits);
  await expect.poll(() => world.messages.some(({ message }) => message["type"] === "phase")).toBe(true);
  await expect(row).toHaveCount(0);
});

/** Joins a room whose round runs as a player who has not jumped, which opens the jump. */
async function joinAsOwnAtGate(page: Page, traits: DeviceTraits, world: ReturnType<typeof roomWorld>): Promise<void> {
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi", pl, page.getByRole("img", { name: JUMP_PICTURE }));
}

/**
 * Types in the chat while the round opens, Z after Z, until the jump shows: its keys are kept from the first one on,
 * however slow the machine. Returns whether the jumper has left the gate.
 */
async function typeIntoTheJump(page: Page, traits: DeviceTraits): Promise<() => boolean> {
  const { world, room } = await joinAsGuest(page, traits);
  await page.getByRole("textbox", { name: pl.rooms.chat.field }).pressSequentially("cze");
  const picture = page.getByRole("img", { name: JUMP_PICTURE });
  await page.keyboard.press("z");
  room.startRound(1);
  await expect
    .poll(
      async () => {
        await page.keyboard.press("z", { delay: 50 });
        return picture.isVisible();
      },
      { intervals: [150] },
    )
    .toBe(true);
  return () => world.messages.some(({ message }) => message["type"] === "phase");
}

/** Z again and again, which would start the jump, with the pause in milliseconds after each. */
async function pressZ(page: Page, times: number, pauseMs: number): Promise<void> {
  for (let count = 0; count < times; count += 1) {
    await page.keyboard.press("z", { delay: 50 });
    await pause(page, pauseMs);
  }
}

test("what is being typed in the chat does not jump when the round opens", async ({ page, traits }) => {
  const leftGate = await typeIntoTheJump(page, traits);
  // The gate takes a start only about a second after the jump shows: the presses go on well past that.
  await pressZ(page, 8, 150);
  expect(leftGate()).toBe(false);
  await pause(page, 1200);
  await page.keyboard.press("z", { delay: 100 });
  await expect.poll(leftGate).toBe(true);
});

test("a key pressed again and again starts the jump four seconds after it opened at the latest", async ({
  page,
  traits,
}) => {
  // Timed in the page: from the jump coming on to the first key that reaches it.
  await page.addInitScript(() => {
    let openedAtMs = 0;
    new MutationObserver(() => {
      if (openedAtMs === 0 && document.querySelector(".game canvas") !== null) openedAtMs = performance.now();
    }).observe(document, { childList: true, subtree: true });
    // A key that is held never gets this far: it is stopped on its way down.
    addEventListener("keydown", (event) => {
      if (openedAtMs !== 0 && event.key === "z")
        document.documentElement.dataset["passedMs"] ??= String(event.timeStamp - openedAtMs);
    });
  });
  const leftGate = await typeIntoTheJump(page, traits);
  // Some six seconds with no second without a key.
  await pressZ(page, 40, 100);
  await expect.poll(leftGate).toBe(true);
  const passedMs = Number(await page.locator("html").getAttribute("data-passed-ms"));
  expect(passedMs).toBeGreaterThan(0);
  // Four seconds and the time between two keys, with room for a slow machine; five seconds would be over it.
  expect(passedMs).toBeLessThan(4700);
});
