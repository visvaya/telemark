import { afterEach, describe, expect, it } from "vitest";
import { dayStartMs } from "../challenge/challenge-day";
import { dayBar, localTime } from "./challenge-time";

const ORIGINAL_TZ = process.env["TZ"];

describe("the local time of the end of the day", () => {
  afterEach(() => {
    process.env["TZ"] = ORIGINAL_TZ;
  });

  it("is the next hour in Poland, not midnight UTC", () => {
    process.env["TZ"] = "Europe/Warsaw";
    const endMs = dayStartMs("2027-01-15") ?? 0;
    expect(localTime(endMs)).toBe("1:00");
    expect(dayBar(false, endMs)).toEqual({ name: "Nowa skocznia", value: "o\u00a01:00" });
    expect(dayBar(true, endMs)).toEqual({ name: "Stan", value: "bez internetu" });
  });

  it("is the evening before in America", () => {
    process.env["TZ"] = "America/New_York";
    const endMs = dayStartMs("2027-01-15") ?? 0;
    expect(localTime(endMs)).toBe("19:00");
  });
});
