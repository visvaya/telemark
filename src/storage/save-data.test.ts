import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, emptySave, parseSave, saveTexts, withJump } from "./save-data";

const NOW = new Date("2026-10-11T10:00:00Z");
const stored = (settings: object, records: object = {}) =>
  parseSave(JSON.stringify({ schemaVersion: 2, records, settings }));

describe("the language of the save", () => {
  it("follows the browser until the player chooses, also in a save from before the choice", () => {
    expect(DEFAULT_SETTINGS.language).toBe("auto");
    expect(stored({ sound: false }).settings.language).toBe("auto");
  });

  it("keeps a chosen language and drops one the game does not have", () => {
    expect(stored({ language: "ja" }).settings.language).toBe("ja");
    expect(stored({ language: "auto" }).settings.language).toBe("auto");
    expect(stored({ language: "xx" }).settings.language).toBe("auto");
  });
});

describe("the font of the signs in the save", () => {
  it("is the pixel one until the player chooses, also in a save from before the choice", () => {
    expect(DEFAULT_SETTINGS.signFont).toBe("pixel");
    expect(stored({ language: "ja" }).settings.signFont).toBe("pixel");
  });

  it("keeps a chosen one and drops one the game does not have", () => {
    expect(stored({ signFont: "system" }).settings.signFont).toBe("system");
    expect(stored({ signFont: "serif" }).settings.signFont).toBe("pixel");
  });
});

describe("the counting of points in the save", () => {
  it("is to the centimetre until the player chooses, also in a save from before the choice", () => {
    expect(DEFAULT_SETTINGS.pointsRule).toBe("centimetre");
    expect(stored({ halfMetreDistances: true }).settings.pointsRule).toBe("centimetre");
  });

  it("keeps a chosen one and drops one the game does not have", () => {
    expect(stored({ pointsRule: "dsj2" }).settings.pointsRule).toBe("dsj2");
    expect(stored({ pointsRule: "metre" }).settings.pointsRule).toBe("centimetre");
  });
});

describe("the setup an earlier release remembered for players taking turns", () => {
  it("is ignored, and the rest of the settings are read", () => {
    const read = stored({ turns: { players: "no", hillId: 5 }, vibration: false });
    expect(read.settings).toStrictEqual({ ...DEFAULT_SETTINGS, vibration: false });
  });
});

describe("the holder of a record", () => {
  const jump = { distanceM: 80, points: 100, fell: false };
  const record = { distanceM: 80, points: 100, dateIso: NOW.toISOString() };

  it("is a name as written, or the number of a player who has none", () => {
    const save = withJump(withJump(emptySave(), "own-3", jump, NOW, 2), "own-14", jump, NOW, "K. Morioka");
    expect(save.records["own-3"]?.holder).toBe(2);
    expect(save.records["own-14"]?.holder).toBe("K. Morioka");
    expect(parseSave(JSON.stringify(save))).toEqual(save);
  });

  it("reads the default name an older version stored as the number of its player", () => {
    const read = stored({}, { a: { ...record, holder: "Gracz 3" }, b: { ...record, holder: "Gracz Trzeci" } });
    expect(read.records["a"]?.holder).toBe(3);
    expect(read.records["b"]?.holder).toBe("Gracz Trzeci");
  });

  it("is stored for a player by number as the name released versions read, so that they keep it", () => {
    // An older release takes a holder that is not a string for none, and drops it on its next write.
    const save = withJump(withJump(emptySave(), "own-3", jump, NOW, 2), "own-14", jump, NOW);
    const written = saveTexts(save).save;
    expect(written).toContain('"holder":"Gracz 2"');
    expect(parseSave(written)).toEqual(save);
  });

  it("drops a holder that is neither a name nor a number of a player", () => {
    const read = stored({}, { a: { ...record, holder: true }, b: { ...record, holder: 1.5 } });
    expect(read.records).toEqual({ a: record, b: record });
  });
});
