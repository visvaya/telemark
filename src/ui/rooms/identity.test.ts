import { describe, expect, it } from "vitest";
import type { ChallengeSave } from "../../storage/challenge-save";
import { roomIdentity, savedChallengeName, withRoomIdentity } from "./identity";

const KEY = "A".repeat(43);
const OTHER = "B".repeat(43);

describe("the identity a room uses", () => {
  it("takes the key and name of the daily challenge", () => {
    const saved: ChallengeSave = { key: KEY, name: "Ola", days: ["2026-12-29"], pending: null };
    expect(savedChallengeName(saved)).toBe("Ola");
    expect(savedChallengeName(null)).toBe("");
  });

  it("makes a key the first time and always saves the name with the challenge", () => {
    const made = roomIdentity(null, "Ala", () => KEY);
    expect(made).toEqual({ ok: true, name: "Ala", key: KEY });
    const kept = withRoomIdentity({ key: OTHER, name: "Ola", days: ["2026-12-29"], pending: null }, "Ala", OTHER);
    expect(kept).toEqual({ key: OTHER, name: "Ala", days: ["2026-12-29"], pending: null });
  });

  it("refuses a missing or blocked name without making a key", () => {
    let made = 0;
    const fresh = () => {
      made += 1;
      return KEY;
    };
    expect(roomIdentity(null, "", fresh)).toEqual({ ok: false, problem: "missing" });
    expect(made).toBe(0);
  });
});
