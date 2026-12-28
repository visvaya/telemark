import { ROOM, utcDayOf, type RoomAccess } from "./room-rules";

/** A room as it appears in the list; internal fields never leave the list object. */
export interface ListedRoom {
  /** The random list id of the room, which also names its object. */
  id: string;
  access: Exclude<RoomAccess, "hidden">;
  /** The room's own name, or the leader's name when it has none, or null before anyone joined. */
  name: string | null;
  /** The name of the player who leads the room now, or null before anyone joined. */
  hostName: string | null;
  hillId: string;
  /** How many players are in the room. */
  players: number;
  /** How many of them are connected now; nobody connected leaves the room out of the list. */
  connected: number;
  places: number;
  state: "waiting" | "playing";
  createdAtMs: number;
  updatedAtMs: number;
  /** Changes whenever something of the row changes; a report with the same revision changes nothing. */
  revision: number;
}

/** What the list tells everybody. */
export interface ListedRoomView {
  id: string;
  access: Exclude<RoomAccess, "hidden">;
  name: string | null;
  hostName: string | null;
  hillId: string;
  players: number;
  places: number;
  state: "waiting" | "playing";
}

/** A code the list has given to a room; a retired code stays out of use until its time passes. */
export interface CodeClaim {
  code: string;
  roomId: string;
  /** The hash of the key that made the room, never a view field. */
  owner: string;
  /** When a retired code may be given out again; null while the code names its room. */
  retiredUntilMs: number | null;
}

export const LIST_SCHEMA_VERSION = ROOM.LIST_SCHEMA_VERSION;

export interface ListMeter {
  granted: number;
  spent: number;
  day: number;
}

/** Everything the list object keeps, ready in one row; the listed rows are also kept one by one. */
export interface ListData {
  schemaVersion: typeof LIST_SCHEMA_VERSION;
  meter: ListMeter;
  codes: readonly CodeClaim[];
  listed: readonly ListedRoom[];
}

export type ClaimOutcome = "ok" | "taken" | "listFull" | "ownerBusy" | "failed";

export const emptyList = (): ListData => ({
  schemaVersion: LIST_SCHEMA_VERSION,
  meter: { granted: 0, spent: 0, day: 0 },
  codes: [],
  listed: [],
});

/** Whether a listed row has missed its renewal time. */
export const isRowStale = (row: ListedRoom, nowMs: number): boolean => nowMs - row.updatedAtMs > ROOM.LIST_EXPIRE_MS;

/** Whether a row is shown in the list: renewed, somebody connected and not full. */
const isRowVisible = (row: ListedRoom, nowMs: number): boolean =>
  !isRowStale(row, nowMs) && row.connected > 0 && row.players < row.places;

const waitRank = (row: ListedRoom): number => (row.state === "waiting" ? 0 : 1);

/** The rows the list answers: waiting first, then more players, then newer, at most the return limit. */
export function visibleRooms(listed: readonly ListedRoom[], nowMs: number): ListedRoomView[] {
  return listed
    .filter((row) => isRowVisible(row, nowMs))
    .toSorted((a, b) => {
      const wait = waitRank(a) - waitRank(b);
      if (wait !== 0) return wait;
      if (b.players !== a.players) return b.players - a.players;
      if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
      return a.id.localeCompare(b.id);
    })
    .slice(0, ROOM.LIST_RETURN_LIMIT)
    .map((row) => ({
      id: row.id,
      access: row.access,
      name: row.name,
      hostName: row.hostName,
      hillId: row.hillId,
      players: row.players,
      places: row.places,
      state: row.state,
    }));
}

/** A claim that still names its room. */
const claimIsActive = (claim: CodeClaim): boolean => claim.retiredUntilMs === null;

/** Whether a claim keeps its code out of use now: active, or retired but not for a day yet. */
const claimBlocks = (claim: CodeClaim, nowMs: number): boolean =>
  claim.retiredUntilMs === null || claim.retiredUntilMs > nowMs;

/** The claims with their expired retirements dropped. */
export const dropExpiredClaims = (codes: readonly CodeClaim[], nowMs: number): CodeClaim[] =>
  codes.filter((claim) => claim.retiredUntilMs === null || claim.retiredUntilMs > nowMs);

/** The active claims owned by one key. */
export const claimsOwnedBy = (codes: readonly CodeClaim[], owner: string): CodeClaim[] =>
  codes.filter((claim) => claimIsActive(claim) && claim.owner === owner);

/** The active claim of a code, or null when it names no room. */
export const roomOfCode = (codes: readonly CodeClaim[], code: string): string | null =>
  codes.find((claim) => claim.code === code && claimIsActive(claim))?.roomId ?? null;

/** Whether a code can be given to a room: unused, or its retirement is over. */
export const codeIsFree = (codes: readonly CodeClaim[], code: string, nowMs: number): boolean =>
  !codes.some((claim) => claim.code === code && claimBlocks(claim, nowMs));

/** The rows that have to be dropped because their room did not renew them. */
export const staleRows = (listed: readonly ListedRoom[], nowMs: number): ListedRoom[] =>
  listed.filter((row) => isRowStale(row, nowMs));

/** The same row with its renewal time now; the content is unchanged. */
export const renewedRow = (row: ListedRoom, nowMs: number): ListedRoom => ({ ...row, updatedAtMs: nowMs });

/** Rows of the ready snapshot equal to `next` in content, not counting the renewal time. */
export function sameListedContent(a: ListedRoom, b: ListedRoom): boolean {
  return (
    a.id === b.id &&
    a.access === b.access &&
    a.name === b.name &&
    a.hostName === b.hostName &&
    a.hillId === b.hillId &&
    a.players === b.players &&
    a.connected === b.connected &&
    a.places === b.places &&
    a.state === b.state &&
    a.createdAtMs === b.createdAtMs &&
    a.revision === b.revision
  );
}

/** Rows of a listed table that change between two snapshots. */
export interface ListedDiff {
  upserts: ListedRoom[];
  deletes: string[];
}

/** The listed rows to insert or update and the ids to delete when `next` replaces `previous`. */
export function listedDiff(previous: readonly ListedRoom[], next: readonly ListedRoom[]): ListedDiff {
  const old = new Map(previous.map((row) => [row.id, JSON.stringify(row)]));
  const upserts: ListedRoom[] = [];
  for (const row of next) {
    if (old.get(row.id) !== JSON.stringify(row)) upserts.push(row);
    old.delete(row.id);
  }
  return { upserts, deletes: [...old.keys()] };
}

/** The number of rows the list object writes when `next` replaces `previous`: meta plus changed room rows. */
function listedWriteCount(previous: readonly ListedRoom[], next: readonly ListedRoom[]): number {
  const diff = listedDiff(previous, next);
  return 1 + diff.upserts.length + diff.deletes.length;
}

/** The meter after a top-up on `nowMs`: a new day withdraws the old day's unspent rows. */
export function withListTopUp(meter: ListMeter, rows: number, nowMs: number): ListMeter {
  if (rows === 0) return meter;
  const today = utcDayOf(nowMs);
  return meter.day < today
    ? { granted: meter.spent + rows, spent: meter.spent, day: today }
    : { granted: meter.granted + rows, spent: meter.spent, day: meter.day };
}

/** Rows a first write creates: two tables, the meta row and any listed rows. */
const LIST_FIRST_ROWS = 5;

/** Rows the list object writes to change `next` from `previous`, including the first write. */
export const listWriteCost = (previous: ListData | null, next: ListData): number =>
  previous === null ? LIST_FIRST_ROWS + next.listed.length : listedWriteCount(previous.listed, next.listed);

/** The listed row a room reports, or null when that room is not listed. */
export function listedRowOf(
  room: {
    id: string;
    access: RoomAccess;
    name: string | null;
    hostName: string | null;
    hillId: string;
    players: number;
    connected: number;
    places: number;
    state: "waiting" | "playing";
    createdAtMs: number;
    revision: number;
  },
  nowMs: number,
): ListedRoom | null {
  if (room.access === "hidden") return null;
  return {
    id: room.id,
    access: room.access,
    name: room.name,
    hostName: room.hostName,
    hillId: room.hillId,
    players: room.players,
    connected: room.connected,
    places: room.places,
    state: room.state,
    createdAtMs: room.createdAtMs,
    updatedAtMs: nowMs,
    revision: room.revision,
  };
}
