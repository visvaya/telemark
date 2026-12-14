import { describe, expect, it } from "vitest";
import { afterEscape } from "./use-pause-menu";

describe("Escape in the menu of the jump screen", () => {
  it("opens the closed menu and closes the open one", () => {
    expect(afterEscape({ open: false, panel: "menu" })).toEqual({ open: true, panel: "menu" });
    expect(afterEscape({ open: true, panel: "menu" })).toEqual({ open: false, panel: "menu" });
  });

  it("goes back from the instructions or the list of hills, one level, and keeps the menu open", () => {
    expect(afterEscape({ open: true, panel: "help" })).toEqual({ open: true, panel: "menu" });
    expect(afterEscape({ open: true, panel: "hills" })).toEqual({ open: true, panel: "menu" });
  });
});
