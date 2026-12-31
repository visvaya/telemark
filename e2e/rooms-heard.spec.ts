// What the screens of rooms and turns show is also said, in an order that makes sense to someone who cannot see it.
import type { Page } from "@playwright/test";
import { ROOM } from "../src/multiplayer/room-rules";
import { openMenu, press, TEXT } from "./support/app";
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
import { addRoom, dropSockets, finishRound, roomChat, roomWorld, serveRooms } from "./support/rooms-world";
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

test("what is being typed in the chat does not jump when the round opens", async ({ page, traits }) => {
  const { world, room } = await joinAsGuest(page, traits);
  const chat = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await chat.pressSequentially("cze");
  room.startRound(1);
  await expect(page.getByRole("img", { name: JUMP_PICTURE })).toBeVisible();
  const leftGate = () => world.messages.some(({ message }) => message["type"] === "phase");
  // The typing goes on into the jump: Z would start it.
  for (let letter = 0; letter < 6; letter += 1) {
    await page.keyboard.press("z", { delay: 50 });
    await pause(page, 150);
  }
  expect(leftGate()).toBe(false);
  await pause(page, 1200);
  await page.keyboard.press("z", { delay: 100 });
  await expect.poll(leftGate).toBe(true);
});
