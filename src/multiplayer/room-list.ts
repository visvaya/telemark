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
  /** How many competitions the room jumps: its hills, twice over in a double cup. */
  hillCount: number;
  /** How many players are in the room. */
  players: number;
  /** How many of them are connected now; nobody connected leaves the room out of the list. */
  connected: number;
  places: number;
  state: "waiting" | "playing";
  createdAtMs: number;
  updatedAtMs: number;
  /** Changes whenever something of the row changes; an older revision never replaces a newer row. */
  revision: number;
}

/** What the list tells everybody. */
export interface ListedRoomView {
  id: string;
  access: Exclude<RoomAccess, "hidden">;
  name: string | null;
  hostName: string | null;
  hillId: string;
  hillCount: number;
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

/** Everything the list object keeps, ready in one row. */
export interface ListData {
  schemaVersion: typeof LIST_SCHEMA_VERSION;
  codes: readonly CodeClaim[];
  listed: readonly ListedRoom[];
}

/** What one room asks the list to say of it: itself and its row, or that it is gone. */
export type SettleWant =
  | {
      readonly kind: "live";
      readonly roomId: string;
      /** Codes the room may take, in order of preference. */
      readonly codes: readonly string[];
      readonly owner: string | null;
      readonly listed: ListedRoom | null;
    }
  | { readonly kind: "gone"; readonly roomId: string };

type SettleReason = "taken" | "listFull" | "ownerBusy";

/** The code in force after a settlement, or why the list refused to change. */
export type SettleAnswer =
  | { readonly ok: true; readonly code: string | null }
  | { readonly ok: false; readonly reason: SettleReason };

const emptyList = (): ListData => ({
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
      hillCount: row.hillCount,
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
function pruneClaims(codes: readonly CodeClaim[], nowMs: number): CodeClaim[] {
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

/**
 * The room a code names. An active code names its room; a retired code names it too, for a player of the room who
 * comes back that way, while the room still has an active claim of its own.
 */
export const roomOfCode = (codes: readonly CodeClaim[], code: string): string | null => {
  const claim = codes.find((one) => one.code === code && claimIsActive(one)) ?? codes.find((one) => one.code === code);
  if (claim === undefined) return null;
  if (claimIsActive(claim)) return claim.roomId;
  const live = codes.some((one) => one.roomId === claim.roomId && claimIsActive(one));
  return live ? claim.roomId : null;
};

const sameListed = (a: ListedRoom, b: ListedRoom): boolean =>
  a.id === b.id &&
  a.access === b.access &&
  a.name === b.name &&
  a.hostName === b.hostName &&
  a.hillId === b.hillId &&
  a.hillCount === b.hillCount &&
  a.players === b.players &&
  a.connected === b.connected &&
  a.places === b.places &&
  a.state === b.state &&
  a.createdAtMs === b.createdAtMs &&
  a.updatedAtMs === b.updatedAtMs &&
  a.revision === b.revision;

const sameData = (a: ListData, b: ListData): boolean =>
  JSON.stringify(a.codes) === JSON.stringify(b.codes) && JSON.stringify(a.listed) === JSON.stringify(b.listed);

/** Whether this room may take the code now: free, already its own, or its own retired claim. */
function codeForRoom(codes: readonly CodeClaim[], code: string, roomId: string, nowMs: number): boolean {
  for (const claim of codes) {
    if (claim.code !== code) continue;
    if (claim.roomId === roomId) continue;
    if (claimBlocks(claim, nowMs)) return false;
  }
  return true;
}

function claimsWithoutRoom(
  codes: readonly CodeClaim[],
  roomId: string,
  code: string,
  owner: string | null,
  nowMs: number,
): CodeClaim[] {
  const activeIndex = codes.findIndex(
    (claim) => claim.roomId === roomId && claim.code === code && claim.retiredUntilMs === null,
  );
  const selectedIndex =
    activeIndex >= 0 ? activeIndex : codes.findIndex((claim) => claim.roomId === roomId && claim.code === code);
  if (selectedIndex < 0) {
    const retired = codes.map((claim) =>
      claim.roomId === roomId && claim.retiredUntilMs === null
        ? { ...claim, owner: null, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS }
        : claim,
    );
    return pruneClaims([...retired, { code, roomId, owner, retiredUntilMs: null }], nowMs);
  }
  const next = codes.map((claim, index) => {
    if (index === selectedIndex) return { ...claim, owner, retiredUntilMs: null };
    if (claim.roomId === roomId && claim.retiredUntilMs === null) {
      return { ...claim, owner: null, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS };
    }
    return claim;
  });
  return pruneClaims(next, nowMs);
}

/** Plans one settlement of the list: the next data when it changes, and the answer. */
export function planSettle(
  data: ListData | null,
  want: SettleWant,
  nowMs: number,
): { next?: ListData; answer: SettleAnswer } {
  const base = data ?? emptyList();
  const codes = pruneClaims(base.codes, nowMs);
  const listed = base.listed.filter((row) => !isRowStale(row, nowMs));
  if (want.kind === "gone") {
    const active = codes.some((claim) => claim.roomId === want.roomId && claim.retiredUntilMs === null);
    const hadRow = base.listed.some((row) => row.id === want.roomId);
    if (!active && !hadRow) return { answer: { ok: true, code: null } };
    const nextCodes = active
      ? pruneClaims(
          codes.map((claim) =>
            claim.roomId === want.roomId && claim.retiredUntilMs === null
              ? { ...claim, owner: null, retiredUntilMs: nowMs + ROOM.CODE_RETIRE_MS }
              : claim,
          ),
          nowMs,
        )
      : codes;
    const nextListed = listed.filter((row) => row.id !== want.roomId);
    const next: ListData = { ...base, codes: nextCodes, listed: nextListed };
    return sameData(next, base) ? { answer: { ok: true, code: null } } : { next, answer: { ok: true, code: null } };
  }
  const known = codes.some((claim) => claim.roomId === want.roomId) || listed.some((row) => row.id === want.roomId);
  if (want.owner !== null && !known && claimsOwnedBy(codes, want.owner).length > 0) {
    return { answer: { ok: false, reason: "ownerBusy" } };
  }
  const code = want.codes.find((candidate) => codeForRoom(codes, candidate, want.roomId, nowMs));
  if (code === undefined) return { answer: { ok: false, reason: "taken" } };
  const existing = listed.find((row) => row.id === want.roomId);
  // A row that would be dropped as stale is not written, or every wake of its room would write it again.
  const wantedRow = want.listed !== null && !isRowStale(want.listed, nowMs) ? want.listed : null;
  if (wantedRow !== null && existing === undefined && listed.length >= ROOM.LIST_MAX_ROOMS) {
    return { answer: { ok: false, reason: "listFull" } };
  }
  const nextCodes = claimsWithoutRoom(codes, want.roomId, code, want.owner, nowMs);
  let nextListed = listed;
  if (wantedRow === null) {
    if (existing !== undefined) nextListed = listed.filter((row) => row.id !== want.roomId);
  } else if (existing === undefined) {
    nextListed = [...listed, wantedRow];
  } else if (!sameListed(existing, wantedRow)) {
    nextListed = listed.map((row) => (row.id === want.roomId ? wantedRow : row));
  }
  const next: ListData = { ...base, codes: nextCodes, listed: nextListed };
  const answer: SettleAnswer = { ok: true, code };
  // Outdated rows and claims alone are not worth a write, which this room has not paid for: a later change drops them.
  return sameData(next, { ...base, codes, listed }) ? { answer } : { next, answer };
}

/** The listed row a room reports, or null when that room is not listed. */
export function listedRowOf(
  room: {
    id: string;
    access: RoomAccess;
    name: string | null;
    hostName: string | null;
    hillId: string;
    hillCount: number;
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
    hillCount: room.hillCount,
    players: room.players,
    connected: room.connected,
    places: room.places,
    state: room.state,
    createdAtMs: room.createdAtMs,
    updatedAtMs: nowMs,
    revision: room.revision,
  };
}
