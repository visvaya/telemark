import { describe, expect, it } from "vitest";
import {
  LIST_SCHEMA_VERSION,
  planSettle,
  visibleRooms,
  type CodeClaim,
  type ListData,
  type ListedRoom,
} from "./room-list";
import { ROOM } from "./room-rules";

const NOW_MS = 1_000_000;

const row = (id: string, change: Partial<ListedRoom> = {}): ListedRoom => ({
  id,
  access: "open",
  name: id,
  hostName: "Ala",
  hillId: "own-15",
  hillCount: 1,
  players: 2,
  connected: 2,
  places: 8,
  state: "waiting",
  createdAtMs: NOW_MS,
  updatedAtMs: NOW_MS,
  revision: 1,
  ...change,
});

const order = (rows: readonly ListedRoom[]): string[] => visibleRooms(rows, NOW_MS).map((one) => one.id);

describe("the order of the list", () => {
  it("shows waiting rooms first, then the fullest, then the newest", () => {
    const rows = [
      row("playing", { state: "playing", players: 7 }),
      row("older", { createdAtMs: NOW_MS - 1_000 }),
      row("newer"),
      row("fuller", { players: 5, createdAtMs: NOW_MS - 2_000 }),
    ];
    expect(order(rows)).toEqual(["fuller", "newer", "older", "playing"]);
    expect(order(rows.toReversed())).toEqual(["fuller", "newer", "older", "playing"]);
  });

  it("leaves out rooms that are full or that nobody is connected to", () => {
    expect(order([row("full", { players: 8 }), row("empty", { connected: 0 }), row("shown")])).toEqual(["shown"]);
  });
});

const claim = (
  code: string,
  roomId: string,
  owner: string | null,
  retiredUntilMs: number | null = null,
): CodeClaim => ({
  code,
  roomId,
  owner,
  retiredUntilMs,
});

const list = (codes: readonly CodeClaim[]): ListData => ({
  schemaVersion: LIST_SCHEMA_VERSION,
  codes,
  listed: [],
});

const retiredOwners = (data: ListData | undefined): (string | null)[] =>
  (data?.codes ?? []).filter((one) => one.retiredUntilMs !== null).map((one) => one.owner);

function settleRetired(data: ListData, want: Parameters<typeof planSettle>[1]): ListData | undefined {
  return planSettle(data, want, NOW_MS).next;
}

describe("a retired code", () => {
  it("has no owner when the room takes another code", () => {
    const roomId = "1".repeat(32);
    const next = settleRetired(list([claim("ACDEFG", roomId, "owner")]), {
      kind: "live",
      roomId,
      codes: ["GHJKMN"],
      owner: "owner",
      listed: null,
    });
    expect(next?.codes).toEqual([
      claim("ACDEFG", roomId, null, NOW_MS + ROOM.CODE_RETIRE_MS),
      claim("GHJKMN", roomId, "owner"),
    ]);
    expect(retiredOwners(next)).toEqual([null]);
  });

  it("has no owner when the room takes back its retired code", () => {
    const roomId = "1".repeat(32);
    const next = settleRetired(
      list([claim("ACDEFG", roomId, "owner"), claim("GHJKMN", roomId, null, NOW_MS + 5_000)]),
      { kind: "live", roomId, codes: ["GHJKMN"], owner: "owner", listed: null },
    );
    expect(next?.codes).toEqual([
      claim("ACDEFG", roomId, null, NOW_MS + ROOM.CODE_RETIRE_MS),
      claim("GHJKMN", roomId, "owner"),
    ]);
    expect(retiredOwners(next)).toEqual([null]);
  });

  it("has no owner when the room ends by the idle limit", () => {
    const roomId = "1".repeat(32);
    const next = settleRetired(list([claim("ACDEFG", roomId, "owner")]), { kind: "gone", roomId });
    expect(next?.codes).toEqual([claim("ACDEFG", roomId, null, NOW_MS + ROOM.CODE_RETIRE_MS)]);
    expect(retiredOwners(next)).toEqual([null]);
  });
});
