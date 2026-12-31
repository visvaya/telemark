import { describe, expect, it } from "vitest";
import { BASE_ENTRY, backMove, hillsDepthBelow, historyState, readHistoryState, showMove } from "./back-history";

describe("history entries of the screens", () => {
  it("name the screen and how deep from the main menu they are", () => {
    expect(historyState("hills", 1)).toEqual({ screen: "hills", depth: 1 });
    expect(historyState("menu", 0)).toEqual({ screen: "menu", depth: 0 });
    expect(BASE_ENTRY).toEqual({ screen: "menu", depth: -1 });
  });

  it("are read only when they name a screen at a whole depth, the one under the menu included", () => {
    expect(readHistoryState({ screen: "menu", depth: 0 })).toEqual({ screen: "menu", depth: 0 });
    expect(readHistoryState({ screen: "rooms", depth: 1 })).toEqual({ screen: "rooms", depth: 1 });
    expect(readHistoryState({ screen: "contest-jump", depth: 3 })).toEqual({ screen: "contest-jump", depth: 3 });
    expect(readHistoryState({ screen: "more", depth: 1 })).toEqual({ screen: "more", depth: 1 });
    expect(readHistoryState({ screen: "privacy", depth: 2 })).toEqual({ screen: "privacy", depth: 2 });
    for (const screen of [
      "rival-edit",
      "rival-outfit",
      "team-edit",
      "contest-resume",
      "contest-replace",
      "contest-leave",
    ] as const) {
      expect(readHistoryState({ screen, depth: 2 })).toEqual({ screen, depth: 2 });
    }
    expect(readHistoryState(BASE_ENTRY)).toEqual(BASE_ENTRY);
    expect(readHistoryState(null)).toBeNull();
    expect(readHistoryState("menu")).toBeNull();
    expect(readHistoryState({ screen: "nowhere", depth: 0 })).toBeNull();
    expect(readHistoryState({ screen: "menu", depth: -2 })).toBeNull();
    expect(readHistoryState({ screen: "menu", depth: 1.5 })).toBeNull();
  });
});

describe("what the back gesture does", () => {
  it("works the menu of the jump screen instead of leaving the jump, whose entry goes above the one landed on", () => {
    expect(backMove({ screen: "jump", depth: 2 }, historyState("hills", 1))).toEqual({ kind: "escape", depth: 2 });
    expect(backMove({ screen: "contest-jump", depth: 3 }, historyState("contest", 2))).toEqual({
      kind: "escape",
      depth: 3,
    });
    expect(backMove({ screen: "challenge-jump", depth: 2 }, historyState("challenge", 1))).toEqual({
      kind: "escape",
      depth: 2,
    });
    // The room screens take the back gesture themselves, as leaving the room does.
    expect(backMove({ screen: "rooms", depth: 1 }, historyState("menu", 0))).toEqual({
      kind: "escape",
      depth: 1,
    });
    // A step over several entries at once.
    expect(backMove({ screen: "jump", depth: 2 }, historyState("menu", 0))).toEqual({ kind: "escape", depth: 1 });
  });

  it("goes to the screen of the entry behind, at its depth", () => {
    expect(backMove({ screen: "hills", depth: 1 }, historyState("menu", 0))).toEqual({
      kind: "go",
      screen: "menu",
      depth: 0,
    });
    expect(backMove({ screen: "contest", depth: 2 }, historyState("contest-setup", 1))).toEqual({
      kind: "go",
      screen: "contest-setup",
      depth: 1,
    });
  });

  it("stays in the game on the menu when a back lands under it", () => {
    expect(backMove({ screen: "menu", depth: 0 }, BASE_ENTRY)).toEqual({ kind: "stay" });
    expect(backMove({ screen: "hills", depth: 1 }, BASE_ENTRY)).toEqual({ kind: "stay" });
  });

  it("corrects a step to an entry ahead, as forward after the screen's own back", () => {
    expect(backMove({ screen: "menu", depth: 0 }, historyState("hills", 1))).toEqual({ kind: "stale", ahead: 1 });
    expect(backMove({ screen: "contest-setup", depth: 1 }, historyState("jump", 3))).toEqual({
      kind: "stale",
      ahead: 2,
    });
    expect(backMove({ screen: "jump", depth: 1 }, historyState("hills", 1))).toEqual({ kind: "stale", ahead: 0 });
  });

  it("does nothing on the entry of the screen already shown, or on one that is not the game's", () => {
    expect(backMove({ screen: "hills", depth: 1 }, historyState("hills", 1))).toEqual({ kind: "ignore" });
    expect(backMove({ screen: "jump", depth: 2 }, historyState("jump", 2))).toEqual({ kind: "ignore" });
    expect(backMove({ screen: "hills", depth: 1 }, null)).toEqual({ kind: "ignore" });
  });
});

describe("how another screen changes the history", () => {
  it("adds an entry for a screen opened from another", () => {
    expect(showMove("menu", "hills", 0, undefined)).toEqual({ kind: "push", depth: 1 });
    expect(showMove("menu", "more", 0, undefined)).toEqual({ kind: "push", depth: 1 });
    expect(showMove("more", "install", 1, "menu")).toEqual({ kind: "push", depth: 2 });
    expect(showMove("more", "privacy", 1, "menu")).toEqual({ kind: "push", depth: 2 });
    expect(showMove("contest", "cup-standings", 2, undefined)).toEqual({ kind: "push", depth: 3 });
  });

  it("keeps the entry for another screen of the same kind", () => {
    expect(showMove("jump", "jump", 2, undefined)).toEqual({ kind: "replace", depth: 2 });
  });

  it("puts the full-shelf screen after a finished jump in the jump's place, so a back leaves it as its way out does", () => {
    expect(showMove("jump", "replay-full", 2, "hills")).toEqual({ kind: "replace", depth: 2 });
    expect(backMove({ screen: "replay-full", depth: 2 }, historyState("hills", 1))).toEqual({
      kind: "go",
      screen: "hills",
      depth: 1,
    });
  });

  it("goes back to the menu's own entry for the menu", () => {
    expect(showMove("jump", "menu", 2, undefined)).toEqual({ kind: "return", depth: 0 });
    expect(showMove("jump", "menu", 0, undefined)).toEqual({ kind: "replace", depth: 0 });
    expect(showMove("menu", "menu", 0, undefined)).toEqual({ kind: "replace", depth: 0 });
  });

  it.each(["contest-jump", "cup-standings", "cup-end"] as const)(
    "never adds an entry for the board shown after %s",
    (previous) => {
      expect(showMove(previous, "contest", 3, "contest")).toEqual({ kind: "return", depth: 2 });
      expect(showMove(previous, "contest", 1, "menu")).toEqual({ kind: "replace", depth: 1 });
    },
  );

  it("puts the game of turns back on its own entry after a jump, and replaces the jump when no entry is below", () => {
    expect(showMove("contest-jump", "turns", 3, "turns")).toEqual({ kind: "return", depth: 2 });
    expect(showMove("contest-jump", "turns", 1, "menu")).toEqual({ kind: "replace", depth: 1 });
  });

  it.each(["challenge-jump", "jump"] as const)("goes back to the challenge it came from after a %s", (previous) => {
    expect(showMove(previous, "challenge", 2, "challenge")).toEqual({ kind: "return", depth: 1 });
    expect(showMove(previous, "challenge", 1, "menu")).toEqual({ kind: "replace", depth: 1 });
  });

  it("keeps the setup under a board shown after standings read there from a file", () => {
    expect(showMove("cup-standings", "contest", 2, "contest-setup")).toEqual({ kind: "replace", depth: 2 });
  });

  it("shows the podium on the final standings' own entry", () => {
    expect(showMove("cup-standings", "cup-end", 3, "contest")).toEqual({ kind: "replace", depth: 3 });
  });

  it("puts whatever follows the replace question in its place, never the question again", () => {
    expect(showMove("contest-replace", "contest", 3, "contest-setup")).toEqual({ kind: "replace", depth: 3 });
    expect(showMove("contest-replace", "contest-resume", 3, "contest-setup")).toEqual({ kind: "replace", depth: 3 });
    expect(showMove("contest-replace", "contest-setup", 3, "contest-setup")).toEqual({ kind: "replace", depth: 3 });
  });

  it("puts a new setup opened from the resume screen in its place, so a back leaves for the menu", () => {
    expect(showMove("contest-resume", "contest-setup", 1, "menu")).toEqual({ kind: "replace", depth: 1 });
    expect(showMove("contest-resume", "turns-setup", 1, "menu")).toEqual({ kind: "replace", depth: 1 });
  });

  it.each(["contest-setup", "turns-setup"] as const)(
    "steps back to a %s under the resume screen, so it does not stand there twice",
    (setup) => {
      expect(showMove("contest-resume", setup, 2, setup)).toEqual({ kind: "return", depth: 1 });
    },
  );
});

describe("where the hills list is under a full shelf", () => {
  it("steps back over the finished jump to the list below it when there is one", () => {
    expect(hillsDepthBelow(["menu", "hills", "jump", "replay-full"], 3)).toBe(1);
    expect(hillsDepthBelow(["menu", "hills", "jump"], 2)).toBe(1);
  });

  it("steps back one screen when the jump was opened from elsewhere than the list", () => {
    expect(hillsDepthBelow(["menu", "howto", "jump", "replay-full"], 3)).toBe(2);
    expect(hillsDepthBelow(["menu", "howto", "jump"], 2)).toBe(1);
  });
});
