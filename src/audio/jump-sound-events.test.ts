import { describe, expect, it } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { startTrainingJump } from "../game/training-session";
import { PHASE, type JumpLogicState } from "../sim/jump-logic";
import type { JumpSimState } from "../sim/jump-sim";
import type { JumperState } from "../sim/jumper-step";
import { jumpSoundEvents, jumpSoundLoop } from "./jump-sound-events";

const hill = OWN_HILLS[0];
if (!hill) throw new Error("no hill");
const GATE: JumpSimState = startTrainingJump(hill, 1, "dsj2").state;

/** The state at the gate with parts of the logic and the jumper replaced. */
const at = (logic: Partial<JumpLogicState> = {}, jumper: Partial<JumperState> = {}): JumpSimState => ({
  ...GATE,
  logic: { ...GATE.logic, ...logic },
  jumper: { ...GATE.jumper, ...jumper },
});

/** The outrun after a touchdown in frame 600. */
const stood = (landingPrepS: number, fallType = 0) =>
  at({ phase: PHASE.outrun, landedFrame: 600, landingPrepS, fallType });

/** A scored jump whose judges show their notes in the given frames; the first three count. */
const scored = (showFrames: readonly number[], endFrame: number, logic: Partial<JumpLogicState> = {}) =>
  at({
    phase: PHASE.outrun,
    finished: true,
    distanceM: 90,
    endFrame,
    judges: showFrames.map((showFrame, i) => ({ showFrame, counted: i < 3, note: 17 })),
    ...logic,
  });

const kinds = (events: readonly { kind: string }[]) => events.map((e) => e.kind);

describe("jump sound events", () => {
  it("tells nothing for a step in which nothing happens", () => {
    expect(jumpSoundEvents(GATE, GATE, 10)).toEqual([]);
  });

  it("tells the start when the jumper leaves the gate", () => {
    expect(jumpSoundEvents(GATE, at({ phase: PHASE.inrun }), 70)).toEqual([{ kind: "start" }]);
  });

  it("tells the press that ends the crouch once", () => {
    const crouch = at({ phase: PHASE.crouch });
    expect(jumpSoundEvents(crouch, at({ phase: PHASE.takeoff }), 300)).toEqual([{ kind: "takeoffPress" }]);
    expect(jumpSoundEvents(at({ phase: PHASE.takeoff }), at({ phase: PHASE.afterTakeoff }), 301)).toEqual([]);
    expect(jumpSoundEvents(at({ phase: PHASE.inrun }), at({ phase: PHASE.crouch }), 299)).toEqual([]);
  });

  it("tells no press for a jump that is not pressed at the takeoff and lands in the touchdown step", () => {
    const down = at({ phase: PHASE.outrun, landingPrepS: 0.3 }, { airborne: false });
    expect(kinds(jumpSoundEvents(at({ phase: PHASE.crouch }, { airborne: true }), down, 400))).toEqual(["touchdown"]);
  });

  it("tells the moment the skis leave the ground, but not a bounce in a crash", () => {
    const flying = at({ phase: PHASE.flightHold }, { airborne: true });
    expect(jumpSoundEvents(at({ phase: PHASE.afterTakeoff }), flying, 330)).toEqual([{ kind: "airborne" }]);
    const crashed = at({ phase: PHASE.crash });
    expect(jumpSoundEvents(crashed, at({ phase: PHASE.crash }, { airborne: true }), 700)).toEqual([]);
  });

  it("tells the clean touchdown with its landing preparation, and whether the jumper fell", () => {
    const landing = at({ phase: PHASE.landing, landingPrepS: 0.25 }, { airborne: true });
    expect(jumpSoundEvents(landing, at({ phase: PHASE.outrun, landingPrepS: 0.3 }), 600)).toEqual([
      { kind: "touchdown", landingPrepS: 0.3, fell: false },
    ]);
    const fell = at({ phase: PHASE.outrun, landingPrepS: 0.3, fallType: 4 });
    expect(jumpSoundEvents(landing, fell, 600)).toEqual([{ kind: "touchdown", landingPrepS: 0.3, fell: true }]);
  });

  it("does not tell a touchdown for a contact that comes with a fall under way or in the outrun", () => {
    const falling = at({ phase: PHASE.crash, fallType: 3 });
    expect(jumpSoundEvents(falling, at({ phase: PHASE.crash, fallType: 3 }), 700)).toEqual([]);
    expect(jumpSoundEvents(at({ phase: PHASE.outrun }), at({ phase: PHASE.outrun }), 700)).toEqual([]);
    expect(
      jumpSoundEvents(at({ phase: PHASE.landing, fallType: 2 }), at({ phase: PHASE.outrun, fallType: 2 }), 700),
    ).toEqual([]);
  });

  it("tells each sounded ground contact of a fall with its draw", () => {
    const falling = at({ phase: PHASE.crash, fallType: 3, crashContacts: 2, crashContactDraw: 700 });
    const contact = at({ phase: PHASE.crash, fallType: 3, crashContacts: 3, crashContactDraw: 2100 });
    expect(jumpSoundEvents(falling, contact, 810)).toEqual([{ kind: "crashContact", draw: 2100 }]);
    expect(jumpSoundEvents(contact, contact, 811)).toEqual([]);
  });

  it("tells the flashes of the green light at the gate, and disqualifies when the time runs out", () => {
    const gate = (startCountdown: number) => at({ startCountdown });
    expect(jumpSoundEvents(gate(10), gate(10), 420)).toEqual([{ kind: "greenFlash", again: false }]);
    expect(jumpSoundEvents(gate(10), gate(10), 428)).toEqual([]);
    expect(jumpSoundEvents(gate(3), gate(3), 918)).toEqual([{ kind: "greenFlash", again: true }]);
    expect(jumpSoundEvents(gate(15), gate(15), 70)).toEqual([]);
    expect(jumpSoundEvents(gate(16), gate(15), 35)).toEqual([{ kind: "greenLight" }]);
    const timedOut = at({ startCountdown: -1, finished: true, endFrame: 1055 });
    expect(jumpSoundEvents(gate(1), timedOut, 1085)).toEqual([{ kind: "disqualified" }]);
    // The press of the left button in the frame of a flash starts the jump: no flash.
    expect(jumpSoundEvents(gate(3), at({ phase: PHASE.inrun, startCountdown: 3 }), 910)).toEqual([{ kind: "start" }]);
  });

  it("does not tell a disqualification when the touchdown comes before the takeoff edge", () => {
    const before = at({ phase: PHASE.landing, startCountdown: 16 });
    const after = at({ phase: PHASE.outrun, startCountdown: -1, finished: true, endFrame: 400, fallType: 2 });
    expect(kinds(jumpSoundEvents(before, after, 430))).toEqual(["touchdown"]);
  });

  it("tells the second touch of a telemark, later the longer it was prepared, and none without one or in a fall", () => {
    const told = (state: JumpSimState) =>
      Array.from({ length: 10 }, (_, i) => 600 + i).filter((f) => kinds(jumpSoundEvents(state, state, f)).length > 0);
    expect(told(stood(0.3))).toEqual([602]);
    expect(told(stood(0.5))).toEqual([604]);
    expect(kinds(jumpSoundEvents(stood(0.3), stood(0.3), 602))).toEqual(["secondTouch"]);
    expect(told(stood(0.05))).toEqual([]);
    expect(told(stood(0.3, 2))).toEqual([]);
  });

  it("tells each judge's note in the frame it appears, counted or dropped", () => {
    const done = scored([600, 640, 640, 700, 710], 710);
    expect(jumpSoundEvents(done, done, 599)).toEqual([]);
    expect(jumpSoundEvents(done, done, 600)).toEqual([{ kind: "note", counted: true }]);
    // Two judges in one frame give two events, in the order of the judges.
    expect(jumpSoundEvents(done, done, 640)).toEqual([
      { kind: "note", counted: true },
      { kind: "note", counted: true },
    ]);
    expect(jumpSoundEvents(done, done, 700)).toEqual([{ kind: "note", counted: false }]);
  });

  it("tells no note before the jump is scored, whatever the frame", () => {
    expect(jumpSoundEvents(GATE, GATE, 0)).toEqual([]);
    const unscored = scored([600, 600, 600, 600, 600], 600, { finished: false });
    expect(jumpSoundEvents(unscored, unscored, 600)).toEqual([]);
  });

  it("tells the closing sound 50 frames after the last note", () => {
    const done = scored([600, 640, 640, 700, 710], 710);
    expect(jumpSoundEvents(done, done, 759)).toEqual([]);
    expect(jumpSoundEvents(done, done, 760)).toEqual([{ kind: "closing", disqualified: false }]);
    // After a touchdown before the edge it comes 20 frames after the touchdown (the end is 30 frames before it).
    const none = scored([0, 0, 0, 0, 0], 400, { distanceM: 0, fallType: 2 });
    expect(jumpSoundEvents(none, none, 450)).toEqual([{ kind: "closing", disqualified: true }]);
  });

  it("tells the closing sound neither for a jump that timed out at the gate nor for one that is not scored", () => {
    const timedOut = at({ startCountdown: -1, finished: true, endFrame: 1055 });
    expect(jumpSoundEvents(timedOut, timedOut, 1105)).toEqual([]);
    const running = at({ phase: PHASE.flight, endFrame: 0 });
    expect(jumpSoundEvents(running, running, 50)).toEqual([]);
  });

  it("tells the gate cue in frame 25 while the jumper waits at the gate", () => {
    expect(jumpSoundEvents(GATE, GATE, 24)).toEqual([]);
    expect(jumpSoundEvents(GATE, GATE, 25)).toEqual([{ kind: "gateCue" }]);
    expect(jumpSoundEvents(GATE, GATE, 26)).toEqual([]);
    const inrun = at({ phase: PHASE.inrun });
    expect(jumpSoundEvents(inrun, inrun, 25)).toEqual([]);
  });

  it("gives the events of one step in the order the original checks them", () => {
    // Hand-built steps in which several things happen at once.
    const timedOut = at({ phase: PHASE.gate, startCountdown: 1 });
    const scoredAndStarted = scored([100, 100, 120, 130, 140], 50, { phase: PHASE.inrun, startCountdown: -1 });
    expect(kinds(jumpSoundEvents(timedOut, scoredAndStarted, 100))).toEqual([
      "disqualified",
      "note",
      "note",
      "closing",
      "start",
    ]);
    const crouch = at({ phase: PHASE.crouch });
    const down = at({ phase: PHASE.outrun, fallType: 1 }, { airborne: true });
    const climbing = at({ phase: PHASE.flightHold }, { airborne: true });
    expect(kinds(jumpSoundEvents(crouch, climbing, 400))).toEqual(["takeoffPress", "airborne"]);
    expect(kinds(jumpSoundEvents(at({ phase: PHASE.takeoff }), down, 400))).toEqual(["airborne", "touchdown"]);
  });
});

describe("jump sound loop", () => {
  it("takes the phase before the step and the speed after it", () => {
    const prev = at({ phase: PHASE.crouch }, { speedMPerS: 24 });
    const next = at({ phase: PHASE.takeoff }, { speedMPerS: 24.5 });
    expect(jumpSoundLoop(prev, next)).toEqual({ phase: PHASE.crouch, speedMPerS: 24.5, frozen: false });
  });

  it("freezes the step once the scored jumper has stopped on the ground", () => {
    const stopped = scored([600, 600, 600, 600, 600], 600, {});
    const resting = { ...stopped, jumper: { ...stopped.jumper, speedMPerS: 0.01, airborne: false } };
    expect(jumpSoundLoop(resting, resting).frozen).toBe(true);
    const sliding = { ...resting, jumper: { ...resting.jumper, speedMPerS: 0.02 } };
    expect(jumpSoundLoop(sliding, sliding).frozen).toBe(false);
    const unscored = { ...resting, logic: { ...resting.logic, finished: false } };
    expect(jumpSoundLoop(unscored, unscored).frozen).toBe(false);
  });
});
