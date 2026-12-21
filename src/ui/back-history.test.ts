import { describe, expect, it } from "vitest";
import { backMove, historyState, readHistoryState } from "./back-history";

describe("history entries of the screens", () => {
  it("name the screen and how deep from the main menu they are", () => {
    expect(historyState("hills", 1)).toEqual({ screen: "hills", depth: 1 });
    expect(historyState("menu", 0)).toEqual({ screen: "menu", depth: 0 });
  });

  it("are read only when they name a screen at a whole depth", () => {
    expect(readHistoryState({ screen: "menu", depth: 0 })).toEqual({ screen: "menu", depth: 0 });
    expect(readHistoryState({ screen: "contest-jump", depth: 3 })).toEqual({ screen: "contest-jump", depth: 3 });
    expect(readHistoryState(null)).toBeNull();
    expect(readHistoryState("menu")).toBeNull();
    expect(readHistoryState({ screen: "nowhere", depth: 0 })).toBeNull();
    expect(readHistoryState({ screen: "menu", depth: -1 })).toBeNull();
    expect(readHistoryState({ screen: "menu", depth: 1.5 })).toBeNull();
  });
});

describe("what the back gesture does", () => {
  it("opens and closes the menu of the jump screen instead of leaving the jump", () => {
    expect(backMove({ screen: "jump", depth: 2 }, historyState("hills", 1))).toEqual({ kind: "escape" });
    expect(backMove({ screen: "contest-jump", depth: 3 }, historyState("contest", 2))).toEqual({ kind: "escape" });
  });

  it("goes to the screen of the entry behind, one level at a time", () => {
    expect(backMove({ screen: "hills", depth: 1 }, historyState("menu", 0))).toEqual({ kind: "go", screen: "menu" });
    expect(backMove({ screen: "contest", depth: 2 }, historyState("contest-setup", 1))).toEqual({
      kind: "go",
      screen: "contest-setup",
    });
  });

  it("stays on the menu when its own entry is behind it, so the game keeps an entry under the menu", () => {
    expect(backMove({ screen: "menu", depth: 0 }, historyState("menu", 0))).toEqual({ kind: "stay" });
  });

  it("steps back from an entry ahead, as forward after the screen's own back", () => {
    expect(backMove({ screen: "menu", depth: 0 }, historyState("hills", 1))).toEqual({ kind: "stale" });
    expect(backMove({ screen: "contest-setup", depth: 1 }, historyState("contest", 2))).toEqual({ kind: "stale" });
  });

  it("ignores landing on the screen it is already on, without moving again", () => {
    expect(backMove({ screen: "hills", depth: 1 }, historyState("hills", 1))).toEqual({ kind: "ignore" });
    expect(backMove({ screen: "hills", depth: 1 }, null)).toEqual({ kind: "ignore" });
  });
});
