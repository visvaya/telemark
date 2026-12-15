import { describe, expect, it } from "vitest";
import { formatDecimal, formatDistance, formatSize } from "./number-text";

describe("numbers as the player reads them", () => {
  it("are written with a decimal comma and a fixed number of digits", () => {
    expect(formatDecimal(67.37999725341797, 2)).toBe("67,38");
    expect(formatDecimal(62, 1)).toBe("62,0");
    expect(formatDecimal(-17.5, 1)).toBe("-17,5");
  });

  it("give a distance to the centimetre, with the zero of the hundredths dropped", () => {
    expect(formatDistance(100.37000274658203, false)).toBe("100,37");
    expect(formatDistance(100.5, false)).toBe("100,5");
    expect(formatDistance(100, false)).toBe("100,0");
    expect(formatDistance(95.09999847412109, false)).toBe("95,1");
  });

  it("give a distance in half metres, cut down as the points are, when asked for", () => {
    expect(formatDistance(100.37, true)).toBe("100,0");
    expect(formatDistance(100.99, true)).toBe("100,5");
    expect(formatDistance(245.5, true)).toBe("245,5");
  });

  it("give a size in kilobytes or megabytes, kept on one line with its unit", () => {
    expect(formatSize(2048)).toBe("2,0\u00a0KB");
    expect(formatSize(999_949)).toBe("999,9\u00a0KB");
    expect(formatSize(5_000_000)).toBe("5,0\u00a0MB");
  });
});
