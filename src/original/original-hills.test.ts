import { describe, expect, it } from "vitest";
import { readOriginalHills } from "./original-hills";
import { buildImage, mzExecutable } from "./test-support/hill-table-image";

const exe = mzExecutable(buildImage([{ k: 105, takeoff: 52.3 }], false));

describe("hills read from the player's Dsj.exe", () => {
  it("reads the hills without a Dsj.dat", () => {
    expect(readOriginalHills(exe).map((hill) => hill.number)).toEqual([1]);
  });

  it("leaves the hills without names when Dsj.dat holds no texts", () => {
    expect(readOriginalHills(exe, new Uint8Array(16)).map((hill) => hill.name)).toEqual([null]);
  });
});
