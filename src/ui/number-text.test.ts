import { afterEach, describe, expect, it } from "vitest";
import { messages as en } from "../text/locales/en";
import { messages as pl } from "../text/locales/pl";
import { setTexts } from "../text/ui-text";
import { formatDecimal, formatDistance, formatExactDistance, formatPoints, formatSize } from "./number-text";

describe("numbers as the player reads them", () => {
  afterEach(() => {
    setTexts("pl", pl);
  });

  it("take the decimal separator of the language shown", () => {
    setTexts("en", en);
    expect([formatDecimal(62, 1), formatDistance(100.37, false), formatSize(2048)]).toEqual([
      "62.0",
      "100.37",
      en.size.kb("2.0"),
    ]);
  });

  it("are written with a decimal comma and a fixed number of digits", () => {
    expect(formatDecimal(67.37999725341797, 2)).toBe("67,38");
    expect(formatDecimal(62, 1)).toBe("62,0");
    expect(formatDecimal(-17.5, 1)).toBe("-17,5");
  });

  it("give points to the hundredth, and to the tenth where DSJ2 counts them", () => {
    // Single-precision values, as the simulation keeps them.
    expect(formatPoints(Math.fround(101.53), "centimetre")).toBe("101,53");
    expect(formatPoints(Math.fround(-105.6), "centimetre")).toBe("-105,60");
    expect(formatPoints(62, "centimetre")).toBe("62,00");
    expect(formatPoints(Math.fround(101.5), "dsj2")).toBe("101,5");
  });

  it("give a distance to the centimetre, with the zero of the hundredths dropped", () => {
    expect(formatDistance(100.37000274658203, false)).toBe("100,37");
    expect(formatDistance(100.5, false)).toBe("100,5");
    expect(formatDistance(100, false)).toBe("100,0");
    expect(formatDistance(95.09999847412109, false)).toBe("95,1");
  });

  it("keep both digits of the hundredths where players are compared, and one for the half metre", () => {
    expect(formatExactDistance(95, false)).toBe("95,00");
    expect(formatExactDistance(100.5, false)).toBe("100,50");
    expect(formatExactDistance(100.99, true)).toBe("100,5");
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
