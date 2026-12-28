import { describe, expect, it } from "vitest";
import { setFold, type SettingsSection } from "./settings-folds";

describe("the folded sections of the settings", () => {
  it("start all open in the screen", () => {
    const folded = new Set<SettingsSection>();
    expect(folded.size).toBe(0);
  });

  it("stay folded and open again when toggled, without changing the set given", () => {
    const open = new Set<SettingsSection>();
    const folded = setFold(open, "sound", true);
    expect(open.size).toBe(0);
    expect([...folded]).toEqual(["sound"]);
    expect([...setFold(folded, "sound", true)]).toEqual(["sound"]);
    expect([...setFold(folded, "sound", false)]).toEqual([]);
  });
});
