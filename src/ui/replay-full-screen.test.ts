import { describe, expect, it } from "vitest";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import { isJumpOver, startTrainingJump } from "../game/training-session";
import type { FrameInput } from "../sim/jump-logic";
import { entryBytes, REPLAY_LIMITS, removalsFor, shelfBytes, withKept, type ShelfEntry } from "../storage/replay-shelf";
import { entry } from "../storage/test-support/shelf-entries";
import { jumpResult, stepJump } from "./jump-round";
import { keptEntry, ownEntry } from "./shelf-replays";

function ownHill(): HillChoice {
  const hill = OWN_HILLS[0];
  if (!hill) throw new Error("no hill");
  return hill;
}
const NOW = new Date("2026-10-20T12:00:00.000Z");

const handsAt = (frame: number): FrameInput => ({
  left: frame === 70 || (frame > 500 && frame < 520),
  right: frame > 500 && frame < 520,
  dy: frame > 300 && frame < 480 ? ((frame * 3) % 7) - 3 : 0,
});

/** A finished training jump whose recording carries motion where the jump ignores it. */
function noisyJump() {
  let jump = startTrainingJump(ownHill(), 2024, "dsj2");
  const inputs: FrameInput[] = [];
  for (let f = 0; f < 4000 && !isJumpOver(jump); f++) {
    const stepped = stepJump(jump, { steps: 1, leftHeld: false, record: undefined }, (logic) => handsAt(logic.frame));
    jump = stepped.jump;
    inputs.push(...stepped.taken);
  }
  const raw = Array.from({ length: 2000 }, (_, frame) => {
    const base = inputs[frame] ?? { left: false, right: false, dy: 0 };
    return frame < 280 || frame >= inputs.length ? { ...base, dy: (frame % 7) - 3 } : base;
  });
  return {
    recording: { seed: jump.seed, inputs: raw, newRecord: false, pointsRule: "dsj2" as const },
    result: jumpResult(jump),
  };
}

function sizedEntry(id: string, dateIso: string, size: number): ShelfEntry {
  const plain = entry(id, { dateIso, replay: { kind: "own", seed: 1, inputs: "" } });
  const extra = size - entryBytes(plain);
  return entry(id, { dateIso, replay: { kind: "own", seed: 1, inputs: "x".repeat(extra) } });
}

/** A shelf with four removable replays and records filling the budget. */
function nearlyFullShelf(jump: ReturnType<typeof noisyJump>): ShelfEntry[] {
  const slim = keptEntry(ownHill(), jump, NOW);
  const removable = [
    sizedEntry("oldest", "2026-01-01T00:00:00.000Z", 1000),
    sizedEntry("second", "2026-01-02T00:00:00.000Z", 1000),
    sizedEntry("third", "2026-01-03T00:00:00.000Z", 1000),
    sizedEntry("fourth", "2026-01-04T00:00:00.000Z", 1000),
  ];
  const target = REPLAY_LIMITS.BUDGET_BYTES + 500 - entryBytes(slim) - 1;
  const withPad = (length: number) => [
    ...removable,
    entry("pad", { kind: "record", replay: { kind: "own", seed: 1, inputs: "x".repeat(length) } }),
  ];
  const first = withPad(0);
  const length = Math.max(0, target - shelfBytes(first));
  let shelf = withPad(length);
  shelf = withPad(length + target - shelfBytes(shelf));
  expect(shelfBytes(shelf)).toBe(target);
  return shelf;
}

describe("the plan of the full shelf", () => {
  it("is sized with the slimmed recording that is stored", () => {
    const jump = noisyJump();
    const slim = keptEntry(ownHill(), jump, NOW);
    const raw = ownEntry("kept", ownHill(), jump, NOW);
    expect(entryBytes(raw) - entryBytes(slim)).toBeGreaterThan(500);
    const shelf = nearlyFullShelf(jump);
    expect(removalsFor(shelf, slim)).toHaveLength(1);
    expect(removalsFor(shelf, raw).length).toBeGreaterThan(1);
  });

  it("sees the room another window made, without another deletion", () => {
    const jump = noisyJump();
    const slim = keptEntry(ownHill(), jump, NOW);
    const shelf = nearlyFullShelf(jump);
    const after = shelf.filter((item) => item.id !== "oldest");
    expect(withKept(shelf, slim).refused).toBe("budgetFull");
    expect(withKept(after, slim).refused).toBeNull();
    expect(removalsFor(after, slim)).toEqual([]);
  });
});
