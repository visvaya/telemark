import { describe, expect, it } from "vitest";
import { OWN_HILLS } from "../../game/hill-choice";
import {
  accessName,
  accessNote,
  hillLabelOf,
  isLeader,
  leaderToolsFor,
  leaveNeedsQuestion,
  ownHillChoices,
  ownPlayerOf,
  playerShownName,
  playerStateText,
  readyCount,
  refusalOnScreen,
  roomShareUrl,
  settleAccessChoice,
} from "./room-model";
import { playerOf, viewOf } from "./test-support/views";

/** The text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

describe("the room as its screen shows it", () => {
  it("says what a player is doing, and that a player without a connection is offline", () => {
    expect(plain(playerStateText(playerOf({ connected: false, ready: true }), "lobby"))).toBe("Brak połączenia");
    expect(plain(playerStateText(playerOf({ ready: true }), "lobby"))).toBe("W gotowości");
    expect(playerStateText(playerOf({ ready: false }), "lobby")).toBe("Czeka");
    expect(playerStateText(playerOf({ phase: "flying" }), "round")).toBe("Skacze");
    expect(playerStateText(playerOf({ phase: "gate" }), "round")).toBe("Na belce");
    expect(playerStateText(playerOf({ phase: null }), "round")).toBe("Czeka");
  });

  it("hands over a player's name whole, with its number, for the screen to divide", () => {
    const long = "Konstantynopolit";
    expect(playerShownName(playerOf({ name: long, number: 1 }))).toBe(long);
    expect(playerShownName(playerOf({ name: long, number: 2 }))).toBe(`${long} #2`);
    expect(playerShownName(playerOf({ name: long, number: 2 }))).not.toContain("\u00ad");
  });

  it("tells the leader from the others and marks the own row", () => {
    const view = viewOf();
    expect(ownPlayerOf(view)?.id).toBe("me");
    expect(isLeader(view)).toBe(true);
    const other = viewOf({
      hostId: "one",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one", host: true })],
    });
    expect(isLeader(other)).toBe(false);
  });

  it("counts the ready players out of all players, and the leader while connected", () => {
    const view = viewOf({
      players: [
        playerOf({ id: "me", own: true, ready: true }),
        playerOf({ id: "one", ready: true }),
        playerOf({ id: "two", ready: false }),
      ],
    });
    expect(readyCount(view)).toEqual({ ready: 2, total: 3 });
    const leader = viewOf({
      hostId: "lead",
      players: [playerOf({ id: "lead", host: true, ready: false }), playerOf({ id: "one", ready: false })],
    });
    expect(readyCount(leader)).toEqual({ ready: 1, total: 2 });
    expect(plain(playerStateText(playerOf({ id: "lead", host: true, connected: true, ready: false }), "lobby"))).toBe(
      "W gotowości",
    );
    const lost = viewOf({
      hostId: "lead",
      players: [playerOf({ id: "lead", host: true, connected: false }), playerOf({ id: "one", ready: false })],
    });
    expect(readyCount(lost)).toEqual({ ready: 0, total: 2 });
  });

  it("gives the leader silence, hand over, remove and ban for another connected player only", () => {
    const view = viewOf({
      hostId: "me",
      players: [playerOf({ id: "me", own: true, host: true }), playerOf({ id: "one" })],
    });
    const target = playerOf({ id: "one" });
    expect(leaderToolsFor(view, target)).toEqual(["silence", "handOver", "remove", "ban"]);
    expect(leaderToolsFor(view, playerOf({ id: "one", silenced: true }))).toEqual([
      "unsilence",
      "handOver",
      "remove",
      "ban",
    ]);
    expect(leaderToolsFor(view, playerOf({ id: "one", connected: false }))).toEqual(["silence", "remove", "ban"]);
    expect(leaderToolsFor(view, playerOf({ id: "me", own: true }))).toEqual([]);
    const ordinary = viewOf({
      hostId: "one",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one", host: true })],
    });
    expect(leaderToolsFor(ordinary, playerOf({ id: "one" }))).toEqual([]);
  });

  it("asks before leaving when the leader has others there, or a contest is running", () => {
    const alone = viewOf({ players: [playerOf({ id: "me", own: true, host: true })] });
    expect(leaveNeedsQuestion(alone)).toBe(false);
    expect(
      leaveNeedsQuestion(viewOf({ players: [playerOf({ id: "me", own: true, host: true }), playerOf({ id: "one" })] })),
    ).toBe(true);
    const ordinary = viewOf({
      hostId: "one",
      phase: "round",
      players: [playerOf({ id: "me", own: true }), playerOf({ id: "one", host: true })],
    });
    expect(leaveNeedsQuestion(ordinary)).toBe(true);
    expect(leaveNeedsQuestion({ ...ordinary, phase: "between" })).toBe(true);
    expect(leaveNeedsQuestion({ ...ordinary, phase: "finished" })).toBe(false);
    expect(leaveNeedsQuestion({ ...ordinary, phase: "lobby" })).toBe(false);
  });

  it("names the three kinds of room and what each means", () => {
    expect([accessName("hidden"), accessName("closed"), accessName("open")].map(plain)).toEqual([
      "Ukryty",
      "Zamknięty",
      "Otwarty",
    ]);
    expect([accessNote("hidden"), accessNote("closed"), accessNote("open")].map(plain)).toEqual([
      "Wejście tylko z linkiem albo kodem.",
      "Widać go na liście. Wejście z kodem.",
      "Każdy może wejść z listy.",
    ]);
  });

  it("offers only the game's own hills and labels them as the hill list does", () => {
    expect(ownHillChoices().map((hill) => hill.id)).toEqual(OWN_HILLS.map((hill) => hill.id));
    expect(hillLabelOf("own-3")).toBe("Ćwiczebna K90");
    expect(ownHillChoices()[0]?.label).toBe("Ćwiczebna K90");
    expect(hillLabelOf("some-other")).toBe("some-other");
  });

  it("makes the share link from the address of the game and the room's current code", () => {
    expect(roomShareUrl("https://example.test/", "ACDEFG")).toBe("https://example.test/#room=ACDEFG");
    expect(roomShareUrl("https://example.test/game", "JHKLMN")).toBe("https://example.test/game/#room=JHKLMN");
    expect(roomShareUrl("https://example.test/", "NEW234")).toBe("https://example.test/#room=NEW234");
  });

  it("shows only a refusal that came after the screen opened, never removed or banned", () => {
    const earlier = { reason: "tooOften" } as const;
    const later = { reason: "failed" } as const;
    expect(refusalOnScreen(null, earlier)).toBeNull();
    expect(refusalOnScreen(earlier, earlier)).toBeNull();
    expect(refusalOnScreen(later, null)).toBe(later);
    expect(refusalOnScreen(later, earlier)).toBe(later);
    expect(refusalOnScreen({ reason: "removed" }, earlier)).toBeNull();
    expect(refusalOnScreen({ reason: "banned" }, earlier)).toBeNull();
  });

  it("keeps a refusal quiet on a screen whose jump or question already says it", () => {
    const quiet = { reason: "tooFast" } as const;
    const earlier = { reason: "failed" } as const;
    expect(refusalOnScreen(quiet, earlier, true)).toBeNull();
    expect(refusalOnScreen(quiet, earlier, false)).toBe(quiet);
    expect(refusalOnScreen(quiet, null)).toBe(quiet);
  });

  it("keeps a newer access choice when the answer to an older one changes the room", () => {
    const same = { room: "hidden" as const, chosen: "hidden" as const };
    expect(settleAccessChoice(same, "hidden")).toBe(same);
    // "open" was applied, then "hidden" chosen again before the reply arrived.
    expect(settleAccessChoice({ room: "hidden", chosen: "hidden" }, "open")).toEqual({
      room: "open",
      chosen: "hidden",
    });
    // Nothing chosen, or the room shows what was chosen: the screen follows the room.
    expect(settleAccessChoice({ room: "hidden", chosen: null }, "open")).toEqual({ room: "open", chosen: null });
    expect(settleAccessChoice({ room: "hidden", chosen: "open" }, "open")).toEqual({ room: "open", chosen: null });
    expect(settleAccessChoice({ room: "hidden", chosen: "closed" }, "open")).toEqual({
      room: "open",
      chosen: "closed",
    });
  });
});
