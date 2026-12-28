import { ROOM, type RoomAccess } from "./room-rules";

/** A room as it appears in the list; internal fields never leave the list object. */
export interface ListedRoom {
  /** The random list id of the room, which also names its object. */
  id: string;
  access: Exclude<RoomAccess, "hidden">;
  /** The room's own name, or null when it has none. */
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
  /** The hash of the key that made the room while it is still a player there; null once they left. */
  owner: string | null;
  /** When a retired code may be given out again; null while the code names its room. */
  retiredUntilMs: number | null;
}

export const LIST_SCHEMA_VERSION = ROOM.LIST_SCHEMA_VERSION;

/** Everything the list object keeps, ready in one row; the listed rows are also kept one by one. */
export interface ListData {
  schemaVersion: typeof LIST_SCHEMA_VERSION;
  codes: readonly CodeClaim[];
  listed: readonly ListedRoom[];
}

export type ClaimOutcome = "ok" | "taken" | "listFull" | "ownerBusy" | "failed";

export const emptyList = (): ListData => ({
  schemaVersion: LIST_SCHEMA_VERSION,
  codes: [],
  listed: [],
});

/** Whether a listed row has missed its renewal time, or has waited too long without anybody joining. */
export const isRowStale = (row: ListedRoom, nowMs: number): boolean =>
  nowMs - row.updatedAtMs > ROOM.LIST_EXPIRE_MS ||
  (row.players === 0 && nowMs - row.createdAtMs > ROOM.LIST_EMPTY_ROOM_MS);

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
const dropExpiredClaims = (codes: readonly CodeClaim[], nowMs: number): CodeClaim[] =>
  codes.filter((claim) => claim.retiredUntilMs === null || claim.retiredUntilMs > nowMs);

/**
 * Drops expired claims and bounds the retired ones: the oldest retired claims of one room go past ten, and the
 * oldest retired claims of the whole list go past five thousand.
 */
export function pruneClaims(codes: readonly CodeClaim[], nowMs: number): CodeClaim[] {
  const live = dropExpiredClaims(codes, nowMs);
  const retiredByRoom = new Map<string, CodeClaim[]>();
  for (const claim of live) {
    if (claim.retiredUntilMs === null) continue;
    const group = retiredByRoom.get(claim.roomId);
    if (group === undefined) retiredByRoom.set(claim.roomId, [claim]);
    else group.push(claim);
  }
  const dropped = new Set<CodeClaim>();
  for (const group of retiredByRoom.values()) {
    const oldestFirst = group.toSorted((a, b) => (a.retiredUntilMs ?? 0) - (b.retiredUntilMs ?? 0));
    const extra = oldestFirst.length - ROOM.MAX_RETIRED_CODES_PER_ROOM;
    for (let i = 0; i < extra; i++) {
      const claim = oldestFirst[i];
      if (claim !== undefined) dropped.add(claim);
    }
  }
  const retired = live.filter((claim) => claim.retiredUntilMs !== null && !dropped.has(claim));
  const extraAll = retired.length - ROOM.MAX_RETIRED_CODES;
  if (extraAll > 0) {
    const oldestFirst = retired.toSorted((a, b) => (a.retiredUntilMs ?? 0) - (b.retiredUntilMs ?? 0));
    for (let i = 0; i < extraAll; i++) {
      const claim = oldestFirst[i];
      if (claim !== undefined) dropped.add(claim);
    }
  }
  return dropped.size === 0 ? live : live.filter((claim) => !dropped.has(claim));
}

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
