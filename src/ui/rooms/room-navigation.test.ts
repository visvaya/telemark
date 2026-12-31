import { describe, expect, it } from "vitest";
import type { ConnectionPhase } from "../../multiplayer/room-connection";
import { roomLinkAction, settleSubview, type RoomLinkAction } from "./room-navigation";
import { playerOf, viewOf } from "./test-support/views";

const two = viewOf({
  hostId: "me",
  players: [playerOf({ id: "me", own: true, host: true }), playerOf({ id: "one", name: "Ola" })],
});

describe("which screen stands after a room view changes", () => {
  it("closes the settings screen when the lead passes to another player", () => {
    const next = viewOf({
      hostId: "one",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one", host: true })],
    });
    expect(settleSubview(two, next, { kind: "settings" })).toEqual({ kind: "room" });
    expect(settleSubview(two, two, { kind: "settings" })).toEqual({ kind: "settings" });
  });

  it("closes a leader's player screen and question when the lead passes, but keeps a player's own screen", () => {
    const next = viewOf({
      hostId: "one",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one", host: true })],
    });
    expect(settleSubview(two, next, { kind: "player", id: "one" })).toEqual({ kind: "room" });
    expect(settleSubview(two, next, { kind: "question", tool: "remove", id: "one" })).toEqual({ kind: "room" });
    const ordinary = viewOf({
      hostId: "one",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one", host: true })],
    });
    const passed = viewOf({
      hostId: "two",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one" }), playerOf({ id: "two", host: true })],
    });
    expect(settleSubview(ordinary, passed, { kind: "player", id: "one" })).toEqual({ kind: "player", id: "one" });
  });

  it("goes back to the room when the player whose screen is open leaves", () => {
    const without = viewOf({ hostId: "me", players: [playerOf({ id: "me", own: true, host: true })] });
    for (const subview of [
      { kind: "player", id: "one" },
      { kind: "report", id: "one" },
      { kind: "question", tool: "ban", id: "one" },
    ] as const) {
      expect(settleSubview(two, without, subview)).toEqual({ kind: "room" });
    }
  });

  it("keeps a player's screen and a report while the player stays", () => {
    expect(settleSubview(two, two, { kind: "player", id: "one" })).toEqual({ kind: "player", id: "one" });
    expect(settleSubview(two, two, { kind: "report", id: "one" })).toEqual({ kind: "report", id: "one" });
    expect(settleSubview(two, two, { kind: "question", tool: "remove", id: "one" })).toEqual({
      kind: "question",
      tool: "remove",
      id: "one",
    });
  });
});

describe("what a link to a room does in every connection phase", () => {
  const rows: readonly (readonly [ConnectionPhase, string, string, boolean, RoomLinkAction])[] = [
    ["connecting", "ACDEFG", "same room", true, "stay"],
    ["connecting", "ACDEFG", "same room", false, "stay"],
    ["connecting", "JHKLMN", "another room", true, "ask"],
    ["connecting", "JHKLMN", "another room", false, "leave"],
    ["inRoom", "ACDEFG", "same room", true, "stay"],
    ["inRoom", "ACDEFG", "same room", false, "stay"],
    ["inRoom", "JHKLMN", "another room", true, "ask"],
    ["inRoom", "JHKLMN", "another room", false, "leave"],
    ["reconnecting", "ACDEFG", "same room", true, "stay"],
    ["reconnecting", "ACDEFG", "same room", false, "stay"],
    ["reconnecting", "JHKLMN", "another room", true, "ask"],
    ["reconnecting", "JHKLMN", "another room", false, "leave"],
    ["ended", "ACDEFG", "same room", true, "leave"],
    ["ended", "ACDEFG", "same room", false, "leave"],
    ["ended", "JHKLMN", "another room", true, "leave"],
    ["ended", "JHKLMN", "another room", false, "leave"],
  ];
  it.each(rows)("phase %s, link %s (%s), question %s -> %s", (phase, code, _where, question, expected) => {
    expect(roomLinkAction(phase, "ACDEFG", code, question)).toBe(expected);
  });
});
