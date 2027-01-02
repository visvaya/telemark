import { ROOM } from "../src/multiplayer/room-rules";
import { effectsRun, holdEnterInto, openMenu, press } from "./support/app";
import { expect, test } from "./support/fixtures";
import {
  button,
  heading,
  joinAsOwn,
  joinByLink,
  openRooms,
  openUnreachableRoom,
  ownStageRoom,
  OWN_PLAYER_ID,
  pl,
  refuseAccessChangeAndGoBack,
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
  serveRooms,
  setPlayerScore,
} from "./support/rooms-world";

/** A player of the fake room by name, which the test set in flight or scored. */
function playerNamed(room: ReturnType<typeof addRoom>, name: string) {
  const player = room.playerByName(name);
  if (player === undefined) throw new TypeError(`no player named ${name} in the room`);
  return player;
}

for (const [title, code] of [
  ["a leader removed with another player opens a link to another room on the join screen without a question", "JHKMPQ"],
  ["a leader removed with another player opens a link to the same room on the join screen", "ACDEFG"],
] as const) {
  test(title, async ({ page, traits }) => {
    const world = roomWorld({ bots: ["Ola"] });
    const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
    await joinByLink(page, traits, "ACDEFG", world);
    const own = room.players.find((player) => player.name === "Jussi");
    forceRemove(room, own?.id ?? "");
    await expect(page.getByText(pl.rooms.endReasons.removed)).toBeVisible();
    await page.evaluate((nextCode) => {
      globalThis.location.hash = `#room=${nextCode}`;
    }, code);
    await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
    await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue(code);
    await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);
  });
}

test("back from the end of a room opens the join screen with a link that was waiting on a question", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  const own = room.players.find((player) => player.name === "Jussi");
  forceRemove(room, own?.id ?? "");
  await expect(page.getByText(pl.rooms.endReasons.removed)).toBeVisible();
  await press(button(page, pl.back), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue("JHKMPQ");
});

test("a control that vanishes leaves the focus on its neighbour", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    banned: [
      { id: "b1", name: "Marek" },
      { id: "b2", name: "Tomek" },
    ],
  });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, /^Ola/), traits);
  await press(button(page, pl.rooms.player.silence), traits);
  await expect(button(page, pl.rooms.player.unsilence)).toBeFocused();
  await press(button(page, pl.back), traits);
  await press(button(page, pl.rooms.room.settings), traits);
  await press(page.locator(".rooms-banned button").first(), traits);
  await expect(page.locator(".rooms-banned button").first()).toBeFocused();
  await press(page.locator(".rooms-banned button").first(), traits);
  await expect(page.getByRole("button", { name: new RegExp(`^${pl.rooms.settings.banned}`) })).toBeFocused();
  expect(room.banned).toHaveLength(0);
});

test("only the first screen of a link visit skips the focus on entry", async ({ page, traits }) => {
  const world = roomWorld();
  await serveRooms(page, world);
  await page.goto("/#room=ACDEFG");
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(heading(page, pl.menu.multiplayer)).not.toBeFocused();
  await press(button(page, pl.back), traits);
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
});

test("a refused chat line and a reconnect end the wait, and one held line is counted again after the release", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Pierwsza");
  await input.press("Enter");
  await expect(heading(page, pl.rooms.chat.rules, 2)).toBeVisible();
  await press(button(page, pl.rooms.rules.accept), traits);

  world.chatRefusal = "chatTooFast";
  await input.press("Enter");
  await expect(page.getByText(pl.rooms.chat.refusal.chatTooFast)).toBeVisible();
  await expect(input).toHaveValue("Pierwsza");

  world.holdChat = true;
  await input.press("Enter");
  await expect.poll(() => world.heldChats.length).toBe(1);
  await input.fill("Druga");
  await input.press("Enter");
  expect(world.heldChats).toHaveLength(1);
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Druga" })).toHaveCount(0);
  world.releaseChats();
  expect(world.heldChats).toHaveLength(0);
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Pierwsza" })).toHaveCount(1);
  await expect(input).toHaveValue("Druga");

  await input.fill("Trzecia");
  await input.press("Enter");
  await expect.poll(() => world.heldChats.length).toBe(1);
  dropSockets(room);
  await expect(page.getByText(pl.rooms.room.reconnecting)).toBeVisible();
  await expect(page.getByText(pl.rooms.room.reconnecting)).toHaveCount(0);
  world.heldChats = [];
  world.holdChat = false;
  await expect(input).toHaveValue("Trzecia");
  await input.press("Enter");
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Trzecia" })).toHaveCount(1);
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Pierwsza" })).toHaveCount(1);
});

test("two equal chat refusals in a row are shown and announced again, and the next line is accepted", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Pierwsza");
  await input.press("Enter");
  await expect(heading(page, pl.rooms.chat.rules, 2)).toBeVisible();
  await press(button(page, pl.rooms.rules.accept), traits);

  const refusalBox = page.locator(".rooms-chat > div[role='status']");
  world.chatRefusal = "chatTooFast";
  await input.press("Enter");
  await expect(page.getByText(pl.rooms.chat.refusal.chatTooFast)).toBeVisible();
  await page.evaluate(() => {
    const box = document.querySelector(".rooms-chat > div[role='status']");
    Reflect.set(globalThis, "__refusalChanges", 0);
    if (box !== null) {
      new MutationObserver(() => {
        Reflect.set(globalThis, "__refusalChanges", Number(Reflect.get(globalThis, "__refusalChanges")) + 1);
      }).observe(box, { childList: true, subtree: true, characterData: true });
    }
  });

  world.chatRefusal = "chatTooFast";
  await input.press("Enter");
  await expect.poll(() => world.messages.filter(({ message }) => message["type"] === "chat").length).toBe(2);
  await expect(refusalBox.getByText(pl.rooms.chat.refusal.chatTooFast)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Number(Reflect.get(globalThis, "__refusalChanges"))))
    .toBeGreaterThanOrEqual(2);

  await input.fill("Druga");
  await input.press("Enter");
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Druga" })).toHaveCount(1);
  await expect(input).toHaveValue("");
  await expect(page.getByText(pl.rooms.chat.refusal.chatTooFast)).toHaveCount(0);
});

test("a stored chat line whose echo was lost comes back once after reconnect and clears the field", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Zapisana");
  await input.press("Enter");
  await expect(heading(page, pl.rooms.chat.rules, 2)).toBeVisible();
  await press(button(page, pl.rooms.rules.accept), traits);

  world.holdChat = true;
  await input.press("Enter");
  await expect.poll(() => world.heldChats.length).toBe(1);
  dropSockets(room);
  world.releaseChats();
  await expect(page.getByText(pl.rooms.room.reconnecting)).toBeVisible();
  await expect(page.getByText(pl.rooms.room.reconnecting)).toHaveCount(0);
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Zapisana" })).toHaveCount(1);
  await expect(input).toHaveValue("");
  world.holdChat = false;
});

test("a chat line sent with a trailing space clears the field", async ({ page, traits }) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Cześć ");
  await input.press("Enter");
  await expect(heading(page, pl.rooms.chat.rules, 2)).toBeVisible();
  await press(button(page, pl.rooms.rules.accept), traits);
  await input.press("Enter");
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Cześć" })).toHaveCount(1);
  await expect(input).toHaveValue("");
});

test("the reconnecting line is on every screen of a room and a question stays when nothing was sent", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, /^Ola/), traits);
  await press(button(page, pl.rooms.player.remove), traits);
  await expect(heading(page, pl.rooms.questions.remove("Ola"), 2)).toBeVisible();
  world.rooms = world.rooms.filter((one) => one !== room);
  dropSockets(room);
  await expect(page.getByText(pl.rooms.room.reconnecting)).toBeVisible();
  await expect(heading(page, pl.rooms.questions.remove("Ola"), 2)).toBeVisible();
  await press(button(page, pl.rooms.questions.yesRemove), traits);
  await expect(heading(page, pl.rooms.questions.remove("Ola"), 2)).toBeVisible();
  expect(world.messages.filter(({ message }) => message["type"] === "remove")).toHaveLength(0);
  world.rooms.push(room);
});

test("a refused start or hill change is said on the room screen", async ({ page, traits }) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  world.startRefusal = "tooOften";
  await press(button(page, new RegExp(`^${pl.rooms.room.start}`)), traits);
  await expect(page.getByText(pl.rooms.settings.tooOften)).toBeVisible();
  await press(button(page, new RegExp(`^${pl.rooms.room.hill}`)), traits);
  // Opening the choice is told to the room at once; the refusal is for the choice made after that.
  await expect.poll(() => world.messages.filter(({ message }) => message["type"] === "settings").length).toBe(1);
  world.settingsRefusal = "failed";
  await press(button(page, new RegExp(`^${pl.rooms.series.choose}`)), traits);
  await expect(page.getByText(pl.rooms.settings.failed)).toBeVisible();
  await expect(heading(page, pl.rooms.room.settings, 2)).toHaveCount(0);
});

test("the chat announces its first line and the same line again, not what was there on entering", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const live = page.locator(".rooms-chat-said");
  await expect(live).toHaveText("");
  roomChat(world, room, { id: "bot-1", name: "Ola" }, "Cześć");
  await expect(live).toContainText("Ola: Cześć");
  await page.evaluate(() => {
    const region = document.querySelector(".rooms-chat-said");
    Reflect.set(globalThis, "__announcements", 0);
    if (region !== null) {
      new MutationObserver(() => {
        Reflect.set(globalThis, "__announcements", Number(Reflect.get(globalThis, "__announcements")) + 1);
      }).observe(region, { childList: true, subtree: true, characterData: true });
    }
  });
  roomChat(world, room, { id: "bot-1", name: "Ola" }, "Cześć");
  await expect(live).toContainText("Ola: Cześć");
  await expect.poll(() => page.evaluate(() => Number(Reflect.get(globalThis, "__announcements")))).toBeGreaterThan(0);
});

test("the folds of the players and of the banned stay as the game stays open", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    banned: [{ id: "b1", name: "Marek" }],
  });
  await joinByLink(page, traits, "ACDEFG", world);
  const players = page.getByRole("button", { name: new RegExp(`^${pl.rooms.players}`) });
  await press(players, traits);
  await expect(page.locator(".rooms-players")).toHaveCount(0);
  await press(button(page, pl.rooms.room.settings), traits);
  const banned = page.getByRole("button", { name: new RegExp(`^${pl.rooms.settings.banned}`) });
  await press(banned, traits);
  await expect(page.locator(".rooms-banned")).toHaveCount(0);
  await press(button(page, pl.back), traits);
  await expect(page.locator(".rooms-players")).toHaveCount(0);
  await press(button(page, pl.rooms.room.settings), traits);
  await expect(page.locator(".rooms-banned")).toHaveCount(0);
});

test("a silenced player sees the chat blocked, and the leader sees the way to lift it", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const ownIndex = room.players.findIndex((player) => player.name === "Jussi");
  room.players = room.players.map((player, index) => (index === ownIndex ? { ...player, silenced: true } : player));
  roomView(room);
  await expect(page.getByText(pl.rooms.chat.silenced)).toBeVisible();
  await expect(page.getByRole("textbox", { name: pl.rooms.chat.field })).toHaveCount(0);
  await press(button(page, /^Ola/), traits);
  await press(button(page, pl.rooms.player.silence), traits);
  await expect(button(page, pl.rooms.player.unsilence)).toBeVisible();
});

test("the settings describe each access choice by its note", async ({ page, traits }) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, pl.rooms.room.settings), traits);
  await expect(page.getByRole("radio", { name: pl.rooms.access.hidden })).toHaveAccessibleDescription(
    pl.rooms.access.hiddenNote,
  );
  await expect(page.getByRole("radio", { name: pl.rooms.access.open })).toHaveAccessibleDescription(
    pl.rooms.access.openNote,
  );
});

test("on a computer the actions stay in one row, start stands beside leave and the ready count in the bar", async ({
  page,
  traits,
}) => {
  test.skip(!traits.desktop, "the computer layout");
  const world = roomWorld({
    listed: [
      {
        id: "a".repeat(32),
        access: "open",
        name: "Piątkowe skoki",
        hostName: "Ola",
        hillId: "own-3",
        hillCount: 1,
        players: 2,
        places: 8,
        state: "waiting",
      },
    ],
  });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.list), traits);
  await expect(page.locator(".rooms-list-row")).toHaveCount(1);
  const listButtons = await page
    .locator(".rooms-list-actions > button")
    .evaluateAll((buttons) => buttons.map((element) => Math.round(element.getBoundingClientRect().top)));
  expect(listButtons).toHaveLength(4);
  expect(Math.max(...listButtons) - Math.min(...listButtons)).toBeLessThan(4);
  await press(button(page, pl.rooms.mode.make), traits);
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.make.submit), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
  const start = page.getByRole("button", { name: pl.rooms.room.start, exact: true });
  const leave = button(page, pl.rooms.room.leave);
  await expect(start).toBeVisible();
  const [startBox, leaveBox] = await Promise.all([start.boundingBox(), leave.boundingBox()]);
  expect(startBox).not.toBeNull();
  expect(leaveBox).not.toBeNull();
  const top = (box: { y: number } | null): number => box?.y ?? 0;
  expect(Math.abs(top(startBox) - top(leaveBox))).toBeLessThan(8);
  await expect(page.locator(".screen-bar")).toContainText(pl.rooms.room.readyName);
  await expect(page.locator(".screen-bar")).toContainText("1 z 1");
  await expect(page.locator(".rooms-player-mark")).toHaveCount(0);
});

test("back from an unreachable room returns the focus to the join heading for a link player", async ({
  page,
  traits,
}) => {
  await openUnreachableRoom(page, traits, "JHKMPQ");
  await press(button(page, pl.back), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
});

test("back from the end of a room returns the focus to the join heading for a link player", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const own = room.players.find((player) => player.name === "Jussi");
  forceRemove(room, own?.id ?? "");
  await expect(heading(page, pl.rooms.room.endTitle, 2)).toBeVisible();
  await press(button(page, pl.back), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
});

test("a new link with the same code sets the code, clears its problem and keeps a typed name", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  await serveRooms(page, world);
  await page.goto("/#room=K7M4PQ");
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  const code = page.getByRole("textbox", { name: pl.rooms.join.codeLabel });
  const name = page.getByRole("textbox", { name: pl.rooms.yourName });
  await name.fill("Ola");
  await code.fill("ABC");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(page.getByText(pl.rooms.join.codeBad)).toBeVisible();

  await page.evaluate(() => {
    globalThis.location.hash = "#room=K7M4PQ";
  });
  await expect(code).toHaveValue("K7M4PQ");
  await expect(name).toHaveValue("Ola");
  await expect(page.getByText(pl.rooms.join.codeBad)).toHaveCount(0);
  await expect(code).toBeFocused();

  await code.fill("ABC");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(page.getByText(pl.rooms.join.codeBad)).toBeVisible();
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(code).toHaveValue("JHKMPQ");
  await expect(name).toHaveValue("Ola");
  await expect(page.getByText(pl.rooms.join.codeBad)).toHaveCount(0);
  await expect(code).toBeFocused();
});

test("a new link without an error leaves the focus on the heading when entry focus turns on", async ({ page }) => {
  const world = roomWorld();
  await serveRooms(page, world);
  await page.goto("/#room=K7M4PQ");
  const title = heading(page, pl.menu.multiplayer);
  await expect(title).toBeVisible();
  const code = page.getByRole("textbox", { name: pl.rooms.join.codeLabel });
  // The heading shows before the game listens for links; the first code comes with a later screen, after it does.
  await expect(code).toHaveValue("K7M4PQ");
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(code).toHaveValue("JHKMPQ");
  await expect(title).toBeFocused();
  await expect(code).not.toBeFocused();
});

test("a refusal from before the room screen opened is not shown there", async ({ page, traits }) => {
  await refuseAccessChangeAndGoBack(page, traits);
  await expect(page.getByText(pl.rooms.settings.tooOften)).toHaveCount(0);
});

test("a refused change in the settings shows its note there and not after the settings open again", async ({
  page,
  traits,
}) => {
  await refuseAccessChangeAndGoBack(page, traits);
  await press(button(page, pl.rooms.room.settings), traits);
  await expect(heading(page, pl.rooms.room.settings, 2)).toBeVisible();
  await expect(page.getByText(pl.rooms.settings.tooOften)).toHaveCount(0);
});

test("a refused silence is said on the player screen and an older refusal is not", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  world.startRefusal = "tooOften";
  await press(button(page, new RegExp(`^${pl.rooms.room.start}`)), traits);
  await expect(page.getByText(pl.rooms.settings.tooOften)).toBeVisible();
  await press(button(page, /^Ola/), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await expect(page.getByText(pl.rooms.settings.tooOften)).toHaveCount(0);
  room.players = room.players.filter((player) => player.name !== "Ola");
  await press(button(page, pl.rooms.player.silence), traits);
  await expect(page.getByText(pl.rooms.settings.failed)).toBeVisible();
  await press(button(page, pl.back), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
  await expect(page.getByText(pl.rooms.settings.failed)).toHaveCount(0);
});

test("a link to the current room closes the open leave question and keeps the room", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const leaves = () => world.messages.filter(({ message }) => message["type"] === "leave").length;
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  expect(leaves()).toBe(0);
  await page.evaluate(() => {
    globalThis.location.hash = "#room=ACDEFG";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  expect(leaves()).toBe(0);
});

test("a phone held sideways keeps the start button in the bar always in sight", async ({ page, traits }) => {
  test.skip(traits.project !== "android-landscape", "a phone held sideways");
  await page.setViewportSize({ width: 844, height: 390 });
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const bar = page.locator(".screen-bar");
  const start = bar.getByRole("button", { name: new RegExp(`^${pl.rooms.room.start}`) });
  await expect(start).toBeVisible();
  await expect(start).toBeInViewport({ ratio: 1 });
  await page.evaluate(() => {
    const screen = document.querySelector(".screen-frame .screen");
    if (screen !== null) screen.scrollTop = screen.scrollHeight;
  });
  await expect(start).toBeInViewport({ ratio: 1 });
});

test("a newer access choice survives the answer to an older one", async ({ page, traits }) => {
  const world = roomWorld();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, pl.rooms.room.settings), traits);
  world.holdAccess = true;
  await press(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.open}`) }), traits);
  await press(button(page, pl.rooms.settings.applyAccess), traits);
  await expect.poll(() => world.heldAccess.length).toBe(1);
  await press(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.closed}`) }), traits);
  world.releaseAccess();
  await expect.poll(() => room.access).toBe("open");
  await expect(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.closed}`) })).toBeChecked();
  await expect(button(page, pl.rooms.settings.applyAccess)).toBeVisible();
});

test("a player who does not lead readies at the end and the idle leader's lead passes to them", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ leaderPassInMs: 300 });
  const room = ownStageRoom(world, {
    phase: "finished",
    hostSeat: seat({
      id: "p-host",
      key: "host-key",
      name: "Ola",
      host: true,
      scores: [
        { distanceM: 95, points: 124, fell: false },
        { distanceM: 93, points: 120, fell: false },
      ],
    }),
    ownScores: [
      { distanceM: 92.5, points: 118.5, fell: false },
      { distanceM: 88.25, points: 110, fell: true },
    ],
  });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  await expect(page.getByRole("table", { name: pl.rooms.result.note })).toBeVisible();
  const ready = page.getByRole("checkbox", { name: pl.rooms.room.readyCheck });
  await expect(ready).toBeVisible();
  await press(ready, traits);
  await expect
    .poll(() => world.messages.some(({ message }) => message["type"] === "ready" && message["ready"] === true))
    .toBe(true);
  await expect.poll(() => room.hostId).toBe(OWN_PLAYER_ID);
  await expect(button(page, pl.rooms.result.rematch)).toBeVisible();
  await expect(page.locator(".note").getByText(pl.rooms.room.readyCount(1, 2))).toBeVisible();
  await expect(ready).toHaveCount(0);
});

test("the focused name of a jumper who lands moves to the same player's button in the table", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola", "Hania"] });
  const room = ownStageRoom(world, { ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  const ola = playerNamed(room, "Ola");
  await page.locator(".rooms-jumping-list").getByRole("button", { name: "Ola" }).focus();
  await expect(page.locator(".rooms-jumping-list").getByRole("button", { name: "Ola" })).toBeFocused();
  setPlayerScore(room, ola.id, { distanceM: 95, points: 124, fell: false });
  const tableButton = page.getByRole("table").getByRole("button", { name: "Ola" });
  await expect(tableButton).toBeVisible();
  await expect(tableButton).toBeFocused();
  await expect(page.locator(".rooms-jumping-list").getByRole("button", { name: "Ola" })).toHaveCount(0);
});

test("the leader's focused next round button gives way to the heading when the lead passes", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  const room = ownStageRoom(world, {
    phase: "between",
    ownScores: [{ distanceM: 90, points: 110, fell: false }, null],
    others: [
      seat({
        id: "p-second",
        key: "second-key",
        name: "Ola",
        scores: [{ distanceM: 92, points: 115, fell: false }, null],
      }),
    ],
    nextRoundAtMs: Date.now() + ROOM.NEXT_ROUND_MS,
  });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  const next = button(page, pl.rooms.between.next);
  await expect(next).toBeVisible();
  await next.focus();
  await expect(next).toBeFocused();
  room.command(room.playerByName("Jussi")?.key ?? "", { type: "handOver", id: "p-second" });
  await expect.poll(() => room.hostId).toBe("p-second");
  await expect(button(page, pl.rooms.between.next)).toHaveCount(0);
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
});

test("the chat field keeps its focus and draft through wait, between, wait and the end", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola", "Hania"] });
  const room = ownStageRoom(world, {
    ownScores: [
      { distanceM: 92.5, points: 118.5, fell: false },
      { distanceM: 88.25, points: 110, fell: true },
    ],
  });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Szkic wiadomości");
  await expect(input).toBeFocused();
  const draft = "Szkic wiadomości";
  finishRound(room);
  await expect(page.getByRole("table", { name: pl.competition.afterRound(1) })).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(draft);
  room.command(room.playerByName("Jussi")?.key ?? "", { type: "start" });
  await expect(page.locator(".rooms-own-distance")).toContainText("88,25");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(draft);
  finishRound(room);
  await expect(page.getByRole("table", { name: pl.rooms.result.note })).toBeVisible();
  await expect(page.locator(".note").getByText(pl.rooms.room.readyCount(1, 3))).toBeVisible();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue(draft);
});

test("Enter held after the first chat line does not accept the chat rules", async ({ page, traits }) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Pierwsza");
  await input.focus();
  await holdEnterInto(page, button(page, pl.rooms.rules.accept));
  await expect(heading(page, pl.rooms.chat.rules, 2)).toBeVisible();
  expect(world.messages.some(({ message }) => message["type"] === "chat")).toBe(false);
});

test("one back after a link followed in the open game is one step", async ({ page, traits }) => {
  const world = roomWorld();
  await serveRooms(page, world);
  await openMenu(page);
  const follow = (code: string) =>
    page.evaluate((hash) => {
      globalThis.location.hash = hash;
    }, `#room=${code}`);
  const code = page.getByRole("textbox", { name: pl.rooms.join.codeLabel });
  const choice = heading(page, pl.rooms.mode.subtitle, 2);

  // From the menu: the join screen, then the choice under it, then the menu.
  await follow("K7M4PQ");
  await expect(code).toHaveValue("K7M4PQ");
  await effectsRun(page);
  await page.goBack();
  await expect(choice).toBeVisible();

  // From the choice itself: one back returns to it.
  await follow("JHKMPQ");
  await expect(code).toHaveValue("JHKMPQ");
  await effectsRun(page);
  await page.goBack();
  await expect(choice).toBeVisible();

  // Nothing is touched after that back, so the link takes the entry still owed: the game's own back, twice, ends on
  // the menu's entry and not on the one under it, and one more back of the browser still has the game open.
  await follow("K7M4PQ");
  await expect(code).toHaveValue("K7M4PQ");
  await press(button(page, pl.back), traits);
  await expect(choice).toBeVisible();
  await press(button(page, pl.back), traits);
  await expect(heading(page, pl.appName)).toBeVisible();
  const entry = () => page.evaluate((): unknown => globalThis.history.state);
  await expect.poll(entry).toEqual({ screen: "menu", depth: 0 });
  await page.goBack();
  await expect.poll(entry).toEqual({ screen: "menu", depth: -1 });
  await expect(heading(page, pl.appName)).toBeVisible();
});
