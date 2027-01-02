import type { Locator, Page } from "@playwright/test";
import { MAX_TEAM_NAME_CHARS } from "../src/game/team-competition";
import { LANGUAGE_IDS, type LanguageId } from "../src/text/language";
import { ROOM } from "../src/multiplayer/room-rules";
import { press } from "./support/app";
import { CATALOGS } from "./support/catalogs";
import { expect, test } from "./support/fixtures";
import { layoutProblems } from "./support/layout-audit";
import { button, expectFits, heading, joinAsOwn, OWN_PLAYER_ID, ownStageRoom, pl, seat } from "./support/rooms-app";
import {
  addRoom,
  finishRound,
  forceRemove,
  roomView,
  roomWorld,
  serveRooms,
  setPlayerFlying,
  setPlayerScore,
} from "./support/rooms-world";

const ownOf = (room: ReturnType<typeof addRoom>, name = "Jussi") => {
  const player = room.playerByName(name);
  if (player === undefined) throw new Error(`no player named ${name}`);
  return player;
};

/** Joins a room by its link whose screen is not the lobby, so the room code is not shown there. */
async function joinRoom(
  page: Page,
  traits: Traits,
  code: string,
  world: ReturnType<typeof roomWorld>,
  name = "Jussi",
): Promise<void> {
  await serveRooms(page, world);
  await page.goto(`/#room=${code}`);
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  await page.getByRole("textbox", { name: pl.rooms.join.codeLabel }).fill(code);
  const nameBox = page.getByRole("textbox", { name: pl.rooms.yourName });
  if (await nameBox.isVisible()) await nameBox.fill(name);
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(page.locator(".rooms-code, .rooms-table")).toBeVisible();
}

const START = new RegExp(`^${pl.rooms.room.start}`);
/** The leader's way to the choice of hills in the lobby. */
const HILL = new RegExp(`^${pl.rooms.room.hill}`);

type Traits = Parameters<typeof press>[1];

/** Opens a room in the first round with the page player already jumped, as another player joins it. */
async function joinedOtherBetween(
  page: Page,
  traits: Traits,
  host: ReturnType<typeof seat>,
  world: ReturnType<typeof roomWorld>,
) {
  const room = ownStageRoom(world, {
    hostSeat: host,
    ownScores: [{ distanceM: 90, points: 110, fell: false }, null],
  });
  await joinAsOwn(page, traits, "ACDEFG", world);
  const own = ownOf(room);
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  finishRound(room);
  await expect(page.getByText(pl.rooms.between.byItself)).toBeVisible();
  await expect(button(page, pl.rooms.between.next)).toHaveCount(0);
  return { room, own };
}

test("the leader plays two rounds to the end and rematches, with the table fitting on each screen", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola", "Hania"] });
  const room = ownStageRoom(world, {
    ownScores: [
      { distanceM: 92.5, points: 118.5, fell: false },
      { distanceM: 88.25, points: 110, fell: true },
    ],
  });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  const ola = ownOf(room, "Ola");
  const hania = ownOf(room, "Hania");
  await expect(page.locator(".rooms-own-distance")).toContainText("92,50");

  const waitTable = page.getByRole("table", { name: pl.rooms.wait.table });
  await expect(waitTable).toBeVisible();
  await expect(page.locator(".rooms-own-row")).toContainText("Jussi");
  await expect(page.locator(".rooms-jumping-row")).toHaveCount(2);
  await expect(page.locator(".rooms-jumping-list")).toContainText(pl.rooms.state.gate);
  setPlayerFlying(room, ola.id, true);
  await expect(page.locator(".rooms-jumping-list")).toContainText(pl.rooms.state.flying);
  hania.connected = false;
  roomView(room);
  await expect(page.locator(".rooms-jumping-list")).toContainText(pl.rooms.state.offline);
  await expectFits(page, "waiting after the own jump");

  setPlayerScore(room, ola.id, { distanceM: 95, points: 124, fell: false });
  await expect(waitTable).toContainText("Ola");
  await expect(waitTable).toContainText("95,00");
  finishRound(room);
  const betweenTable = page.getByRole("table", { name: pl.competition.afterRound(1) });
  await expect(betweenTable).toBeVisible();
  await expect(betweenTable).toContainText(pl.rooms.table.noJump);
  await expect(betweenTable).toContainText(pl.rooms.state.offline);
  await expect(betweenTable).toContainText(pl.rooms.room.host("Jussi"));
  await expect(betweenTable).toContainText("0,00");
  await expect(page.locator(".screen-bar")).toContainText(/\d+ s/u);
  await expect(button(page, pl.rooms.between.next)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck })).toHaveCount(0);
  await expect(button(page, HILL)).toHaveCount(0);
  await expect(page.locator(".rooms-chat-input")).toBeVisible();
  await expectFits(page, "between the rounds");

  await press(button(page, pl.rooms.between.next), traits);
  await expect(page.locator(".rooms-own-distance")).toContainText("88,25");
  await expect(page.locator(".rooms-own-distance")).toContainText("upadek");
  setPlayerScore(room, ola.id, { distanceM: 93, points: 120, fell: false });
  finishRound(room);

  const resultTable = page.getByRole("table", { name: pl.rooms.result.note });
  await expect(resultTable).toBeVisible();
  await expect(resultTable).toContainText(pl.rooms.room.host("Jussi"));
  await expect(page.getByRole("heading", { name: "Ola", level: 2 })).toBeVisible();
  const olaRow = resultTable.getByRole("row").filter({ hasText: "Ola" });
  await expect(olaRow).toContainText("95,00");
  await expect(olaRow).toContainText("93,00");
  await expect(olaRow).toContainText("244,00");
  const ownRow = resultTable.locator(".rooms-own-row");
  await expect(ownRow).toContainText("92,50");
  await expect(ownRow).toContainText("88,25");
  await expect(ownRow).toContainText("upadek");
  await expect(ownRow).toContainText("228,50");
  const haniaRow = resultTable.getByRole("row").filter({ hasText: "Hania" });
  await expect(haniaRow).toContainText(pl.rooms.table.noJump);
  await expect(haniaRow).toContainText(pl.rooms.state.offline);
  await expect(haniaRow).toContainText("0,00");
  await expect(page.locator(".screen-bar")).toContainText(pl.rooms.result.longest);
  await expect(page.locator(".screen-bar")).toContainText("95,00 m");
  await expect(page.locator(".screen-bar")).toContainText("Ola");
  await expect(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck })).toHaveCount(0);
  await expect(button(page, HILL)).toHaveCount(0);
  await expectFits(page, "the end of the contest");

  await press(button(page, pl.rooms.result.rematch), traits);
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  await expect(page.getByRole("table")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: pl.rooms.room.lobbyBack })).toHaveCount(1);
  expect(room.players.every((player) => player.joinsFromRound === 1)).toBe(true);
  expect(room.players.every((player) => player.scores.every((score) => score === null))).toBe(true);
  await expect(button(page, START)).toBeVisible();
  await expect(button(page, HILL)).toBeVisible();
});

test("another player follows the two rounds and the rematch without the leader's buttons", async ({ page, traits }) => {
  const host = seat({ id: "p-host", key: "host-key", name: "Ola", host: true });
  const world = roomWorld();
  const { room } = await joinedOtherBetween(page, traits, host, world);
  await expect(button(page, pl.rooms.room.settings)).toHaveCount(0);

  room.command(host.key, { type: "start" });
  await expect(page.locator(".game canvas")).toBeVisible();
  finishRound(room);
  await expect(page.getByRole("table", { name: pl.rooms.result.note })).toBeVisible();
  await expect(page.getByText(pl.rooms.result.rematchByLeader)).toBeVisible();
  await expect(button(page, pl.rooms.result.rematch)).toHaveCount(0);
  await expect(button(page, pl.rooms.room.leave)).toBeVisible();

  room.command(host.key, { type: "rematch" });
  await expect(page.locator(".rooms-code")).toHaveText("ACDEFG");
  await expect(page.getByRole("checkbox", { name: pl.rooms.room.readyCheck })).toBeVisible();
  await expect(button(page, HILL)).toHaveCount(0);
});

test("the leader leaves between the rounds and the new leader gets the next round button", async ({ page, traits }) => {
  const host = seat({ id: "p-host", key: "host-key", name: "Ola", host: true });
  const world = roomWorld();
  const { room, own } = await joinedOtherBetween(page, traits, host, world);

  room.command(host.key, { type: "leave" });
  await expect.poll(() => room.hostId).toBe(own.id);
  await expect(button(page, pl.rooms.between.next)).toBeVisible();
  await expect(page.getByText(pl.rooms.between.byItself)).toHaveCount(0);
  await expect(button(page, pl.rooms.room.settings)).toBeVisible();
  await press(button(page, pl.rooms.between.next), traits);
  await expect(page.locator(".game canvas")).toBeVisible();
});

test("a player removed while the others wait leaves the list and a removed player sees the end", async ({
  page,
  traits,
}) => {
  const world = roomWorld({ bots: ["Ola", "Hania"] });
  const room = ownStageRoom(world, { ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  const own = ownOf(room);
  const ola = ownOf(room, "Ola");
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  await expect(page.locator(".rooms-jumping-list")).toContainText("Ola");
  await expect(page.locator(".rooms-jumping-list")).toContainText("Hania");
  await press(page.locator(".rooms-jumping-list").getByRole("button", { name: "Ola" }), traits);
  await expect(heading(page, "Ola", 2)).toBeVisible();
  await press(button(page, pl.rooms.player.remove), traits);
  await press(button(page, pl.rooms.questions.yesRemove), traits);
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  await expect(page.locator(".rooms-jumping-row")).toHaveCount(1);
  await expect(page.locator(".rooms-jumping-list")).toContainText("Hania");
  await expect(page.locator(".rooms-jumping-list")).not.toContainText("Ola");
  await expect(page.getByRole("button", { name: "Ola" })).toHaveCount(0);
  expect(room.players.some((player) => player.id === ola.id)).toBe(false);

  forceRemove(room, own.id);
  await expect(page.getByText(pl.rooms.endReasons.removed)).toBeVisible();
  await expect(heading(page, pl.rooms.room.endTitle, 2)).toBeVisible();
});

test("a late joiner waits in the room with the line from which round they jump", async ({ page, traits }) => {
  const now = Date.now();
  const world = roomWorld();
  const room = addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillId: "own-3",
    phase: "round",
    round: 1,
    roundSeed: 1234,
    roundStartsAtMs: now,
    roundEndsAtMs: now + 90_000,
    hostId: "p-host",
    players: [
      seat({
        id: "p-host",
        key: "host-key",
        name: "Ola",
        host: true,
        scores: [{ distanceM: 95, points: 124, fell: false }, null],
      }),
      seat({ id: "p-second", key: "second-key", name: "Hania" }),
    ],
  });
  await joinRoom(page, traits, "ACDEFG", world, "Jussi");
  const own = ownOf(room);
  expect(own.joinsFromRound).toBe(2);
  await expect(page.getByText(pl.rooms.jump.fromRound(2))).toBeVisible();
  await expect(page.locator(".rooms-own-distance")).toHaveCount(0);
  await expect(page.locator(".rooms-table")).toContainText("Ola");
  await expect(page.locator(".rooms-table")).toContainText("95,00");
  await expect(page.locator(".rooms-jumping-list")).toContainText("Hania");
});

test("a late joiner in the last round is held for a rematch and stands in the list", async ({ page, traits }) => {
  const now = Date.now();
  const world = roomWorld();
  const room = addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillId: "own-3",
    phase: "round",
    round: 2,
    roundSeed: 5678,
    roundStartsAtMs: now,
    roundEndsAtMs: now + ROOM.ROUND_MS,
    hostId: "p-host",
    players: [
      seat({
        id: "p-host",
        key: "host-key",
        name: "Ola",
        host: true,
        scores: [{ distanceM: 95, points: 124, fell: false }, null],
      }),
      seat({ id: "p-late", key: "late-key", name: "Późny", joinsFromRound: 3 }),
    ],
  });
  await joinRoom(page, traits, "ACDEFG", world, "Jussi");
  await expect(page.locator(".rooms-table")).toBeVisible();
  expect(ownOf(room).joinsFromRound).toBe(3);
  await expect(page.getByText(pl.rooms.jump.fromRematch)).toBeVisible();
  await expect(page.getByText(pl.rooms.jump.fromRound(3))).toHaveCount(0);
  await expect(page.locator(".rooms-late-list")).toContainText("Późny");
  await expect(page.locator(".rooms-late-list")).toContainText(pl.rooms.wait.lateRematch);
  await expect(page.locator(".rooms-jumping").locator(".rooms-jumping-list")).toContainText("Ola");
  await expect(page.locator(".rooms-jumping")).not.toContainText("Późny");
});

test("the countdown uses the server's time with the device clock an hour off and stops at in a moment", async ({
  page,
  traits,
}) => {
  await page.addInitScript(() => {
    const now = Date.now.bind(Date);
    Date.now = () => now() + 3_600_000;
  });
  const world = roomWorld({ bots: ["Ola"], nextRoundInMs: 120_000 });
  const room = ownStageRoom(world, { ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  await expect(page.locator(".screen-bar")).toContainText(/\d+ s/u);
  await expect(page.locator(".screen-bar")).not.toContainText(pl.rooms.countdown.inMoment);
  finishRound(room);
  await expect(page.getByRole("table", { name: pl.competition.afterRound(1) })).toBeVisible();
  await expect(page.locator(".screen-bar")).toContainText(/1(19|20) s/u);
  room.nextRoundAtMs = Date.now() - 1000;
  roomView(room);
  await expect(page.locator(".screen-bar")).toContainText(pl.rooms.countdown.inMoment);
});

test("the next round starts by itself when the wait is over", async ({ page, traits }) => {
  const world = roomWorld({ bots: ["Ola"], nextRoundInMs: 400 });
  const room = ownStageRoom(world, { ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi");
  await expect(page.locator(".rooms-own-distance")).toBeVisible();
  // The table between the rounds is shown for 400 ms here, too short to be looked for.
  finishRound(room);
  await expect(page.locator(".game canvas")).toBeVisible();
  await expect.poll(() => [room.phase, room.round]).toEqual(["round", 2]);
});

/** Whether `first` is read and seen before `then`. */
const isAbove = async (first: Locator, then: Locator): Promise<boolean> => {
  const [top, bottom, later] = [await first.boundingBox(), await then.boundingBox(), await then.elementHandle()];
  if (top === null || bottom === null) return false;
  const inOrder = await first.evaluate(
    (element, other) => (element.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    later,
  );
  return inOrder && top.y + top.height <= bottom.y;
};

const FINISHED_BOTS = ["Ola", "Hania", "Ewa", "Iga", "Lena"];
/** The two phones held upright that the end of a contest is measured on. */
const PHONES = [
  [390, 844],
  [320, 640],
] as const;

for (const [width, height] of PHONES) {
  test(`at ${width} px the leader's rematch and the count stand above the results`, async ({ page, traits }) => {
    await page.setViewportSize({ width, height });
    const world = roomWorld({ bots: FINISHED_BOTS });
    ownStageRoom(world, { phase: "finished", ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
    await joinAsOwn(page, traits, "ACDEFG", world);
    const table = page.getByRole("table").first();
    const rematch = button(page, pl.rooms.result.rematch);
    // The leader counts among the ready.
    const count = page.getByRole("main").getByText(pl.rooms.room.readyCount(1, FINISHED_BOTS.length + 1), {
      exact: true,
    });
    await expect(rematch).toBeVisible();
    expect(await isAbove(count, table), "the count").toBe(true);
    expect(await isAbove(rematch, table), "the rematch").toBe(true);
    const box = await rematch.boundingBox();
    const bar = await page.locator(".screen-bar").boundingBox();
    expect(box === null || bar === null ? Number.NaN : box.y + box.height, "no scrolling").toBeLessThanOrEqual(
      bar?.y ?? Number.NaN,
    );
    expect(await isAbove(table, button(page, pl.rooms.room.settings)), "the settings").toBe(true);
    expect(await isAbove(table, button(page, pl.rooms.room.leave)), "leaving").toBe(true);
    await expectFits(page, "the end of the contest on a phone");
  });

  test(`at ${width} px another player's ready check stands above the results of several hills`, async ({
    page,
    traits,
  }) => {
    await page.setViewportSize({ width, height });
    const host = seat({ id: "p-host", key: "host-key", name: "Ola", host: true });
    const world = roomWorld();
    addRoom(world, {
      code: "ACDEFG",
      access: "hidden",
      hillIds: ["own-3", "own-15"],
      phase: "finished",
      round: 4,
      hostId: host.id,
      players: [host, seat({ id: OWN_PLAYER_ID, key: "k".repeat(43), name: "Jussi" })],
    });
    await joinAsOwn(page, traits, "ACDEFG", world, "Jussi", pl, page.getByRole("table").first());
    await expect(page.getByRole("table")).toHaveCount(2);
    const first = page.getByRole("table").first();
    const check = page.getByRole("checkbox", { name: pl.rooms.room.readyCheck });
    expect(await isAbove(page.getByText(pl.rooms.result.rematchByLeader), first), "the note").toBe(true);
    expect(await isAbove(check, first), "the ready check").toBe(true);
    expect(await isAbove(page.getByRole("table").last(), button(page, pl.rooms.room.leave)), "leaving").toBe(true);
    await expectFits(page, "the end of several hills on a phone");
  });
}

/** The two widths of a tablet and a computer, where the buttons of a screen stand in a row. */
const WIDE = [
  [820, 1180],
  [1280, 800],
] as const;

for (const [width, height] of WIDE) {
  test(`at ${width} px the rematch starts on the left edge of the other buttons`, async ({ page, traits }) => {
    test.skip(!traits.desktop, "the widths are set by the test");
    await page.setViewportSize({ width, height });
    const world = roomWorld({ bots: FINISHED_BOTS });
    ownStageRoom(world, { phase: "finished", ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
    await joinAsOwn(page, traits, "ACDEFG", world);
    const left = async (name: string) => (await button(page, name).boundingBox())?.x ?? Number.NaN;
    expect(Math.abs((await left(pl.rooms.result.rematch)) - (await left(pl.rooms.room.settings)))).toBeLessThanOrEqual(
      1,
    );
  });
}

test("rows of one line in the table of a room stay low on a computer", async ({ page, traits }) => {
  test.skip(!traits.desktop, "the width is set by the test");
  await page.setViewportSize({ width: 1280, height: 800 });
  const world = roomWorld({ bots: FINISHED_BOTS });
  ownStageRoom(world, { phase: "finished", ownScores: [{ distanceM: 90, points: 110, fell: false }, null] });
  await joinAsOwn(page, traits, "ACDEFG", world);
  const rows = page.locator(".contest-table tbody tr").filter({ has: page.locator(".rooms-table-open") });
  await expect(rows.first()).toBeVisible();
  const heights = await rows.evaluateAll((all) => all.map((row) => row.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThanOrEqual(46);
});

/** The browser locale of each language and its word for the room, which the words for the leader must name. */
const ROOM_WORDS: Readonly<Record<LanguageId, readonly [locale: string, word: string]>> = {
  pl: ["pl-PL", "pokój"],
  en: ["en-GB", "room"],
  de: ["de-DE", "Raum"],
  nb: ["nb-NO", "rommet"],
  sl: ["sl-SI", "sobo"],
  fi: ["fi-FI", "huonetta"],
  fr: ["fr-FR", "salon"],
  ja: ["ja-JP", "ルーム"],
  cs: ["cs-CZ", "místnost"],
  sk: ["sk-SK", "miestnosť"],
};

const SOFT_HYPHEN = String.fromCodePoint(0xad);

for (const language of LANGUAGE_IDS) {
  const [locale, word] = ROOM_WORDS[language];
  test.describe(`the leader on a 320 px phone in ${language}`, () => {
    test.use({ locale });

    test("is said to lead the room, in the table and the lobby, with a name of the most letters", async ({
      page,
      traits,
    }) => {
      const t = CATALOGS[language].rooms;
      await page.setViewportSize({ width: 320, height: 640 });
      const longName = "W".repeat(MAX_TEAM_NAME_CHARS);
      const leads = t.room.host(longName);
      expect(leads.replaceAll(SOFT_HYPHEN, "")).toContain(word);
      const world = roomWorld();
      const room = addRoom(world, {
        code: "ACDEFG",
        access: "hidden",
        hillId: "own-3",
        phase: "finished",
        round: 2,
        hostId: "p-host",
        players: [
          seat({
            id: "p-host",
            key: "host-key",
            name: longName,
            host: true,
            scores: [
              { distanceM: 95.25, points: 124, fell: true },
              { distanceM: 92.75, points: 118.5, fell: true },
            ],
          }),
        ],
      });
      await serveRooms(page, world);
      await page.goto("/#room=ACDEFG");
      await page.getByRole("textbox", { name: t.join.codeLabel }).fill("ACDEFG");
      await page.getByRole("textbox", { name: t.yourName }).fill("Jussi");
      await press(button(page, t.join.submit), traits);
      const table = page.getByRole("table", { name: t.result.note });
      await expect(table).toBeVisible();
      await expect(table).toContainText(leads);
      expect(await layoutProblems(page)).toEqual([]);

      room.command("host-key", { type: "rematch" });
      await expect(page.locator(".rooms-code")).toBeVisible();
      await expect(page.getByText(leads)).toBeVisible();
      expect(await layoutProblems(page)).toEqual([]);
    });
  });
}
