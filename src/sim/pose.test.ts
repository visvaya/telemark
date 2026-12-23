import { describe, expect, it } from "vitest";
import { ORIGINAL_POSES } from "./data/pose-table";
import { f32 } from "./physics-constants";
import { CRASH_TAKEOFF_PERTURB, emptyPose, legOf, setPose, type PoseDefinition } from "./pose";

describe("skeleton pose (module 1cb6)", () => {
  it("rejects a leg index other than zero or one", () => {
    const pose = emptyPose();
    expect(legOf(pose, 0)).toBe(pose.legs[0]);
    expect(legOf(pose, 1)).toBe(pose.legs[1]);
    expect(() => legOf(pose, 2)).toThrow(/no leg 2/);
  });

  it("rejects a pose number that is not in the table", () => {
    expect(() => setPose(emptyPose(), 7, 0, new Map())).toThrow(/unknown pose 7/);
  });

  it("rejects a pose definition that lacks a leg", () => {
    const definition = ORIGINAL_POSES.get(1);
    if (!definition) throw new Error("pose 1 is missing");
    const malformed = structuredClone(definition);
    Reflect.deleteProperty(malformed, 0);
    const table = new Map<number, PoseDefinition>([[7, malformed]]);
    expect(() => setPose(emptyPose(), 7, 0, table)).toThrow(/pose 7 lacks leg 0/);
  });

  it("uses the crash takeoff disturbance parameters of 1c06:02a1", () => {
    expect(CRASH_TAKEOFF_PERTURB).toEqual({
      offsetRad: f32(3.4),
      spreadRad: f32(2.5),
      rateBase: f32(0.5),
      rateSpread: f32(2.2),
    });
  });
});
