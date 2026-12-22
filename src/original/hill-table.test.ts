import { describe, expect, it } from "vitest";
import { decodePushedCalls, readHillTable } from "./hill-table";
import { buildImage } from "./test-support/hill-table-image";
import { seededBytes } from "./test-support/seeded-bytes";

describe("hill table in the executable", () => {
  it("reads every branch with its K point and parameters", () => {
    const img = buildImage([
      { k: 105, takeoff: 52.3 },
      { k: 170, takeoff: 76.8 },
      { k: 85, takeoff: 44 },
    ]);
    const hills = readHillTable(img);
    expect(hills.map((h) => [h.number, h.kPointM])).toEqual([
      [1, 105],
      [2, 170],
      [3, 85],
    ]);
    const [first] = hills;
    expect(first?.inrun).toEqual({
      flatEndXM: 9,
      lineEndXM: 23,
      takeoffXM: Math.fround(52.3),
      startXM: 10,
      lineSlope: Math.fround(-1.1),
      lineInterceptM: 221,
      curveA: Math.fround(0.017),
    });
    expect(first?.landing).toEqual({
      centerXM: 132,
      centerYM: 130,
      amplitudeM: 48,
      widthM: 52,
      outrunStartXM: 220,
      outrunCurveA: Math.fround(0.003),
      knollBlend: Math.fround(0.6),
    });
    expect(first?.calls.map((call) => call.kind)).toEqual(["far", "far", "far", "near"]);
    expect(first?.calls[2]?.words).toEqual([0x17, 0x39]);
  });

  it("finds the trees a branch takes out of sight", () => {
    const hills = readHillTable(
      buildImage([
        { k: 105, takeoff: 52.3 },
        { k: 170, takeoff: 76.8, hide: { layer: 9, first: 3, last: 5 } },
      ]),
    );
    expect(hills.map((h) => h.hiddenTrees)).toEqual([[], [{ layer: 9, first: 3, last: 5 }]]);
  });

  it("decodes short pushes as sign-extended words", () => {
    const calls = decodePushedCalls(
      Uint8Array.from([0x6a, 0xa3, 0x6a, 0x05, 0x68, 0x34, 0x12, 0x9a, 1, 0, 2, 0, 0xc3]),
      0,
    );
    expect(calls).toEqual([{ kind: "far", target: 0x0002_0001, words: [0xffa3, 0x0005, 0x1234] }]);
  });

  it("rejects an image without the table", () => {
    expect(() => readHillTable(new Uint8Array(64))).toThrow("hill table not found");
  });

  it("rejects implausible values", () => {
    expect(() => readHillTable(buildImage([{ k: 0, takeoff: 52.3 }], false))).toThrow("hill 1");
  });

  it("rejects a hill whose profile is not finite", () => {
    // A width so small that 1 / width overflows to infinity leaves the landing hill with NaN heights.
    expect(() => readHillTable(buildImage([{ k: 105, takeoff: 52.3, width: 1e-40 }], false))).toThrow("hill 1");
  });

  it("rejects a hill whose finite profile has a non-finite height at takeoff", () => {
    // The profile's fields are finite, but the exponential at the takeoff overflows to infinity.
    expect(() =>
      readHillTable(buildImage([{ k: 105, takeoff: 52.3, width: 0.1, center: 200, outrunStart: 220 }], false)),
    ).toThrow("hill 1");
  });
});

describe("the hill table in any bytes a player may pick as the executable", () => {
  it("is read with its hills in order, or refused with an error", () => {
    const bytes = seededBytes(105);
    const problems: string[] = [];
    const outcomes = { read: 0, refused: 0 };
    for (let attempt = 0; attempt < 500; attempt++) {
      const img = buildImage([
        { k: 105, takeoff: 52.3 },
        { k: 170, takeoff: 76.8 },
        { k: 85, takeoff: 44 },
      ]);
      // Every other image is damaged in a few places; the rest stay whole, so both answers come.
      const damage = attempt % 2 === 0 ? 1 + ((bytes(1)[0] ?? 0) % 4) : 0;
      for (const [at = 0, value = 0] of Array.from({ length: damage }, () => bytes(2))) {
        img[at % img.length] = value;
      }
      try {
        const numbers = readHillTable(img).map((hill) => hill.number);
        if (numbers.some((number, i) => number !== i + 1)) problems.push(`attempt ${attempt}: hills ${numbers.join()}`);
        outcomes.read++;
      } catch (error) {
        if (!(error instanceof Error)) problems.push(`attempt ${attempt}: threw ${String(error)}`);
        outcomes.refused++;
      }
    }
    expect(problems).toEqual([]);
    expect(outcomes.read).toBeGreaterThan(100);
    expect(outcomes.refused).toBeGreaterThan(20);
  });
});
