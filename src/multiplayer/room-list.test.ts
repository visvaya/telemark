import { describe, expect, it } from "vitest";
import { visibleRooms, type ListedRoom } from "./room-list";

const NOW_MS = 1_000_000;

const row = (id: string, change: Partial<ListedRoom> = {}): ListedRoom => ({
  id,
  access: "open",
  name: id,
  hostName: "Ala",
  hillId: "own-15",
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
