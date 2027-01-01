import { describe, expect, it } from "vitest";
import type { ListedRoomView } from "../../multiplayer/room-list";
import { roomListRow, roomListRows } from "./list-model";

/** The text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

const base: ListedRoomView = {
  id: "a".repeat(32),
  access: "open",
  name: "Piątkowe skoki",
  hostName: "Ola",
  hillId: "own-3",
  hillCount: 1,
  players: 3,
  places: 8,
  state: "waiting",
};

describe("the rows of the list of rooms", () => {
  it("names a room after its own name, else its leader, else a neutral word, and shows all fields", () => {
    expect(roomListRow(base)).toMatchObject({
      id: base.id,
      name: "Piątkowe skoki",
      leader: "Ola",
      hill: "Ćwiczebna K90",
      players: "3 z 8",
      state: "Czeka",
      action: "join",
      full: false,
    });
    expect(roomListRow({ ...base, name: null }).name).toBe("Ola");
    const none = roomListRow({ ...base, name: null, hostName: "Marek" });
    expect(none.name).toBe("Marek");
  });

  it("uses a neutral word when the room and its leader are unnamed", () => {
    const row = roomListRow({ ...base, name: null, hostName: null });
    expect(row.name).toBe("Pokój");
    expect(plain(row.leader)).toBe("Brak prowadzącego");
  });

  it("sends a closed room to the code screen and shows that it is jumping or closed", () => {
    expect(roomListRow({ ...base, access: "closed" }).action).toBe("code");
    expect(roomListRow({ ...base, access: "closed" }).state).toBe("Z kodem");
    expect(roomListRow({ ...base, state: "playing" }).state).toBe("Skaczą");
  });

  it("says a full room is full and cannot be entered, whichever kind it is", () => {
    for (const room of [base, { ...base, access: "closed" as const }]) {
      const row = roomListRow({ ...room, players: 8 });
      expect(row.full).toBe(true);
      expect(row.action).toBe("full");
      expect(row.state).toBe("Brak miejsc");
    }
  });

  it("says how many competitions a room of several hills holds", () => {
    expect(roomListRow({ ...base, hillCount: 5 }).hill).toBe("Ćwiczebna K90, 5 konkursów");
  });

  it("keeps the order the list gave", () => {
    const rows = roomListRows([base, { ...base, id: "b".repeat(32), hostName: "Marek" }]);
    expect(rows.map((row) => row.leader)).toEqual(["Ola", "Marek"]);
  });
});
