import { describe, expect, it } from "vitest";
import { landingYM } from "./hill-profile";
import { stepJumperDetailed, type JumperControls, type JumperState } from "./jumper-step";
import { BODY_ANGLE_OFFSET_RAD, FRAME_DT_S, GRAVITY_M_PER_S2, JUMPER_MASS_KG, f32 } from "./physics-constants";
import { syntheticHill } from "./test-support/synthetic";

const hill = syntheticHill();

function jumperState(over: Partial<JumperState>): JumperState {
  return {
    xM: 90,
    yM: landingYM(hill, 90) + 100,
    vxMPerS: 0,
    vyMPerS: 0,
    speedMPerS: 0,
    trackAngleRad: 0,
    prevXM: 0,
    prevYM: 0,
    xBeforeMoveM: 0,
    airborne: true,
    contactEvent: false,
    landed: false,
    refYM: 0,
    refSpeedMPerS: 0,
    energyLostJ: 0,
    massKg: JUMPER_MASS_KG,
    slopeAngleRad: 0,
    impulseXNs: 0,
    impulseYNs: 0,
    flowAngleRad: 0,
    relativeSpeedMPerS: 0,
    forceBodyN: 0,
    forceSki1N: 0,
    forceSki2N: 0,
    forceYN: 0,
    forceXN: 0,
    impactAngleRad: 0,
    impactSpeedMPerS: 0,
    ...over,
  };
}

function controls(over: Partial<JumperControls> = {}): JumperControls {
  return {
    dtS: FRAME_DT_S,
    windSpeedMPerS: 0,
    windDirectionRad: 0,
    bodyAngleRad: 0,
    ski1AngleRad: 0,
    ski2AngleRad: 0,
    liftFactor: 1,
    poseId: 0,
    ...over,
  };
}

describe("jumper step (1c06:02a1)", () => {
  it("treats still air as a right angle of flow and lands a jumper with no forward speed", () => {
    const slopeAngleRad = f32(-0.3);
    const state = jumperState({
      xM: 90,
      yM: landingYM(hill, 90),
      vxMPerS: 0,
      vyMPerS: 15,
      speedMPerS: 15,
      slopeAngleRad,
    });
    const got = stepJumperDetailed(state, controls({ bodyAngleRad: -BODY_ANGLE_OFFSET_RAD }), hill).state;
    expect(got.flowAngleRad).toBe(f32(Math.PI / 2));
    expect(got.relativeSpeedMPerS).toBe(15);
    expect(got.landed).toBe(true);
    expect(got.impactAngleRad).toBe(f32(Math.PI - slopeAngleRad));
  });

  it("clamps the vertical force to the jumper's weight", () => {
    const state = jumperState({ xM: 90, vxMPerS: 60, vyMPerS: 0, speedMPerS: 60 });
    const got = stepJumperDetailed(state, controls(), hill).state;
    expect(got.forceYN).toBe(f32(GRAVITY_M_PER_S2 * JUMPER_MASS_KG));
  });
});
