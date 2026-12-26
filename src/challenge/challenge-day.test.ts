import { describe, expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import { DAY_MS, dayAt, dayStartMs, hillOfDay, keptDayStartMs } from "./challenge-day";
import { CHALLENGE } from "./challenge-rules";

const START_MS = Date.UTC(2027, 0, 15);

describe("the day of the challenge", () => {
  it("runs from midnight to midnight UTC", () => {
    expect(dayAt(START_MS - 1)).toBe("2027-01-14");
    expect(dayAt(START_MS)).toBe("2027-01-15");
    expect(dayAt(START_MS + DAY_MS - 1)).toBe("2027-01-15");
    expect(dayStartMs("2027-01-15")).toBe(START_MS);
  });

  it.each(["2027-02-30", "2027-1-5", "", "2027-01-15T00:00:00Z", " 2027-01-15"])("reads no day from “%s”", (text) => {
    expect(dayStartMs(text)).toBeNull();
  });

  it("can be asked for from its start until the time it is kept is over", () => {
    const endMs = START_MS + (1 + CHALLENGE.RETENTION_DAYS) * DAY_MS;
    expect(keptDayStartMs("2027-01-15", START_MS - 1)).toBeNull();
    expect(keptDayStartMs("2027-01-15", START_MS)).toBe(START_MS);
    expect(keptDayStartMs("2027-01-15", endMs - 1)).toBe(START_MS);
    expect(keptDayStartMs("2027-01-15", endMs)).toBeNull();
  });

  it("brings every hill once before any comes again", () => {
    const ids = OWN_HILL_SPECS.map((_hill, i) => hillOfDay(START_MS + i * DAY_MS).id);
    expect(new Set(ids).size).toBe(OWN_HILL_SPECS.length);
    expect(hillOfDay(START_MS + OWN_HILL_SPECS.length * DAY_MS).id).toBe(ids[0]);
  });

  it("fails loudly when there is no hill to jump on", () => {
    expect(() => hillOfDay(START_MS, [])).toThrow("no hill");
  });
});
