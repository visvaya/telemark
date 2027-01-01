// Players in separate browsers against the room server that is published, in the host's own runtime, which serves
// the page as well. Runs only as `pnpm test:browser:rooms` (docs/testing.md).
import { devices, type Browser, type BrowserContext, type Page, type WebSocketRoute } from "@playwright/test";
import { ROOM_RIVALS } from "../src/game/competition-rivals";
import { ROOM } from "../src/multiplayer/room-rules";
import { startServer, untilAnswers, type CheckServer } from "../scripts/lib/check-server.mjs";
import { openMenu, press } from "./support/app";
import { collectProblems, expect, prepareContext, test as base, type DeviceTraits } from "./support/fixtures";
import { playJump } from "./support/jump";
import { button, goOnFromJump, heading, openRooms, pl } from "./support/rooms-app";

const COMPUTER: DeviceTraits = { project: "computer", desktop: true, touch: false, landscape: true };
const PHONE: DeviceTraits = { project: "phone", desktop: false, touch: true, landscape: false };

const START = new RegExp(`^${pl.rooms.room.start}`);
const ROOM_CODE = new RegExp(`^[${ROOM.CODE_ALPHABET}]{${ROOM.CODE_CHARS}}$`);
/** The longest wait between two tries of a lost connection, with room to spare. */
const RECONNECT_TIMEOUT_MS = 30_000;
/** Two rounds of real jumps, the connections and the screens between them. */
const CONTEST_TIMEOUT_MS = 240_000;

interface Player {
  readonly page: Page;
  readonly traits: DeviceTraits;
  readonly name: string;
}

/** Another player in a browser context of their own, with the game not loaded yet. */
type Join = (name: string, traits: DeviceTraits) => Promise<Player & { readonly context: BrowserContext }>;

/** Reports every request of a context that failed or was answered with an error. */
function collectFailedRequests(context: BrowserContext, problems: string[]): void {
  context.on("requestfailed", (request) => {
    problems.push(`failed request: ${request.url()} ${request.failure()?.errorText ?? ""}`);
  });
  context.on("response", (response) => {
    if (response.status() >= 400) problems.push(`refused request: ${response.status()} ${response.url()}`);
  });
}

async function newPlayerContext(browser: Browser, origin: string, traits: DeviceTraits): Promise<BrowserContext> {
  const context = await browser.newContext({
    ...(traits.touch ? devices["Pixel 7"] : {}),
    baseURL: origin,
  });
  await prepareContext(context, "none");
  return context;
}

const test = base.extend<{ server: CheckServer; join: Join; failedRequests: void }>({
  // Fresh state for each test, so the limits on making and joining rooms start over.
  server: async ({ browserName }, provide) => {
    const server = await startServer(`telemark-rooms-${browserName}-`);
    try {
      await untilAnswers(`${server.origin}/release.json`, server.server);
      await provide(server);
    } finally {
      await server.stop();
    }
  },
  baseURL: async ({ server }, provide) => {
    await provide(server.origin);
  },
  // For the first player's context, whose console errors are already watched.
  failedRequests: [
    async ({ context, pageProblems }, provide) => {
      collectFailedRequests(context, pageProblems);
      await provide();
    },
    { auto: true },
  ],
  join: async ({ browser, server }, provide) => {
    const problems: string[] = [];
    const others: { context: BrowserContext; focusVerdicts: () => Promise<void> }[] = [];
    await provide(async (name, traits) => {
      const context = await newPlayerContext(browser, server.origin, traits);
      const focusVerdicts = collectProblems(context, problems);
      collectFailedRequests(context, problems);
      others.push({ context, focusVerdicts });
      return { context, page: await context.newPage(), traits, name };
    });
    for (const { focusVerdicts } of others) await focusVerdicts();
    // Copied before any context closes: a request that a closing page gives up is not a failure of the game.
    const seen = [...problems];
    for (const { context } of others) await context.close();
    expect(seen, "errors and failed requests of the other players").toEqual([]);
  },
});

const roomCode = (page: Page) => page.getByText(ROOM_CODE);
/** A player's line of the lobby: their name, as the room shows it, and their state. */
const lobbyLine = (page: Page, name: string) =>
  page.getByRole("region", { name: pl.rooms.players }).getByRole("listitem").filter({ hasText: name });
const playerCount = (players: number) => pl.rooms.list.playersCount(players, ROOM.DEFAULT_PLACES);

async function submitName(player: Player): Promise<void> {
  await player.page.getByRole("textbox", { name: pl.rooms.yourName }).fill(player.name);
}

/** From a fresh page to the lobby of a new room; gives back the room's code. */
async function makeRoom(player: Player, access: "hidden" | "open", roomName: string): Promise<string> {
  const { page, traits } = player;
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.make), traits);
  await submitName(player);
  await page.getByRole("textbox", { name: pl.rooms.make.roomName }).fill(roomName);
  await press(page.getByRole("radio", { name: pl.rooms.access[access] }), traits);
  await press(button(page, pl.rooms.make.submit), traits);
  await expect(roomCode(page)).toBeVisible();
  return (await roomCode(page).textContent()) ?? "";
}

async function joinWithCode(player: Player, code: string): Promise<void> {
  const { page, traits } = player;
  await openRooms(page, traits);
  await press(button(page, pl.rooms.mode.join), traits);
  await page.getByRole("textbox", { name: pl.rooms.join.codeLabel }).fill(code);
  await submitName(player);
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(roomCode(page)).toHaveText(code);
}

/** Sends a chat line; the first one of a browser goes after the rules of the chat have been accepted. */
async function say(player: Player, text: string): Promise<void> {
  const { page, traits } = player;
  const field = page.getByRole("textbox", { name: pl.rooms.chat.field });
  await field.fill(text);
  await field.press("Enter");
  await press(button(page, pl.rooms.rules.accept), traits);
  await expect(field).toHaveValue(text);
  await field.press("Enter");
  await expect(field).toHaveValue("");
}

/**
 * Lets a test cut the room connection of a context: the sockets pass their messages through unchanged, and while
 * the line is down every new one is closed at once.
 */
async function cuttableLine(context: BrowserContext): Promise<{ cut: () => Promise<void>; mend: () => void }> {
  const open = new Set<WebSocketRoute>();
  let down = false;
  await context.routeWebSocket(/\/api\/rooms\//, (socket) => {
    if (down) {
      void socket.close();
      return;
    }
    socket.connectToServer();
    open.add(socket);
  });
  return {
    cut: async () => {
      down = true;
      await Promise.all(Array.from(open, (socket) => socket.close()));
      open.clear();
    },
    mend: () => {
      down = false;
    },
  };
}

/** Both jump the running round at the same time and go back to the room; gives back the distance each was told. */
async function jumpRound(players: readonly Player[]): Promise<(string | null)[]> {
  return Promise.all(
    players.map(async ({ page, traits }) => {
      const { distance, announcement } = await playJump(page, traits);
      // A disqualified jump has no distance, and the table would agree with that.
      expect(distance, announcement).toMatch(/^\d+,\d+$/);
      await goOnFromJump(page, traits);
      return distance;
    }),
  );
}

interface FinalTable {
  readonly winner: string;
  /** Each row as place, name, both jumps and points. */
  readonly rows: readonly string[][];
}

async function finalTable(page: Page): Promise<FinalTable> {
  const table = page.getByRole("table", { name: pl.rooms.result.note });
  await expect(table).toBeVisible();
  const rows = await table
    .locator("tbody tr")
    .evaluateAll((all) =>
      all.map((row) =>
        Array.from(row.querySelectorAll("th, td"), (cell) => cell.textContent.replaceAll("\u00ad", "").trim()),
      ),
    );
  const winner = await heading(page, /Ala|Ola/, 2).textContent();
  return { winner: winner ?? "", rows };
}

test("two players play a whole contest, with the chat and a lost connection in the lobby", async ({ page, join }) => {
  test.setTimeout(CONTEST_TIMEOUT_MS);
  const leader: Player = { page, traits: COMPUTER, name: "Ala" };
  const guest = await join("Ola", PHONE);
  const line = await cuttableLine(guest.context);

  const code = await makeRoom(leader, "hidden", "Zawody");
  await openMenu(guest.page);
  await joinWithCode(guest, code);
  await expect(lobbyLine(leader.page, guest.name)).toBeVisible();
  await expect(lobbyLine(guest.page, leader.name)).toBeVisible();

  await say(leader, "Powodzenia");
  await expect(guest.page.getByText("Powodzenia", { exact: true })).toBeVisible();
  await say(guest, "Nawzajem");
  await expect(leader.page.getByText("Nawzajem", { exact: true })).toBeVisible();

  await line.cut();
  await expect(guest.page.getByText(pl.rooms.room.reconnecting).first()).toBeVisible();
  await expect(lobbyLine(leader.page, guest.name)).toContainText(pl.rooms.state.offline);
  line.mend();
  await expect(guest.page.getByText(pl.rooms.room.reconnecting)).toHaveCount(0, { timeout: RECONNECT_TIMEOUT_MS });
  await expect(roomCode(guest.page)).toHaveText(code);
  await expect(lobbyLine(leader.page, guest.name)).not.toContainText(pl.rooms.state.offline);
  // The same seat: still two players, and one line with the name.
  await expect(leader.page.getByText(playerCount(2)).first()).toBeVisible();
  await expect(lobbyLine(leader.page, guest.name)).toHaveCount(1);

  await press(guest.page.getByRole("checkbox", { name: pl.rooms.room.readyCheck }), guest.traits);
  await expect(lobbyLine(leader.page, guest.name)).toContainText(pl.rooms.state.ready);

  await press(button(leader.page, START), leader.traits);
  const first = await jumpRound([leader, guest]);
  await press(button(leader.page, pl.rooms.between.next), leader.traits);
  const second = await jumpRound([leader, guest]);

  const table = await finalTable(leader.page);
  expect(await finalTable(guest.page)).toEqual(table);
  expect(table.rows).toHaveLength(2);
  [leader, guest].forEach((player, index) => {
    const row = table.rows.find((cells) => cells[1]?.startsWith(player.name) === true) ?? [];
    for (const [column, distance] of [first[index], second[index]].entries()) {
      const cell = row[2 + column]?.match(/\d+,\d+/)?.[0];
      expect(cell, `jump ${column + 1} of ${player.name}`).toBe(distance);
    }
    expect(row[4], `points of ${player.name}`).toMatch(/^\d/);
  });
  // Equal jumps share the win: the heading names everybody in the first place.
  const leading = table.rows.filter((cells) => cells[0] === table.rows[0]?.[0]);
  const names = leading.map((cells) => cells[1]?.split(pl.punctuation.list)[0]);
  expect(new Set(table.winner.split(pl.punctuation.list))).toEqual(new Set(names));
});

/** The rows of the table with this name, each as the texts of its cells. */
async function tableRows(page: Page, name: string): Promise<string[][]> {
  const table = page.getByRole("table", { name });
  await expect(table).toBeVisible();
  return table
    .locator("tbody tr")
    .evaluateAll((all) =>
      all.map((row) =>
        Array.from(row.querySelectorAll("th, td"), (cell) => cell.textContent.replaceAll("\u00ad", "").trim()),
      ),
    );
}

test("two players play a whole competition of two hills", async ({ page, join }) => {
  test.setTimeout(2 * CONTEST_TIMEOUT_MS);
  const leader: Player = { page, traits: COMPUTER, name: "Ala" };
  const guest = await join("Ola", PHONE);
  const players = [leader, guest];

  const code = await makeRoom(leader, "hidden", "Puchar");
  await openMenu(guest.page);
  await joinWithCode(guest, code);

  await press(button(leader.page, new RegExp(`^${pl.rooms.room.hill}`)), leader.traits);
  await leader.page.locator(".contest-hill-group").getByRole("checkbox", { checked: false }).first().click();
  await press(button(leader.page, new RegExp(`^${pl.rooms.series.choose}`)), leader.traits);
  await expect(button(leader.page, new RegExp(`^${pl.competition.hills}`))).toContainText(pl.competition.eventCount(2));
  await expect(button(guest.page, new RegExp(`^${pl.competition.hills}`))).toContainText(pl.competition.eventCount(2));

  await press(guest.page.getByRole("checkbox", { name: pl.rooms.room.readyCheck }), guest.traits);
  await expect(lobbyLine(leader.page, guest.name)).toContainText(pl.rooms.state.ready);
  await press(button(leader.page, START), leader.traits);
  await jumpRound(players);
  await press(button(leader.page, pl.rooms.between.next), leader.traits);
  await jumpRound(players);

  // Between the hills both read the same classification.
  const afterFirst = await tableRows(leader.page, pl.competition.classification);
  expect(await tableRows(guest.page, pl.competition.classification)).toEqual(afterFirst);
  await press(button(leader.page, pl.rooms.series.nextHill), leader.traits);
  await jumpRound(players);
  await press(button(leader.page, pl.rooms.between.next), leader.traits);
  await jumpRound(players);

  await expect(guest.page.getByText(pl.rooms.series.endNote(2))).toBeVisible();
  const cup = await tableRows(leader.page, pl.competition.classification);
  expect(await tableRows(guest.page, pl.competition.classification)).toEqual(cup);
  expect(cup).toHaveLength(2);
  // The winner of a competition gets 100 points and the next one 80, equal places share them.
  const total = cup.reduce((sum, row) => sum + Number(row.at(-1)), 0);
  expect([360, 380, 400]).toContain(total);
});

test("two players and computer jumpers play two hills to the end", async ({ page, join }) => {
  test.setTimeout(2 * CONTEST_TIMEOUT_MS);
  const leader: Player = { page, traits: COMPUTER, name: "Ala" };
  const guest = await join("Ola", PHONE);
  const players = [leader, guest];

  const code = await makeRoom(leader, "hidden", "Z rywalami");
  await openMenu(guest.page);
  await joinWithCode(guest, code);

  await press(button(leader.page, pl.rooms.room.settings), leader.traits);
  await leader.page.getByRole("combobox", { name: pl.rooms.computers.label }).selectOption("2");
  await press(button(leader.page, pl.back), leader.traits);
  // Both read how many will come and at which level.
  const computers = ROOM.DEFAULT_PLACES - players.length;
  for (const player of players) {
    await expect(player.page.getByText(pl.rooms.computers.label).locator("..")).toContainText(
      `${computers}${pl.punctuation.list}${pl.competition.levels[2]}`,
    );
  }
  await press(button(leader.page, new RegExp(`^${pl.rooms.room.hill}`)), leader.traits);
  await leader.page.locator(".contest-hill-group").getByRole("checkbox", { checked: false }).first().click();
  await press(button(leader.page, new RegExp(`^${pl.rooms.series.choose}`)), leader.traits);
  await press(guest.page.getByRole("checkbox", { name: pl.rooms.room.readyCheck }), guest.traits);
  await expect(lobbyLine(leader.page, guest.name)).toContainText(pl.rooms.state.ready);

  await press(button(leader.page, START), leader.traits);
  await jumpRound(players);
  await press(button(leader.page, pl.rooms.between.next), leader.traits);
  await jumpRound(players);
  await press(button(leader.page, pl.rooms.series.nextHill), leader.traits);
  await jumpRound(players);
  await press(button(leader.page, pl.rooms.between.next), leader.traits);
  await jumpRound(players);

  await expect(guest.page.getByText(pl.rooms.series.endNote(2))).toBeVisible();
  const cup = await tableRows(leader.page, pl.competition.classification);
  expect(await tableRows(guest.page, pl.competition.classification)).toEqual(cup);
  expect(cup).toHaveLength(ROOM.DEFAULT_PLACES);
  // Nobody opens a screen of a computer jumper.
  for (const { name } of ROOM_RIVALS.slice(0, computers)) {
    expect(cup.some((row) => row[1]?.includes(name) === true)).toBe(true);
    await expect(button(leader.page, new RegExp(name))).toHaveCount(0);
  }
});

test("a room is listed only when public, is joined by its link and goes on without its first leader", async ({
  page,
  join,
}) => {
  const leader: Player = { page, traits: COMPUTER, name: "Ala" };
  const other = await join("Ewa", COMPUTER);
  const guest = await join("Ola", PHONE);

  const hiddenCode = await makeRoom(leader, "hidden", "Ukryty pokoik");
  // Made after the hidden one, so a list that shows it is newer than both.
  await makeRoom(other, "open", "Jawny pokoik");
  await openMenu(guest.page);
  await openRooms(guest.page, guest.traits);
  await press(button(guest.page, pl.rooms.mode.list), guest.traits);
  await expect(button(guest.page, /Jawny pokoik/)).toBeVisible();
  await expect(guest.page.getByText("Ukryty pokoik")).toHaveCount(0);

  await guest.page.goto(`/#room=${hiddenCode}`);
  await expect(guest.page.getByRole("textbox", { name: pl.rooms.join.codeLabel })).toHaveValue(hiddenCode);
  await submitName(guest);
  await press(button(guest.page, pl.rooms.join.submit), guest.traits);
  await expect(roomCode(guest.page)).toHaveText(hiddenCode);
  await expect(lobbyLine(leader.page, guest.name)).toBeVisible();

  await press(button(leader.page, pl.rooms.room.leave), leader.traits);
  await press(button(leader.page, pl.rooms.questions.confirmLeave), leader.traits);
  await expect(heading(leader.page, pl.rooms.mode.list, 2)).toBeVisible();
  await expect(lobbyLine(guest.page, pl.rooms.room.host(guest.name))).toBeVisible();
  await press(button(guest.page, START), guest.traits);
  await expect(guest.page.getByRole("img", { name: /^Skok na skoczni/ })).toBeVisible();
});
