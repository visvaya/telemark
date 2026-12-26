import { describe, expect, it } from "vitest";

import { OWN_HILL_SPECS } from "../hills/own-hills";
import {
  DAY_MS,
  dayAt,
  daysBetween,
  dayStartMs,
  firstKeptDay,
  hillOfDay,
  keptDayStartMs,
  tableWaitMs,
} from "./challenge-day";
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

  it("can be looked at from the day the challenge began, or from the oldest one kept", () => {
    expect(firstKeptDay(START_MS, "2027-01-10")).toBe("2027-01-10");
    const oldest = firstKeptDay(START_MS, "2026-01-01");
    expect(oldest).toBe("2026-12-16");
    const oldestMs = dayStartMs(oldest) ?? 0;
    expect(keptDayStartMs(oldest, START_MS)).toBe(oldestMs);
    expect(keptDayStartMs(dayAt(oldestMs - 1), START_MS)).toBeNull();
  });

  it("is counted from one day to another over the end of a month", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(daysBetween("2027-01-02", "2027-01-02")).toEqual(["2027-01-02"]);
    expect(daysBetween("2027-01-03", "2027-01-02")).toEqual([]);
  });

  it("brings every hill once before any comes again", () => {
    const ids = OWN_HILL_SPECS.map((_hill, i) => hillOfDay(START_MS + i * DAY_MS).id);
    expect(new Set(ids).size).toBe(OWN_HILL_SPECS.length);
    expect(hillOfDay(START_MS + OWN_HILL_SPECS.length * DAY_MS).id).toBe(ids[0]);
  });

  it("has its table asked for again at its end, and later when its jumps can be watched", () => {
    const table = { endsAtMs: START_MS + DAY_MS, replaysFromMs: START_MS + DAY_MS + 900_000 };
    expect(tableWaitMs(table, true, table.endsAtMs - 3_600_000)).toBe(3_600_000);
    expect(tableWaitMs(table, false, table.endsAtMs)).toBe(900_000);
    expect(tableWaitMs(table, false, table.replaysFromMs)).toBeNull();
  });

  it("has its table asked for neither at once nor in a loop by a device with a wrong clock", () => {
    const table = { endsAtMs: START_MS + DAY_MS, replaysFromMs: START_MS + DAY_MS + 900_000 };
    expect(tableWaitMs(table, true, START_MS + 9 * DAY_MS)).toBe(60_000);
    expect(tableWaitMs(table, true, START_MS - 30 * DAY_MS)).toBe(DAY_MS);
    expect(tableWaitMs(table, false, START_MS - 30 * DAY_MS)).toBe(DAY_MS);
  });

  it("has a hill also before 1970, where a wrong clock can start", () => {
    expect(hillOfDay(-DAY_MS)).toBe(hillOfDay((OWN_HILL_SPECS.length - 1) * DAY_MS));
  });

  it("fails loudly when there is no hill to jump on", () => {
    expect(() => hillOfDay(START_MS, [])).toThrow("no hill");
  });
});
