import { describe, expect, it } from "vitest";

import type { RoomState } from "./room";
import { isRoomStateShape } from "./room-shape";
import { T0, jsonState, newRoom } from "./test-support/room-fixtures";

describe("the shape of a stored room", () => {
  it("accepts a room of this schema version", () => {
    expect(isRoomStateShape(jsonState(newRoom(T0)))).toBe(true);
  });

  it.each([
    ["chatOn is not a flag", (room: RoomState) => ({ ...room, chatOn: "yes" })],
    ["chatOn is missing", (room: RoomState) => ({ ...room, chatOn: undefined })],
    ["silenced is not a list", (room: RoomState) => ({ ...room, silenced: "p1" })],
    ["silenced holds a number", (room: RoomState) => ({ ...room, silenced: [1] })],
    ["places is below two", (room: RoomState) => ({ ...room, places: 1 })],
    ["places is above sixteen", (room: RoomState) => ({ ...room, places: 17 })],
  ])("refuses a room where %s", (_what, change) => {
    expect(isRoomStateShape(change(newRoom(T0)))).toBe(false);
  });
});
