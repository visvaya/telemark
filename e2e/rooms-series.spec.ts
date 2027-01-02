import { OWN_HILLS } from "../src/game/hill-choice";
import type { RoomScoreView } from "../src/multiplayer/room-protocol";
import { press } from "./support/app";
import { expect, test } from "./support/fixtures";
import { button, expectFits, joinAsOwn, joinByLink, OWN_PLAYER_ID, pl, seat } from "./support/rooms-app";
import { addRoom, finishRound, roomView, roomWorld, setPlayerScore } from "./support/rooms-world";

const HILL_IDS = OWN_HILLS.map((hill) => hill.id);
const THREE = HILL_IDS.slice(0, 3);
const OWN_NAMES: Readonly<Record<string, string>> = pl.ownHills;
const titleOf = (index: number): string => {
  const hill = OWN_HILLS[index];
  return hill === undefined ? "" : pl.hillLabel(OWN_NAMES[hill.id] ?? hill.name, hill.kPointM);
};
/** The lobby's way to the choice, whose words say one hill or several. */
const HILL_ROW = new RegExp(`^(${pl.rooms.room.hill}|${pl.competition.hills})`, "u");
const CHOOSE = new RegExp(`^${pl.rooms.series.choose}`, "u");

const score = (distanceM: number, points: number): RoomScoreView => ({ distanceM, points, fell: false });

const settingsOf = (world: ReturnType<typeof roomWorld>) =>
  world.messages.filter(({ message }) => message["type"] === "settings").map(({ message }) => message);

test("the leader chooses the hills on a screen of their own, and the room takes the choice once made", async ({
  page,
  traits,
}) => {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden", hillId: THREE[0] ?? "" });
  await joinByLink(page, traits, "ACDEFG", world);
  await expect(button(page, HILL_ROW)).toContainText(titleOf(0));

  await press(button(page, HILL_ROW), traits);
  const boxes = page.locator(".contest-hill-group").getByRole("checkbox");
  await expect(boxes.first()).toBeChecked();
  await expectFits(page, "the choice of hills");
  await press(button(page, pl.competition.clearHills), traits);
  await expect(page.getByText(pl.competition.noHill)).toBeInViewport();
  await expect(button(page, CHOOSE)).toBeDisabled();
  await button(page, CHOOSE).dispatchEvent("click");
  await press(button(page, pl.back), traits);
  await expect(button(page, HILL_ROW)).toContainText(titleOf(0));
  // Opening and ticking say only that the leader is at it: the room hears its own choice again, not the unfinished one.
  const kept = { type: "settings", hillIds: THREE.slice(0, 1), doubleCup: false };
  expect(settingsOf(world)).toEqual([kept]);

  await press(button(page, HILL_ROW), traits);
  await press(boxes.nth(1), traits);
  await press(boxes.nth(2), traits);
  await press(button(page, CHOOSE), traits);
  await expect(button(page, HILL_ROW)).toContainText(pl.competition.eventCount(3));
  expect(settingsOf(world).at(-1)).toEqual({ type: "settings", hillIds: THREE, doubleCup: false });
});

test("a leader who keeps ticking keeps the lead and the choice, and one who stops loses it", async ({
  page,
  traits,
}) => {
  const guest = seat({ id: "p-ola", key: "ola-key", name: "Ola", ready: true });
  const world = roomWorld();
  const own = THREE.slice(0, 1);
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", hillIds: own, players: [guest] });
  await page.clock.install();
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, HILL_ROW), traits);
  // The room hears of the opening, before any tick.
  await expect.poll(() => settingsOf(world).length).toBe(1);
  const box = page.locator(".contest-hill-group").getByRole("checkbox").nth(1);
  /** The same time goes by for the room and for the page. */
  const wait = async (ms: number) => {
    room.elapse(ms);
    await page.clock.fastForward(ms);
  };
  const tickLater = async (heard: number) => {
    await wait(25_000);
    await press(box, traits);
    await expect.poll(() => settingsOf(world).length).toBe(heard);
  };
  await tickLater(2);
  await tickLater(3);
  await tickLater(4);
  // A tick soon after one that the room heard tells it nothing new.
  await press(box, traits);
  await expect(button(page, CHOOSE)).toBeVisible();
  await expect(box).not.toBeChecked();

  await wait(61_000);
  await expect(button(page, CHOOSE)).toHaveCount(0);
  // The room only ever heard its own choice, never the unfinished one.
  const heard = { type: "settings", hillIds: own, doubleCup: false };
  expect(settingsOf(world)).toEqual([heard, heard, heard, heard]);
});

test("the choice of hills closes when the lead passes or a round starts", async ({ page, traits }) => {
  const other = seat({ id: "p-other", key: "other-key", name: "Ola" });
  const world = roomWorld();
  const room = addRoom(world, { code: "ACDEFG", access: "hidden", players: [other] });
  await joinByLink(page, traits, "ACDEFG", world);
  const ownId = room.players.find((player) => player.id !== other.id)?.id ?? "";
  await press(button(page, HILL_ROW), traits);
  await expect(button(page, CHOOSE)).toBeVisible();

  room.setHost(other.id);
  roomView(room);
  await expect(button(page, CHOOSE)).toHaveCount(0);
  await expect(page.locator(".rooms-code")).toBeVisible();

  room.setHost(ownId);
  roomView(room);
  await press(button(page, HILL_ROW), traits);
  await expect(button(page, CHOOSE)).toBeVisible();
  room.startRound(1);
  await expect(page.locator(".game canvas")).toBeVisible();
  await expect(button(page, CHOOSE)).toHaveCount(0);
});

test("the others read every ticked hill in the lobby, under a heading that folds them", async ({ page, traits }) => {
  const host = seat({ id: "p-host", key: "host-key", name: "Ola", host: true });
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden", hillIds: HILL_IDS, players: [host], hostId: host.id });
  await joinByLink(page, traits, "ACDEFG", world);
  const heading = button(page, new RegExp(`^${pl.competition.hills}`, "u"));
  await expect(heading).toContainText(pl.competition.eventCount(HILL_IDS.length));
  await expect(page.locator(".rooms-hills li")).toHaveCount(HILL_IDS.length);
  await expect(page.locator(".rooms-hills li").last()).toHaveText(titleOf(HILL_IDS.length - 1));
  await expectFits(page, "the lobby with every hill");
  await press(heading, traits);
  await expect(page.locator(".rooms-hills")).toHaveCount(0);
});

test("a series shows each hill, then the classification and the next hill, and ends with the cup", async ({
  page,
  traits,
}) => {
  const now = Date.now();
  const world = roomWorld();
  const room = addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillIds: THREE,
    phase: "round",
    round: 2,
    roundSeed: 5678,
    roundStartsAtMs: now,
    roundEndsAtMs: now + 90_000,
    hostId: OWN_PLAYER_ID,
    players: [
      seat({
        id: OWN_PLAYER_ID,
        key: "k".repeat(43),
        name: "Jussi",
        host: true,
        scores: [score(92, 118), score(88, 110)],
      }),
      seat({ id: "p-ola", key: "ola-key", name: "Ola", scores: [score(95, 124), null] }),
    ],
  });
  await joinAsOwn(page, traits, "ACDEFG", world);
  await expect(page.getByRole("heading", { name: `${titleOf(0)}, 1 z 3` })).toBeVisible();

  setPlayerScore(room, "p-ola", score(96, 126));
  finishRound(room);
  const hillTable = page.getByRole("table", { name: pl.rooms.series.results });
  const cupTable = page.getByRole("table", { name: pl.competition.classification });
  await expect(hillTable).toContainText("96,00");
  await expect(cupTable.getByRole("row").nth(1)).toContainText("Ola");
  await expect(cupTable.getByRole("row").nth(1)).toContainText("+100");
  await expect(cupTable.getByRole("row").nth(2)).toContainText("+80");
  await expect(page.getByText(`${titleOf(1)}, 2 z 3`)).toBeVisible();
  await expect(page.locator(".screen-bar")).toContainText(pl.rooms.series.nextHill);
  await expectFits(page, "the break after a hill");
  const namesOf = (table: typeof hillTable) =>
    table
      .locator("tbody th")
      .first()
      .evaluate((cell) => [cell.getBoundingClientRect().left, getComputedStyle(cell).fontSize]);
  expect(await namesOf(cupTable), "the two tables read as one").toEqual(await namesOf(hillTable));

  // The other player jumps the rest alone; the time on the gate runs out for the page player.
  await press(button(page, pl.rooms.series.nextHill), traits);
  await expect(page.locator(".live-plate")).toContainText("2 z 3");
  setPlayerScore(room, "p-ola", score(80, 100));
  finishRound(room);
  await expect(page.getByText(pl.competition.afterRound(1)).first()).toBeVisible();
  for (const round of [4, 5, 6]) {
    await press(button(page, new RegExp(`^(${pl.rooms.between.next}|${pl.rooms.series.nextHill})$`, "u")), traits);
    await expect(page.locator(".live-plate")).toBeVisible();
    expect(room.round).toBe(round);
    finishRound(room);
  }

  await expect(page.getByText(pl.rooms.series.endNote(3))).toBeVisible();
  await expect(page.locator("h2.rooms-winner")).toHaveText("Ola");
  await expect(cupTable.getByRole("row").nth(1)).toContainText("200");
  // A hill without a jump gives no place in its table, as the cup gives no points for it.
  await expect(hillTable.locator(".rooms-own-row")).toHaveCount(1);
  await expect(hillTable.getByRole("row").filter({ hasText: "Jussi" }).locator(".contest-place")).toHaveText(
    pl.competition.noJump,
  );
  await expect(page.locator(".screen-bar")).toContainText("Ola");
  await expectFits(page, "the end of a series");
  // The own row that describes the screen stays with the table still open.
  await press(button(page, new RegExp(`^${pl.competition.classification}`, "u")), traits);
  await expect(page.locator("#rooms-own-row")).toHaveCount(1);

  await press(button(page, pl.rooms.result.rematch), traits);
  await expect(button(page, HILL_ROW)).toContainText(pl.competition.eventCount(3));
});

test("a break after a hill nobody jumped shows no countdown and no automatic start", async ({ page, traits }) => {
  const host = seat({ id: "p-host", key: "host-key", name: "Ola", host: true });
  const own = seat({ id: OWN_PLAYER_ID, key: "k".repeat(43), name: "Jussi" });
  const world = roomWorld();
  const players = [host, own];
  // A seeded room has no next start set: its break waits for the leader.
  addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillIds: THREE,
    phase: "between",
    round: 2,
    hostId: host.id,
    players,
  });
  const hillTable = page.getByRole("table", { name: pl.rooms.series.results });
  await joinAsOwn(page, traits, "ACDEFG", world, "Jussi", pl, hillTable);
  await expect(page.getByText(`${titleOf(1)}, 2 z 3`)).toBeVisible();
  await expect(page.locator(".screen-bar")).toContainText(pl.rooms.series.nextHill);
  await expect(page.locator(".screen-bar")).not.toContainText(pl.rooms.countdown.inMoment);
  await expect(page.getByText(pl.rooms.series.nextByItself)).toHaveCount(0);
  await expect(page.getByText(pl.rooms.series.nextByLeader)).toBeVisible();
  await expectFits(page, "the break that waits for the leader");
});

test("a tablet held upright keeps a name and its role on one line in the results", async ({ page, traits }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  const world = roomWorld();
  const own = seat({
    id: OWN_PLAYER_ID,
    key: "k".repeat(43),
    name: "Player 1",
    host: true,
    scores: [score(92, 118), score(88, 110)],
  });
  addRoom(world, { code: "ACDEFG", access: "hidden", phase: "finished", round: 2, hostId: own.id, players: [own] });
  await joinAsOwn(page, traits, "ACDEFG", world, "Player 1");
  const words = page.locator(".rooms-table .rooms-own-row .rooms-word");
  await expect(words.first()).toBeVisible();
  const tops = await words.evaluateAll((all) => all.map((word) => Math.round(word.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
});
