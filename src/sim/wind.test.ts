import { describe, expect, it } from "vitest";
import { BorlandRandom } from "./borland-random";
import { f32 } from "./physics-constants";
import { updateWind, type WindState } from "./wind";

interface WindOverrides {
  xMPerS?: number;
  yMPerS?: number;
  variabilityMPerS?: number;
  directionRad?: number;
  indicatorDirectionRad?: number;
  indicatorTurnRateRad?: number;
}

function wind(over: WindOverrides = {}): WindState {
  const x = over.xMPerS ?? 1;
  const y = over.yMPerS ?? 0;
  return {
    xMPerS: x,
    yMPerS: y,
    variabilityMPerS: over.variabilityMPerS ?? 0,
    speedMPerS: f32(Math.hypot(x, y)),
    directionRad: over.directionRad ?? 0,
    indicatorDirectionRad: over.indicatorDirectionRad ?? 0,
    indicatorTurnRateRad: over.indicatorTurnRateRad ?? 0,
    indicatorMaxTurnRateRad: f32(0.2),
  };
}

describe("wind update (0baf:976a)", () => {
  it("rounds the frame time to even before choosing an update frame", () => {
    // Ties round to the nearest even frame: 11.5 becomes 12 (no update), 10.5 and 9.5 become 10 (update).
    const skipped = wind();
    const rngSkipped = new BorlandRandom(123);
    expect(updateWind(skipped, 1, 11.5 / 70, rngSkipped)).toBe(skipped);
    expect(rngSkipped.seed).toBe(123);

    for (const v of [10.5, 9.5]) {
      const updated = wind();
      const rngUpdated = new BorlandRandom(123);
      const got = updateWind(updated, 1, v / 70, rngUpdated);
      expect(got).not.toBe(updated);
      expect(rngUpdated.seed).not.toBe(123);
    }
  });

  it("takes the wind direction from the half planes when the cross wind is zero", () => {
    const halfPi = f32(Math.PI / 2);
    const plus = updateWind(
      wind({ xMPerS: 0, yMPerS: 2, indicatorDirectionRad: halfPi }),
      0,
      f32(1 / 70),
      new BorlandRandom(1),
    );
    expect(plus.directionRad).toBe(halfPi);
    expect(plus.speedMPerS).toBe(2);
    expect(plus.indicatorDirectionRad).toBe(halfPi);
    expect(plus.indicatorTurnRateRad).toBe(0);

    const minus = updateWind(
      wind({ xMPerS: 0, yMPerS: -2, indicatorDirectionRad: -halfPi }),
      0,
      f32(1 / 70),
      new BorlandRandom(1),
    );
    expect(minus.directionRad).toBe(-halfPi);
    expect(minus.speedMPerS).toBe(2);
    expect(minus.indicatorDirectionRad).toBe(-halfPi);
    expect(minus.indicatorTurnRateRad).toBe(0);
  });

  it("uses the negative half plane when both wind components are zero", () => {
    const halfPi = f32(Math.PI / 2);
    const calm = updateWind(
      wind({ xMPerS: 0, yMPerS: 0, directionRad: 1, indicatorDirectionRad: -halfPi }),
      0,
      f32(1 / 70),
      new BorlandRandom(1),
    );
    expect(calm.directionRad).toBe(-halfPi);
    expect(calm.speedMPerS).toBe(0);
    expect(calm.indicatorDirectionRad).toBe(-halfPi);
    expect(calm.indicatorTurnRateRad).toBe(0);
  });

  it("does not move the indicator exactly on the dead-zone edge", () => {
    // detSin(asin(0.05)) = 0.05 exactly, so sin(direction - indicator) equals the dead zone.
    const edge = Math.asin(0.05);
    const positive = updateWind(wind({ indicatorDirectionRad: -edge }), 0, f32(1 / 70), new BorlandRandom(1));
    expect(positive.directionRad).toBe(0);
    expect(positive.indicatorTurnRateRad).toBe(0);
    expect(positive.indicatorDirectionRad).toBe(-edge);
    expect(positive.indicatorMaxTurnRateRad).toBe(f32(0.2));

    const negative = updateWind(wind({ indicatorDirectionRad: edge }), 0, f32(1 / 70), new BorlandRandom(1));
    expect(negative.directionRad).toBe(0);
    expect(negative.indicatorTurnRateRad).toBe(0);
    expect(negative.indicatorDirectionRad).toBe(edge);
    expect(negative.indicatorMaxTurnRateRad).toBe(f32(0.2));
  });
});
