import { describe, expect, it } from "vitest";
import { readOriginalHills } from "./original-hills";
import { buildImage, mzExecutable } from "./test-support/hill-table-image";

const exe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));

describe("hills read from the player's Dsj.exe", () => {
  it("reads the hills without a Dsj.dat", () => {
    expect(readOriginalHills(exe).map((hill) => hill.number)).toEqual([1]);
  });

  it("refuses a Dsj.dat that holds no texts instead of leaving the hills without names", () => {
    expect(() => readOriginalHills(exe, new Uint8Array(16))).toThrow("Dsj.dat");
  });
});
