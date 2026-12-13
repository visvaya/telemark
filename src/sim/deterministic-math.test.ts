import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { detAtan, detCos, detExp, detSin } from "./deterministic-math";

/** Small deterministic generator for test inputs (xorshift32). */
function* inputs(count: number, lo: number, hi: number): Generator<number> {
  let s = 0x9e3779b9;
  for (let i = 0; i < count; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    yield lo + ((s >>> 0) / 0x100000000) * (hi - lo);
  }
}

function ulpDistance(a: number, b: number): number {
  const view = new DataView(new ArrayBuffer(16));
  view.setFloat64(0, a);
  view.setFloat64(8, b);
  const ia = view.getBigInt64(0);
  const ib = view.getBigInt64(8);
  const d = ia - ib;
  return Number(d < 0n ? -d : d);
}

// oxfmt-ignore
const cases = [
  { name: "sin", det: detSin, ref: Math.sin, ranges: [[-0.8, 0.8], [-10, 10], [-1000, 1000]] },
  { name: "cos", det: detCos, ref: Math.cos, ranges: [[-0.8, 0.8], [-10, 10], [-1000, 1000]] },
  { name: "atan", det: detAtan, ref: Math.atan, ranges: [[-0.5, 0.5], [-3, 3], [-1e6, 1e6]] },
  { name: "exp", det: detExp, ref: Math.exp, ranges: [[-0.4, 0.4], [-5, 5], [-700, 700]] },
] as const;

describe("deterministic math", () => {
  for (const c of cases) {
    it(`${c.name} stays within 1 ulp of the engine and reports exact matches`, () => {
      let exact = 0;
      let total = 0;
      let worst = 0;
      for (const [lo, hi] of c.ranges) {
        for (const x of inputs(20000, lo, hi)) {
          const d = ulpDistance(c.det(x), c.ref(x));
          worst = Math.max(worst, d);
          exact += d === 0 ? 1 : 0;
          total++;
        }
      }
      console.info(`${c.name}: ${exact}/${total} identical to Math.${c.name}, worst ${worst} ulp`);
      expect(worst).toBeLessThanOrEqual(1);
    });
  }

  it("handles special values", () => {
    expect(detSin(0)).toBe(0);
    expect(Object.is(detSin(-0), -0)).toBe(true);
    expect(detCos(0)).toBe(1);
    expect(detExp(0)).toBe(1);
    // fdlibm exp(1) is one ulp above Math.E; V8 returns the same value.
    expect(Math.abs(detExp(1) - Math.E)).toBeLessThanOrEqual(Number.EPSILON * 2);
    expect(detAtan(Number.POSITIVE_INFINITY)).toBe(Math.PI / 2);
    expect(detAtan(1)).toBe(Math.PI / 4);
    expect(detExp(-1000)).toBe(0);
    expect(detExp(1000)).toBe(Number.POSITIVE_INFINITY);
    expect(Number.isNaN(detSin(Number.NaN))).toBe(true);
    expect(() => detSin(1e9)).toThrow(RangeError);
  });

  it("is the only place in src/sim that calls engine trigonometry or exp", () => {
    const dir = fileURLToPath(new URL(".", import.meta.url));
    const offenders: string[] = [];
    const walk = (d: string) => {
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        const path = join(d, entry.name);
        if (entry.isDirectory()) {
          walk(path);
        } else if (
          entry.name.endsWith(".ts") &&
          !entry.name.endsWith(".test.ts") &&
          entry.name !== "deterministic-math.ts"
        ) {
          if (
            /Math\.(sin|cos|tan|atan|atan2|exp|log|pow|asin|acos|sinh|cosh|tanh|cbrt|hypot)\b/.test(
              readFileSync(path, "utf8"),
            )
          ) {
            offenders.push(path);
          }
        }
      }
    };
    walk(dir);
    expect(offenders).toEqual([]);
  });
});

/** The double `steps` ulps away from x (x finite and nonzero, same sign on both sides). */
function ulpsAway(x: number, steps: number): number {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigInt64(0, view.getBigInt64(0) + BigInt(steps));
  return view.getFloat64(0);
}

/** Doubles around k * pi / 2, where argument reduction cancels most bits; both signs. */
function nearMultiplesOfHalfPi(multiples: readonly number[]): number[] {
  return multiples.flatMap((k) =>
    [-2, -1, 0, 1, 2].flatMap((steps) => {
      const x = ulpsAway((k * Math.PI) / 2, steps);
      return [x, -x];
    }),
  );
}

function worstUlps(det: (x: number) => number, ref: (x: number) => number, xs: readonly number[]): number {
  return Math.max(...xs.map((x) => ulpDistance(det(x), ref(x))));
}

const HALF_PI_MULTIPLES = [
  ...Array.from({ length: 400 }, (_, index) => index + 1),
  1_000,
  4_096,
  65_535,
  100_001,
  524_287,
  524_288,
];

describe("deterministic math at the edges of its branches", () => {
  it("sin and cos stay within 1 ulp next to multiples of pi / 2", () => {
    const xs = nearMultiplesOfHalfPi(HALF_PI_MULTIPLES);
    expect(worstUlps(detSin, Math.sin, xs)).toBeLessThanOrEqual(1);
    expect(worstUlps(detCos, Math.cos, xs)).toBeLessThanOrEqual(1);
  });

  it("sin and cos accept the largest argument of the medium range and refuse the next", () => {
    // High word 0x413921fb with every low bit set, then high word 0x413921fc.
    const largest = 1_647_099.999_999_999_8;
    expect(ulpDistance(detSin(largest), Math.sin(largest))).toBeLessThanOrEqual(1);
    expect(ulpDistance(detCos(-largest), Math.cos(-largest))).toBeLessThanOrEqual(1);
    expect(() => detCos(1_647_100)).toThrow(RangeError);
    expect(() => detSin(-1_647_100)).toThrow(RangeError);
  });

  it("sin, cos and atan keep tiny arguments", () => {
    for (const x of [1e-300, -1e-300, 2 ** -30, -(2 ** -30), Number.MIN_VALUE]) {
      expect(detSin(x)).toBe(x);
      expect(detCos(x)).toBe(1);
      expect(detAtan(x)).toBe(x);
    }
  });

  it("atan reaches plus or minus pi / 2 for huge arguments", () => {
    for (const x of [2 ** 66, 1e300, Number.POSITIVE_INFINITY]) {
      expect(detAtan(x)).toBe(Math.atan(x));
      expect(detAtan(-x)).toBe(Math.atan(-x));
    }
    expect(Number.isNaN(detAtan(Number.NaN))).toBe(true);
  });

  it("exp stays within 1 ulp near overflow, into subnormal results and for tiny arguments", () => {
    const xs = [
      ...inputs(4000, 708, 709.78),
      ...inputs(4000, -745.1, -708),
      ...inputs(2000, -(2 ** -27), 2 ** -27),
      709.782712893384,
      -745.1332191019411,
      -708.3964185322641,
    ];
    expect(worstUlps(detExp, Math.exp, xs)).toBeLessThanOrEqual(1);
  });

  it("exp of infinities, NaN and arguments past its limits", () => {
    expect(detExp(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
    expect(detExp(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(Number.isNaN(detExp(Number.NaN))).toBe(true);
    expect(detExp(ulpsAway(709.782712893384, 1))).toBe(Number.POSITIVE_INFINITY);
    expect(detExp(ulpsAway(-745.1332191019411, 1))).toBe(0);
  });

  it("sin and cos of infinities and NaN", () => {
    for (const x of [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN]) {
      expect(Number.isNaN(detSin(x))).toBe(true);
      expect(Number.isNaN(detCos(x))).toBe(true);
    }
  });
});
