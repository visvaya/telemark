import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { RoomScoreView } from "../../src/multiplayer/room-protocol";
import { ROOM } from "../../src/multiplayer/room-rules";
import { CHALLENGE_KEY } from "../../src/storage/save-store";
import { openMenu, press } from "./app";
import { CATALOGS } from "./catalogs";
import { expect, type DeviceTraits } from "./fixtures";
import { layoutProblems } from "./layout-audit";
import { addRoom, roomWorld, serveRooms, type RoomsWorld } from "./rooms-world";

export const pl = CATALOGS.pl;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
export const heading = (page: Page, name: string | RegExp, level = 1) => page.getByRole("heading", { name, level });

export async function expectAxe(page: Page, screen: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact ?? "no impact"}): ${violation.nodes
        .slice(0, 3)
        .map((node) => node.target.join(" "))
        .join(", ")}`,
  );
  expect(violations, `axe violations on "${screen}"`).toEqual([]);
}

/** No accessibility violation and no layout fault on the screen. */
export async function expectFits(page: Page, screen: string): Promise<void> {
  await expectAxe(page, screen);
  expect(await layoutProblems(page), `layout problems on "${screen}"`).toEqual([]);
}

export async function openRooms(page: Page, traits: DeviceTraits): Promise<void> {
  await openMenu(page);
  await press(button(page, pl.menu.multiplayer), traits);
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
}

/** After the result, the usual action of a jump leaves the jump for the room. */
export async function goOnFromJump(page: Page, traits: DeviceTraits): Promise<void> {
  const action = page.locator(".touch-pad-left:visible, .after-jump-hints .hint-button.main-action:visible").first();
  await press(traits.touch ? action : page.getByRole("img", { name: /^Skok na skoczni/ }), traits);
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
}

/** Fills the join screen of a link visit and sends it, stopping before the room screen is checked. */
async function joinWithLink(
  page: Page,
  traits: DeviceTraits,
  code: string,
  world: RoomsWorld,
  name = "Jussi",
  catalog = pl,
): Promise<void> {
  await serveRooms(page, world);
  await page.goto(`/#room=${code}`);
  await expect(heading(page, catalog.menu.multiplayer)).toBeVisible();
  await page.getByRole("textbox", { name: catalog.rooms.join.codeLabel }).fill(code);
  const nameBox = page.getByRole("textbox", { name: catalog.rooms.yourName });
  if (await nameBox.isVisible()) await nameBox.fill(name);
  await expectAxe(page, "join with a code");
  await press(button(page, catalog.rooms.join.submit), traits);
}

export async function joinByLink(
  page: Page,
  traits: DeviceTraits,
  code: string,
  world: RoomsWorld,
  name = "Jussi",
): Promise<void> {
  await joinWithLink(page, traits, code, world, name);
  await expect(page.locator(".rooms-code")).toHaveText(code);
}

/** Opens a link to an unknown room code and sends its join form up to the screen that says the room is unreachable. */
export async function openUnreachableRoom(page: Page, traits: DeviceTraits, code: string): Promise<RoomsWorld> {
  const world = roomWorld();
  await serveRooms(page, world);
  await page.goto(`/#room=${code}`);
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill("Jussi");
  await press(button(page, pl.rooms.join.submit), traits);
  await expect(heading(page, pl.rooms.room.unreachableTitle, 2)).toBeVisible();
  return world;
}

/** Tries to close the room when the server refuses the access change, then goes back to the room screen. */
export async function refuseAccessChangeAndGoBack(page: Page, traits: DeviceTraits): Promise<void> {
  const world = roomWorld();
  addRoom(world, { code: "ACDEFG", access: "hidden" });
  await joinByLink(page, traits, "ACDEFG", world);
  await press(button(page, pl.rooms.room.settings), traits);
  world.accessRefusal = "tooOften";
  await press(page.getByRole("radio", { name: new RegExp(`^${pl.rooms.access.closed}`) }), traits);
  await press(button(page, pl.rooms.settings.applyAccess), traits);
  await expect(page.getByText(pl.rooms.settings.tooOften)).toBeVisible();
  await press(button(page, pl.back), traits);
  await expect(page.locator(".rooms-code")).toBeVisible();
}

/** The player key the fake server sees for a page told to use this key. */
const OWN_KEY = "k".repeat(43);
export const OWN_PLAYER_ID = `p-${OWN_KEY.slice(-6)}`;

/** A seat in a fake room, as a test sets it before the page joins. */
export interface RoomSeat {
  id: string;
  key: string;
  name: string;
  host: boolean;
  ready: boolean;
  connected: boolean;
  silenced: boolean;
  phase: "gate" | "flying";
  joinsFromRound: number;
  scores: (RoomScoreView | null)[];
  jumpInputs: (string | null)[];
}

/** A seat of a fake room with the defaults of a connected player who has not jumped yet. */
export function seat(overrides: Partial<RoomSeat> & { id: string; key: string; name: string }): RoomSeat {
  return {
    host: false,
    ready: false,
    connected: true,
    silenced: false,
    phase: "gate",
    joinsFromRound: 1,
    scores: [null, null],
    jumpInputs: [null, null],
    ...overrides,
  };
}

/** The seat of the page player, whose key the page is given before it joins. */
function ownSeat(overrides: Partial<RoomSeat> = {}, name = "Jussi"): RoomSeat {
  return seat({ id: OWN_PLAYER_ID, key: OWN_KEY, name, ...overrides });
}

/** Gives the page a fixed player key before it loads, so a fake room can already hold its seat. */
async function seedPlayerKey(page: Page, key = OWN_KEY): Promise<void> {
  await page.addInitScript(
    ({ storageKey, json }) => {
      localStorage.setItem(storageKey, json);
    },
    {
      storageKey: CHALLENGE_KEY,
      json: JSON.stringify({ key, name: "", days: [], pending: null }),
    },
  );
}

/** Joins a room as the page player with the fixed key, whose seat the fake room may already hold. */
export async function joinAsOwn(
  page: Page,
  traits: DeviceTraits,
  code: string,
  world: RoomsWorld,
  name = "Jussi",
  catalog = pl,
  // A player who has not jumped in a running round arrives at the jump instead.
  arrived = page.locator(".rooms-code, .rooms-table"),
): Promise<void> {
  await seedPlayerKey(page);
  await joinWithLink(page, traits, code, world, name, catalog);
  await expect(arrived).toBeVisible();
}

/** A room of the running round or later with the page player seated, as the tests set it before the join. */
export function ownStageRoom(
  world: RoomsWorld,
  options: {
    phase?: "round" | "between" | "finished";
    round?: number;
    seed?: number;
    ownScores?: (RoomScoreView | null)[];
    hostSeat?: RoomSeat;
    others?: RoomSeat[];
    nextRoundAtMs?: number;
  } = {},
): ReturnType<typeof addRoom> {
  const phase = options.phase ?? "round";
  const round = options.round ?? (phase === "finished" ? 2 : 1);
  const now = Date.now();
  const own = ownSeat({
    host: options.hostSeat === undefined,
    scores: options.ownScores ?? [null, null],
  });
  const players =
    options.hostSeat === undefined
      ? [own, ...(options.others ?? [])]
      : [options.hostSeat, own, ...(options.others ?? [])];
  return addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillId: "own-3",
    phase,
    round,
    hostId: options.hostSeat === undefined ? OWN_PLAYER_ID : options.hostSeat.id,
    players,
    ...(phase === "round"
      ? {
          roundSeed: options.seed ?? (round === 1 ? 1234 : 5678),
          roundStartsAtMs: now,
          roundEndsAtMs: now + ROOM.ROUND_MS,
        }
      : {}),
    ...(options.nextRoundAtMs === undefined ? {} : { nextRoundAtMs: options.nextRoundAtMs }),
  });
}

/** Joins, as a new player, a room whose round already runs while another player still jumps. */
export async function joinRunningRound(page: Page, traits: DeviceTraits, name: string): Promise<void> {
  const world = roomWorld({ bots: ["Ola"] });
  const now = Date.now();
  addRoom(world, {
    code: "ACDEFG",
    access: "hidden",
    hillId: "own-3",
    phase: "round",
    round: 1,
    roundSeed: 1234,
    roundStartsAtMs: now,
    roundEndsAtMs: now + ROOM.ROUND_MS,
  });
  await serveRooms(page, world);
  await page.goto("/#room=ACDEFG");
  await expect(heading(page, pl.menu.multiplayer)).toBeVisible();
  await page.getByRole("textbox", { name: pl.rooms.yourName }).fill(name);
  await press(button(page, pl.rooms.join.submit), traits);
}
