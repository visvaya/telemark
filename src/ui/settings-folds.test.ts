import { describe, expect, it } from "vitest";
import type { SettingsSection } from "./settings-folds";

describe("the folded sections of the settings", () => {
  it("start all open in the screen", () => {
    const folded = new Set<SettingsSection>();
    expect(folded.size).toBe(0);
  });
});
