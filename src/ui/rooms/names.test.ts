import { describe, expect, it } from "vitest";
import { cleanTeamName } from "../../game/team-competition";
import { clampChatDraft, numberedName, playerNameOf, playerNameProblem, readRoomName } from "./names";
import { playerOf } from "./test-support/views";

describe("room names and codes", () => {
  it("tells players of one name apart by their number", () => {
    expect(numberedName("Ala", 1)).toBe("Ala");
    expect(numberedName("Ala", 2)).toBe("Ala #2");
    const players = [playerOf({ id: "a", name: "Ala", number: 1 }), playerOf({ id: "b", name: "Ala", number: 2 })];
    expect(playerNameOf(players, "b", "?")).toBe("Ala #2");
    expect(playerNameOf(players, "gone", "Ola")).toBe("Ola");
  });

  it("never gives a player the name another one can type", () => {
    const typed = "Ala 2";
    const shown = [numberedName("Ala", 1), numberedName("Ala", 2), numberedName(typed, 1)];
    expect(new Set(shown).size).toBe(shown.length);
    // No name that the room takes can hold the mark before the number.
    expect(cleanTeamName("Ala #2")).toBe(typed);
  });

  it("checks a player's name and an optional room name as the room does", () => {
    expect(playerNameProblem("")).toBe("missing");
    expect(playerNameProblem("   ")).toBe("missing");
    expect(playerNameProblem("Ala")).toBeNull();
    expect(playerNameProblem("Ala 1")).toBeNull();
    expect(readRoomName("")).toEqual({ ok: true, name: null });
    expect(readRoomName("Piątkowe skoki")).toEqual({ ok: true, name: "Piątkowe skoki" });
  });

  it("keeps the chat line within 120 letters", () => {
    expect(Array.from(clampChatDraft("\u{1d11e}".repeat(130)))).toHaveLength(120);
    expect(clampChatDraft("short")).toBe("short");
  });
});
