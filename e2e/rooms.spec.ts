import type { Page } from "@playwright/test";
import { SAVE_KEY } from "../src/storage/save-store";
import { CATALOGS } from "./support/catalogs";
import { effectsRun, keepChallenge, openMenu, press } from "./support/app";
import { expect, test } from "./support/fixtures";
import { button, expectAxe, heading, joinByLink, openRooms, openUnreachableRoom, pl } from "./support/rooms-app";
import {
  addRoom,
  dropSockets,
  forceRemove,
  roomChat,
  roomEvent,
  roomView,
  roomWorld,
  serveRooms,
} from "./support/rooms-world";

test.use({ expectedProblems: /Failed to load resource: (the server responded with a status of 500|net::ERR_FAILED)/u });

async function stubClipboard(page: Page): Promise<void> {
  await page.evaluate(() => {
    Reflect.set(globalThis, "__copied", null);
    // The button copies only where the system cannot share, which Edge on Windows can.
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: (text: string) => {
          Reflect.set(globalThis, "__copied", text);
          return Promise.resolve();
        },
      },
    });
  });
}

const copiedLink = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const value: unknown = Reflect.get(globalThis, "__copied");
    return typeof value === "string" ? value : null;
  });

const sampleRoom = {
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

test("the list shows rooms, the empty state, a failure and asks again only on refresh", async ({ page, traits }) => {
  const world = roomWorld({
    listed: [
      sampleRoom,
      { ...sampleRoom, id: "b".repeat(32), access: "closed", name: "Klub Orlik", hostName: "Trener", state: "playing" },
      { ...sampleRoom, id: "c".repeat(32), name: null, hostName: null, state: "playing" },
    ],
  });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await expect(heading(page, pl.rooms.mode.subtitle, 2)).toBeVisible();
  await expect(page.getByText(pl.rooms.mode.intro)).toBeVisible();
  await expect(button(page, pl.rooms.mode.list)).toHaveClass(/main-action/);
  await expect(page.getByText(pl.rooms.mode.oneDevice)).toBeVisible();
  await expectAxe(page, "the choice of multiplayer");
  await press(button(page, pl.rooms.mode.list), traits);
  await expect(page.locator(".rooms-list-row")).toHaveCount(3);
  await expect(page.getByText("Piątkowe skoki")).toBeVisible();
  await expect(page.getByText("Klub Orlik")).toBeVisible();
  await expect(page.locator(".rooms-list-state").filter({ hasText: pl.rooms.state.waiting })).toHaveCount(1);
  await expect(page.locator(".rooms-list-state").filter({ hasText: pl.rooms.list.byCode })).toHaveCount(1);
  await expect(page.getByText(pl.rooms.state.jumping)).toBeVisible();
  await expect(page.locator(".rooms-list-name").filter({ hasText: pl.rooms.list.roomFallback })).toHaveText(
    pl.rooms.list.roomFallback,
  );
  await expect(page.locator(".rooms-list-leader").filter({ hasText: pl.rooms.list.leaderFallback })).toHaveCount(1);
  await expectAxe(page, "the room list");
  expect(world.listRequests).toBe(1);

  const refresh = button(page, pl.rooms.list.refresh);
  await press(refresh, traits);
  await expect.poll(() => world.listRequests).toBe(2);

  world.listMode = "empty";
  await press(refresh, traits);
  await expect(page.getByText(pl.rooms.list.empty)).toBeVisible();
  await expect(button(page, pl.rooms.list.emptyOpen)).toBeVisible();
  await expect(button(page, pl.rooms.list.emptyHidden)).toBeVisible();
  await expectAxe(page, "the empty room list");

  world.listMode = "fail";
  await press(button(page, pl.rooms.list.refresh), traits);
  await expect(page.getByText(pl.rooms.list.error)).toBeVisible();
  await expectAxe(page, "the room list that could not be loaded");

  world.listMode = "ok";
  await press(button(page, pl.rooms.list.refresh), traits);
  await expect(page.locator(".rooms-list-row")).toHaveCount(3);
  await press(button(page, pl.rooms.list.refresh), traits);
  await expect(page.getByText(pl.rooms.list.error)).toHaveCount(0);
  await expect(page.locator(".rooms-list-row")).toHaveCount(3);
});

test("the fields of a new room end where the line under the header does on a 320 px phone", async ({
  page,
  traits,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await serveRooms(page, roomWorld({ listMode: "empty" }));
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.make), traits);
  await expect(heading(page, pl.rooms.make.subtitle, 2)).toBeVisible();
  const ruleRight = await page
    .locator(".rule")
    .first()
    .evaluate((rule) => rule.getBoundingClientRect().right);
  for (const name of [pl.rooms.yourName, pl.rooms.make.roomName]) {
    const box = await page.getByRole("textbox", { name }).boundingBox();
    expect(Math.abs((box === null ? Number.NaN : box.x + box.width) - ruleRight), name).toBeLessThanOrEqual(1);
  }
});

test("making a room saves the shared name, sends its settings and shares the current link", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ listMode: "empty" });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.make), traits);
  await expect(heading(page, pl.rooms.make.subtitle, 2)).toBeVisible();
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
  await expect(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.hidden}`) })).toBeChecked();
  await expectAxe(page, "making a room");
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await page.getByRole("textbox", { name: pl.rooms.make.roomName }).fill("Piątek");
  await press(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.open}`) }), traits);
  await press(button(page, pl.rooms.places.more), traits);
  await expect(page.locator(".rooms-stepper-row .stepper-value")).toHaveText("9");
  await press(button(page, pl.rooms.make.submit), traits);
  await expect(page.locator(".rooms-code")).toHaveText("EN4FR7");
  expect(world.makeRequests).toEqual([
    { hillId: "own-3", access: "open", name: "Piątek", places: 9, computerLevel: null },
  ]);
  await expect(page.locator(".rooms-readonly-row", { hasText: pl.rooms.computers.label })).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("telemark.challenge"));
  expect(JSON.parse(stored ?? "{}")).toMatchObject({ name: "Jussi" });
  await expectAxe(page, "the room as leader");
  await expect(page.getByRole("button", { name: new RegExp(`^${pl.rooms.room.start}`) })).toBeVisible();
  await stubClipboard(page);
  await press(button(page, pl.rooms.room.sendLink), traits);
  await expect(page.getByText(pl.rooms.room.copied)).toBeVisible();
  expect(await copiedLink(page)).toMatch(/\/#room=EN4FR7$/);

  await page.evaluate(() => {
    Reflect.set(globalThis, "__shared", null);
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (data: { url: string }) => {
        Reflect.set(globalThis, "__shared", data.url);
        return Promise.resolve();
      },
    });
  });
  await press(button(page, pl.rooms.room.sendLink), traits);
  const shared = await page.evaluate(() => {
    const value: unknown = Reflect.get(globalThis, "__shared");
    return typeof value === "string" ? value : null;
  });
  expect(shared).toMatch(/\/#room=EN4FR7$/);

  await press(button(page, new RegExp(`^${pl.rooms.room.start}`)), traits);
  await expect(page.locator(".game")).toBeVisible();
  expect(world.messages.some(({ message }) => message["type"] === "start")).toBe(true);
});

test("a room made with computer jumpers has them from the start", async ({ page, traits }) => {
  const world = roomWorld({ listMode: "empty" });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.make), traits);
  const rivals = page.getByRole("combobox", { name: pl.rooms.computers.label });
  await expect(rivals).toHaveValue("off");
  await rivals.selectOption("2");
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.make.submit), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
  expect(world.makeRequests).toEqual([expect.objectContaining({ computerLevel: 2 })]);
  await expect(page.locator(".rooms-readonly-row", { hasText: pl.rooms.computers.label })).toContainText(
    pl.competition.levels[2],
  );
});

test("a held Enter on the button that opens a new room does not also make one", async ({ page, traits }) => {
  test.skip(!traits.desktop, "Enter is a key of the keyboard");
  const world = roomWorld({ listMode: "empty" });
  await serveRooms(page, world);
  await openMenu(page);
  await keepChallenge(page, { key: "A".repeat(43), name: "Jussi", days: [], pending: null });
  await press(button(page, pl.menu.multiplayer), traits);
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  const make = button(page, pl.rooms.mode.make);
  // The screen takes the focus on its heading after it shows: a button focused before that would lose it again.
  await expect(make).toBeVisible();
  await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
  await make.focus();
  await page.keyboard.down("Enter");
  await expect(heading(page, pl.rooms.make.subtitle, 2)).toBeVisible();
  await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 300)));
  await expect(heading(page, pl.rooms.make.subtitle, 2)).toBeVisible();
  await expect(page.locator(".rooms-code")).toHaveCount(0);
  expect(world.makeRequests).toEqual([]);
});

test("joining by a link fills the code, removes the fragment, needs a press and works while open", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  const room = addRoom(world, { code: "K7M4PQ", access: "hidden" });
  addRoom(world, { code: "JHKMPQ", access: "closed" });
  await serveRooms(page, world);
  await page.goto("/#room=K7M4PQ");
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  await expect(page).not.toHaveURL(/#/);
  await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue("K7M4PQ");
  await expect(page.getByRole("textbox", { name: pl.rooms.yourName })).toBeVisible();
  await expect(page.locator(".rooms-code")).toHaveCount(0);
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await expectAxe(page, "joining by link");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(page.locator(".rooms-code")).toHaveText("K7M4PQ");
  expect(room.players.map((player) => player.name)).toEqual(["Jussi"]);
  expect(room.hostId).toBe(room.players[0]?.id);

  // A link followed while the game is open opens the join screen with its code.
  await page.goto("/");
  await expect(heading(page, pl.appName)).toBeVisible();
  await effectsRun(page);
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue("JHKMPQ");
  await expect(page).not.toHaveURL(/#/);

  // A fragment that is not a code opens the game as always.
  await page.goto("/?invalid=1#room=nope");
  await expect(heading(page, pl.appName)).toBeVisible();
});

test("chat shows the rules before the first line, keeps a refused line, hides a person and opens a report", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  roomChat(world, room, { id: "bot-1", name: "Ola" }, "<b>Cześć od Oli</b>");
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "<b>Cześć od Oli</b>" })).toBeVisible();
  await expectAxe(page, "the room with its chat");

  const input = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await input.fill("Moja wiadomość");
  await input.press("Enter");
  await expect(heading(page, pl.rooms.chat.rules, 2)).toBeVisible();
  await expect(button(page, pl.rooms.rules.accept)).toBeFocused();
  await expect(button(page, pl.rooms.rules.accept)).toHaveAccessibleDescription(pl.rooms.chat.rules);
  await expectAxe(page, "the chat rules");
  expect(world.messages.some(({ message }) => message["type"] === "chat")).toBe(false);
  await press(button(page, pl.rooms.rules.accept), traits);
  await expect(input).toHaveValue("Moja wiadomość");
  await input.press("Enter");
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Moja wiadomość" })).toBeVisible();
  await expect(input).toHaveValue("");

  world.chatRefusal = "chatTooFast";
  await input.fill("Druga wiadomość");
  await input.press("Enter");
  await expect(page.getByText(pl.rooms.chat.refusal.chatTooFast)).toBeVisible();
  await expect(input).toHaveValue("Druga wiadomość");
  await expectAxe(page, "the room with a refused chat line");
  await input.press("Enter");
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "Druga wiadomość" })).toBeVisible();
  await expect(input).toHaveValue("");
  await expect(page.locator(".rooms-chat-said")).toContainText("Druga wiadomość");
  await expect(page.locator(".rooms-chat-lines")).not.toHaveAttribute("aria-live", /.+/u);

  await press(button(page, /^Ola/), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await expectAxe(page, "the player screen");
  await press(button(page, pl.rooms.player.report), traits);
  await expect(heading(page, pl.rooms.player.report, 2)).toBeVisible();
  await expectAxe(page, "reporting a message");
  const link = page.locator(".rooms-report-line").first();
  await expect(link).toContainText("<b>Cześć od Oli</b>");
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^mailto:visvaya@disroot\.org\?subject=/u);
  expect(href).toContain(encodeURIComponent("ACDEFG"));
  expect(href).toContain(encodeURIComponent("Ola"));
  expect(href).not.toContain("<b>");
  expect(href).not.toMatch(/[\r\n]/u);
  await press(button(page, "Wstecz"), traits);
  await press(button(page, new RegExp(`^${pl.rooms.player.hide}`)), traits);
  await expect(button(page, new RegExp(`^${pl.rooms.player.show}`))).toBeVisible();
  await press(button(page, "Wstecz"), traits);
  await expect(page.locator(".rooms-chat-text").filter({ hasText: "<b>Cześć od Oli</b>" })).toHaveCount(0);
});

test("the leader's settings, tools, hand over and removal at the end", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola", "Hania"] });
  world.codeSeq = 1;
  const room = addRoom(world, { code: "K7M4PQ", access: "hidden" });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.join), traits);
  await page.getByRole("textbox", { name: pl.rooms.join.codeLabel }).fill("k7 m4 pq");
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(page.locator(".rooms-code")).toHaveText("K7M4PQ");

  await press(button(page, pl.rooms.room.settings), traits);
  await expect(heading(page, pl.rooms.room.settings, 2)).toBeVisible();
  await expectAxe(page, "the room settings");
  await expect(button(page, pl.rooms.settings.applyAccess)).toHaveCount(0);
  await press(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.open}`) }), traits);
  expect(room.access).toBe("hidden");
  await press(button(page, pl.rooms.settings.applyAccess), traits);
  await expect.poll(() => room.access).toBe("open");
  await press(button(page, pl.rooms.settings.newCode), traits);
  await expect.poll(() => room.code).toBe("DE4JA3");
  await expect(button(page, new RegExp(`^${pl.rooms.settings.newCode}`))).toContainText("DE4JA3");
  await press(button(page, pl.rooms.places.more), traits);
  await expect.poll(() => room.places).toBe(9);
  await press(page.getByRole("switch", { name: pl.rooms.room.chat }), traits);
  await expect.poll(() => room.chatOn).toBe(false);
  world.accessRefusal = "tooOften";
  await press(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.closed}`) }), traits);
  await press(button(page, pl.rooms.settings.applyAccess), traits);
  await expect(page.getByText(pl.rooms.settings.tooOften)).toBeVisible();
  await press(button(page, "Wstecz"), traits);
  await expect(page.locator(".rooms-code")).toHaveText("DE4JA3");
  await expect(page.getByText(pl.rooms.chat.off)).toBeVisible();
  await expectAxe(page, "the room after settings");
  await stubClipboard(page);
  await press(button(page, pl.rooms.room.sendLink), traits);
  expect(await copiedLink(page)).toMatch(/\/#room=DE4JA3$/);

  await press(button(page, pl.rooms.room.leave), traits);
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await expectAxe(page, "the question before leaving the room");
  await expect(button(page, pl.rooms.questions.stay)).toBeFocused();
  await press(button(page, pl.rooms.questions.stay), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();

  await press(button(page, /^Ola/), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await expect(button(page, pl.rooms.player.silence)).toBeVisible();
  await press(button(page, pl.rooms.player.silence), traits);
  await expect(button(page, pl.rooms.player.unsilence)).toBeVisible();
  await press(button(page, pl.rooms.player.remove), traits);
  await expect(heading(page, pl.rooms.questions.remove("Ola"), 2)).toBeVisible();
  await expectAxe(page, "the question before removing a player");
  await expect(button(page, pl.rooms.questions.no)).toBeFocused();
  await press(button(page, pl.rooms.questions.no), traits);
  await press(button(page, pl.rooms.player.remove), traits);
  await press(button(page, pl.rooms.questions.yesRemove), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
  await expect(button(page, /^Ola/)).toHaveCount(0);

  await press(button(page, /^Hania/), traits);
  await press(button(page, pl.rooms.player.handOver), traits);
  await press(button(page, pl.rooms.questions.yesHandOver), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck })).toBeVisible();
  await expect(button(page, pl.rooms.room.settings)).toHaveCount(0);
  await expect(page.locator(".screen-bar")).toContainText(pl.rooms.room.readyName);
  await expectAxe(page, "the room as an ordinary player");
  await press(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck }), traits);
  await expect.poll(() => room.players.find((player) => player.name === "Jussi")?.ready).toBe(true);
  await expect(page.locator(".screen-bar")).toContainText("2 z 2");

  const own = room.players.find((player) => player.name === "Jussi");
  forceRemove(room, own?.id ?? "");
  await expect(page.getByText(pl.rooms.endReasons.removed)).toBeVisible();
  await expect(heading(page, pl.rooms.room.endTitle, 2)).toBeFocused();
  await expect(heading(page, pl.rooms.room.endTitle, 2)).toHaveAccessibleDescription(pl.rooms.endReasons.removed);
  await expectAxe(page, "the end of a room by removal");
  await expect(button(page, pl.challenge.retry)).toHaveCount(0);
  await press(button(page, "Wstecz"), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
});

test("a leader change closes the settings screen to the room", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, pl.rooms.room.settings), traits);
  await expect(heading(page, pl.rooms.room.settings, 2)).toBeVisible();
  const bot = room.players.find((player) => player.name === "Ola");
  room.hostId = bot?.id ?? null;
  for (const player of room.players) player.host = player.id === room.hostId;
  roomEvent(room, "host", bot?.id ?? "", "Ola");
  roomView(room);
  await expect(page.locator(".rooms-code")).toBeVisible();
  await expect(heading(page, pl.rooms.room.settings, 2)).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck })).toBeVisible();
});

test("an open room on the list is joined by its list id after a name, and a closed one opens the code screen", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  const openRoom = addRoom(world, { code: "ACDEFG", id: "a".repeat(32), access: "open" });
  addRoom(world, { code: "PRTUVW", id: "b".repeat(32), access: "closed" });
  world.listed = [
    { ...sampleRoom, id: openRoom.id, access: "open", name: "Piątkowe skoki" },
    { ...sampleRoom, id: "b".repeat(32), access: "closed", name: "Klub Orlik" },
  ];
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.list), traits);
  await expect(page.locator(".rooms-list-row")).toHaveCount(2);
  await press(button(page, /Klub Orlik/), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expectAxe(page, "the code screen of a closed room");
  await press(button(page, "Wstecz"), traits);
  await expect(page.locator(".rooms-list-row")).toHaveCount(2);
  await press(button(page, /Piątkowe skoki/), traits);
  await expect(heading(page, pl.rooms.join.byList, 2)).toBeVisible();
  await expectAxe(page, "asking for a name before joining");
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  expect(openRoom.players.map((player) => player.name)).toEqual(["Jussi"]);
});

test("a lost connection keeps the room on screen with a line and comes back", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await expect(page.locator(".rooms-code")).toBeVisible();
  dropSockets(room);
  await expect(page.getByText(pl.rooms.room.reconnecting)).toBeVisible();
  await expect(page.locator(".rooms-code")).toBeVisible();
  await expect(page.getByText(pl.rooms.room.reconnecting)).toHaveCount(0);
});

test.describe("when the chunk of the rooms cannot be fetched", () => {
  test.use({
    // The last three are how Chromium, WebKit and Firefox word the same failed import, which the loader reports.
    expectedProblems:
      /Failed to load resource|net::ERR_FAILED|Failed to fetch dynamically imported module|Importing a module script|error loading dynamically imported module/,
  });

  test("a room chunk that cannot be fetched says so, goes back, and tries again when it can load", async ({
    page,
    traits,
  }) => {
    let blocked = true;
    await page.route(/\/assets\/rooms-entry-[^/]+\.js$/u, (route) =>
      blocked ? route.abort("failed") : route.continue(),
    );
    await openMenu(page);
    await press(button(page, pl.menu.multiplayer), traits);
    await expect(page.getByText(pl.rooms.loader.failed)).toBeVisible();
    await expect(button(page, pl.challenge.retry)).toBeVisible();
    await expectAxe(page, "the room screen that could not load");
    await press(button(page, "Wstecz"), traits);
    await expect(heading(page, pl.appName)).toBeVisible();
    await press(button(page, pl.menu.multiplayer), traits);
    await expect(page.getByText(pl.rooms.loader.failed)).toBeVisible();
    blocked = false;
    await press(button(page, pl.challenge.retry), traits);
    await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
    await expect(heading(page, pl.rooms.mode.subtitle, 2)).toBeVisible();
  });

  test("the room loader keeps the focus on its heading while a try loads", async ({ page, traits }) => {
    await page.route(/\/assets\/rooms-entry-[^/]+\.js$/u, (route) => route.abort("failed"));
    await openMenu(page);
    await press(button(page, pl.menu.multiplayer), traits);
    await expect(page.getByText(pl.rooms.loader.failed)).toBeVisible();
    await press(button(page, pl.challenge.retry), traits);
    await expect(page.getByText(pl.rooms.loader.failed)).toBeVisible();
    await expect(heading(page, pl.menu.multiplayer)).toBeFocused();
  });
});

test.describe("while the stylesheet of the rooms is not there", () => {
  // The sheet is held or refused on its way from the server, which a service worker would answer for.
  test.use({
    serviceWorkers: "block",
    expectedProblems: /Failed to load resource|net::ERR_FAILED|Stylesheet not loaded/u,
  });

  const ROOM_SHEET = /\/assets\/rooms-[^/]+\.css$/u;

  // The game reads a worker off the registration, which a blocked service worker does not give.
  test.beforeEach(({ page }) => page.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, "serviceWorker")));

  test("the game stays alive while the sheet is on its way, and a changed language is saved once", async ({
    page,
    traits,
  }) => {
    // Told to the test by a call out of the page, which still arrives from a page too busy to answer: a write that
    // repeats itself never ends.
    let writes = 0;
    await page.exposeFunction("saveWritten", (count: number) => {
      writes = count;
    });
    await page.addInitScript((key) => {
      const write: unknown = Reflect.get(Storage.prototype, "setItem");
      let written = 0;
      Storage.prototype.setItem = function counted(this: Storage, name: string, value: string): void {
        const told: unknown = Reflect.get(globalThis, "saveWritten");
        if (name === key && (++written < 10 || written % 1000 === 0) && typeof told === "function") {
          Reflect.apply(told, undefined, [written]);
        }
        if (typeof write === "function") Reflect.apply(write, this, [name, value]);
      };
    }, SAVE_KEY);
    const sheet = Promise.withResolvers<void>();
    await page.route(ROOM_SHEET, async (route) => {
      await sheet.promise;
      await route.continue();
    });
    await openMenu(page);
    await press(button(page, pl.menu.multiplayer), traits);
    await expect.soft(page.getByText(pl.rooms.loader.waiting)).toBeVisible({ timeout: 3000 });
    // Back to the menu, where the language is chosen; a game that never left the menu has no way back to take.
    await button(page, "Wstecz")
      .click({ timeout: 3000 })
      .catch(() => {});
    const before = writes;
    const changed = page.getByRole("combobox", { name: pl.settings.language, exact: true }).selectOption("de");
    // Not waited for: a page that loops on the change never answers.
    void changed.catch(() => {});
    await expect.poll(() => writes).toBeGreaterThan(before);
    // A write that repeats itself does so thousands of times within this.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(writes - before).toBe(1);
    await expect(page.getByRole("combobox", { name: CATALOGS.de.settings.language })).toBeVisible();
    sheet.resolve();
  });

  // The frame of the wait must not take a focus that the screen after it does not take over: the watch of the page
  // fails on a focus lost. A visit by a link moves no focus to the screen.
  test("a visit by a link keeps the focus when the rooms take the place of the frame", async ({ page }) => {
    const sheet = Promise.withResolvers<void>();
    await page.route(ROOM_SHEET, async (route) => {
      await sheet.promise;
      await route.continue();
    });
    await serveRooms(page, roomWorld());
    await page.goto("/#room=K7M4PQ");
    await expect(page.getByText(pl.rooms.loader.waiting)).toBeVisible();
    sheet.resolve();
    await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toBeVisible();
    await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  });

  test("a visit by a link keeps the focus when a refused sheet is asked for again", async ({ page, traits }) => {
    let blocked = true;
    await page.route(ROOM_SHEET, (route) => (blocked ? route.abort("failed") : route.continue()));
    await serveRooms(page, roomWorld());
    await page.goto("/#room=K7M4PQ");
    await expect(page.getByText(pl.rooms.loader.failed)).toBeVisible();
    blocked = false;
    await press(button(page, pl.challenge.retry), traits);
    await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toBeVisible();
  });

  test("a sheet that cannot be fetched shows the failed screen, and trying again brings it", async ({
    page,
    traits,
  }) => {
    let blocked = true;
    await page.route(ROOM_SHEET, (route) => (blocked ? route.abort("failed") : route.continue()));
    await openMenu(page);
    await press(button(page, pl.menu.multiplayer), traits);
    await expect(page.getByText(pl.rooms.loader.failed)).toBeVisible();
    await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
    // Without the sheet of the rooms the frame still has its actions as rows of the game.
    const retry = await button(page, pl.challenge.retry).boundingBox();
    const leave = await button(page, "Wstecz").boundingBox();
    const below = (leave?.y ?? 0) >= (retry?.y ?? 0) + (retry?.height ?? 0);
    expect(below || (leave?.x ?? 0) >= (retry?.x ?? 0) + (retry?.width ?? 0)).toBe(true);
    blocked = false;
    await press(button(page, pl.challenge.retry), traits);
    await expect(heading(page, pl.rooms.mode.subtitle, 2)).toBeVisible();
    expect(
      await page
        .locator(".rooms-stack")
        .first()
        .evaluate((node) => getComputedStyle(node).display),
    ).toBe("flex");
  });
});

test("a second link while the join screen is open puts its code in the field", async ({ page }) => {
  const world = roomWorld();
  await serveRooms(page, world);
  await page.goto("/");
  await expect(heading(page, pl.appName)).toBeVisible();
  await page.evaluate(() => {
    globalThis.location.hash = "#room=K7M4PQ";
  });
  const code = page.getByRole("textbox", { name: pl.rooms.join.codeLabel });
  await expect(code).toHaveValue("K7M4PQ");
  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(code).toHaveValue("JHKMPQ");
  await expect(page).not.toHaveURL(/#/);
});

test("a link followed back to the choice, then the list and back, shows the choice and not the join form", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  await serveRooms(page, world);
  await page.goto("/#room=JHKMPQ");
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await press(button(page, "Wstecz"), traits);
  await expect(heading(page, pl.rooms.mode.subtitle, 2)).toBeVisible();
  await press(button(page, pl.rooms.mode.list), traits);
  await expect(heading(page, pl.rooms.mode.list, 2)).toBeVisible();
  await press(button(page, "Wstecz"), traits);
  await expect(heading(page, pl.rooms.mode.subtitle, 2)).toBeVisible();
  await expect(heading(page, pl.rooms.mode.join, 2)).toHaveCount(0);
});

test("a link opened inside a room asks before leaving, and its joining leaves only once", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  const leaves = () => world.messages.filter(({ message }) => message["type"] === "leave").length;

  await page.evaluate(() => {
    globalThis.location.hash = "#room=ACDEFG";
  });
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);
  expect(leaves()).toBe(0);

  await page.evaluate(() => {
    globalThis.location.hash = "#room=ACD0FG";
  });
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  await expect(heading(page, pl.rooms.questions.leave, 2)).toHaveCount(0);

  await page.evaluate(() => {
    globalThis.location.hash = "#room=JHKMPQ";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  expect(leaves()).toBe(0);
  await press(button(page, pl.rooms.questions.stay), traits);
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  expect(leaves()).toBe(0);

  await page.evaluate(() => {
    globalThis.location.hash = "#room=PRTUVW";
  });
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await press(button(page, pl.rooms.questions.confirmLeave), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue("PRTUVW");
  expect(leaves()).toBe(1);
  expect(room.players.map((player) => player.name)).toEqual(["Ola"]);
});

test("a link opened inside a room without a question leaves at once for its code", async ({ page, traits }) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await page.evaluate(() => {
    globalThis.location.hash = "#room=PRTUVW";
  });
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue("PRTUVW");
  expect(world.messages.filter(({ message }) => message["type"] === "leave")).toHaveLength(1);
});

test("an unknown code says the code or the connection may be wrong, and a later try enters", async ({
  page,
  traits,
}) => {
  const world = await openUnreachableRoom(page, traits, "JHKMPQ");
  await expect(heading(page, pl.rooms.room.unreachableTitle, 2)).toBeFocused();
  await expect(heading(page, pl.rooms.room.unreachableTitle, 2)).toHaveAccessibleDescription(pl.rooms.room.unreachable);
  await expect(page.getByText(pl.rooms.room.unreachable)).toBeVisible();
  await expect(button(page, pl.challenge.retry)).toBeVisible();
  await expectAxe(page, "a room that cannot be reached");
  await press(button(page, "Wstecz"), traits);
  await expect(heading(page, pl.rooms.mode.join, 2)).toBeVisible();
  await expect(page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue("JHKMPQ");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(heading(page, pl.rooms.room.unreachableTitle, 2)).toBeVisible();
  addRoom(world, { code: "JHKMPQ", access: "hidden" });
  await press(button(page, pl.challenge.retry), traits);
  await expect(page.locator(".rooms-code")).toHaveText("JHKMPQ");
});

test("back from a report returns to the player by the button and by the browser's back", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  roomChat(world, room, { id: "bot-1", name: "Ola" }, "Cześć");
  await press(button(page, /^Ola/u), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await press(button(page, pl.rooms.player.report), traits);
  await expect(heading(page, pl.rooms.player.report, 2)).toBeVisible();
  await press(button(page, "Wstecz"), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await expect(heading(page, pl.rooms.player.report, 2)).toHaveCount(0);
  await press(button(page, pl.rooms.player.report), traits);
  await expect(heading(page, pl.rooms.player.report, 2)).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await expect(heading(page, pl.rooms.player.report, 2)).toHaveCount(0);
});

test("the browser's back inside a room asks before leaving, and staying keeps the room", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await page.goBack();
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await press(button(page, pl.rooms.questions.stay), traits);
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
});

test("the browser's back inside a room leaves for the list when the player confirms", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"] });
  const room = addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await page.goBack();
  await expect(heading(page, pl.rooms.questions.leave, 2)).toBeVisible();
  await press(button(page, pl.rooms.questions.confirmLeave), traits);
  await expect(heading(page, pl.rooms.mode.list, 2)).toBeVisible();
  expect(room.players.map((player) => player.name)).toEqual(["Ola"]);
});

test("joining a full room says that no places are free", async ({ page, traits }) => {
  const world = roomWorld();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", places: 2 });
  room.players.push(
    {
      id: "p1",
      key: "k1",
      name: "Ola",
      host: true,
      ready: false,
      connected: true,
      silenced: false,
      phase: "gate",
      joinsFromRound: 1,
      scores: [null, null],
      jumpInputs: [null, null],
    },
    {
      id: "p2",
      key: "k2",
      name: "Hania",
      host: false,
      ready: false,
      connected: true,
      silenced: false,
      phase: "gate",
      joinsFromRound: 1,
      scores: [null, null],
      jumpInputs: [null, null],
    },
  );
  room.hostId = "p1";
  await serveRooms(page, world);
  await page.goto("/#room=ACDEFG");
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(heading(page, pl.rooms.room.endTitle, 2)).toBeVisible();
  await expect(page.getByText(pl.rooms.endReasons.full)).toBeVisible();
});

test("making a room that fails says why and another try can make it", async ({ page, traits }) => {
  const world = roomWorld({ listMode: "empty", makeError: "failed" });
  await serveRooms(page, world);
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.make), traits);
  await expect(heading(page, pl.rooms.make.subtitle, 2)).toBeVisible();
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.make.submit), traits);
  await expect(page.getByText(pl.rooms.make.failed)).toBeVisible();
  await press(button(page, pl.rooms.make.submit), traits);
  await expect(page.locator(".rooms-code")).toHaveText("EN4FR7");
  expect(world.makeRequests).toHaveLength(2);
});
