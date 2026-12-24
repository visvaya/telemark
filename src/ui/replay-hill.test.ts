import { afterEach, describe, expect, it } from "vitest";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts, UI_TEXT } from "../text/ui-text";
import { missingHillNote, replayHillLabel } from "./replay-hill";

const earlier = { hill: { id: "own-1", name: "Ćwiczebna", kPointM: 90 } };
const original = { hill: { id: "original-35", name: "Karpacz", kPointM: 85 } };

describe("the hill of a replay", () => {
  afterEach(() => {
    setTexts("pl", pl);
  });

  it("names an own hill by its id and an original one by its number, in the language shown", () => {
    setTexts("ja", ja);
    const own = { hill: { id: "own-3", name: "\u0106wiczebna", kPointM: 90 } };
    expect(replayHillLabel(own)).toBe(ja.hillLabel(ja.ownHills["own-3"], 90));
    expect(replayHillLabel(original)).toBe(ja.hillLabel(ja.townHills[2], 85));
    // A name stored in another language gives way to the one of the language shown.
    setTexts("pl", pl);
    const stored = { hill: { id: "original-1", name: "Finland", kPointM: 90 } };
    expect(replayHillLabel(stored)).toBe("Finlandia K90");
  });

  it("names any other hill as it was stored", () => {
    setTexts("ja", ja);
    const odd = { hill: { id: "constructor", name: "Stored", kPointM: 90 } };
    expect(replayHillLabel(odd)).toBe(ja.hillLabel("Stored", 90));
  });

  it("names a hill whose profile was replaced as the earlier one", () => {
    expect(replayHillLabel(earlier)).toBe("Ćwiczebna K90 (dawny kształt)");
    expect(replayHillLabel(original)).toBe("Karpacz K85");
  });

  it("tells why a replay cannot be watched: a replaced profile is gone, an original hill needs the game files", () => {
    expect(missingHillNote(earlier)).toBe(UI_TEXT.replays.hillRetired);
    expect(missingHillNote(original)).toBe(UI_TEXT.replays.hillMissing);
  });
});
