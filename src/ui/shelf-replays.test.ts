import { describe, expect, it } from "vitest";
import { OWN_HILLS } from "../game/hill-choice";
import { isJumpOver, startTrainingJump } from "../game/training-session";
import type { FrameInput, PointsRule } from "../sim/jump-logic";
import { jumpResult, stepJump } from "./jump-round";
import { entryBytes, pointsRuleOf, readShelf } from "../storage/replay-shelf";
import { recordingSource, type JumpRecording } from "./jump-replay";
import { entryPlaysTrue, ownEntry, playedResult, recordReplayOf, slimRecording, sourceOfEntry } from "./shelf-replays";

const hill = OWN_HILLS[0];
const NOW = new Date("2026-10-14T12:00:00.000Z");

const handsAt = (frame: number): FrameInput => ({
  left: frame === 70 || (frame > 500 && frame < 520),
  right: frame > 500 && frame < 520,
  dy: frame > 300 && frame < 480 ? ((frame * 3) % 7) - 3 : 0,
});

/** A whole training jump with what the run keeps of it. */
function trainingJump(pointsRule: PointsRule = "dsj2", seed = 2024) {
  if (!hill) throw new Error("no hill");
  let jump = startTrainingJump(hill, seed, pointsRule);
  const inputs: FrameInput[] = [];
  for (let f = 0; f < 4000 && !isJumpOver(jump); f++) {
    const stepped = stepJump(jump, { steps: 1, leftHeld: false, record: undefined }, (logic) => handsAt(logic.frame));
    jump = stepped.jump;
    inputs.push(...stepped.taken);
  }
  return { hill, recording: { seed: jump.seed, inputs, newRecord: true, pointsRule }, result: jumpResult(jump) };
}

describe("the rule of the points of a replay on the shelf", () => {
  it("is stored with the replay, which plays by it", () => {
    const { hill: on, recording, result } = trainingJump("centimetre");
    const entry = ownEntry("kept", on, { recording, result }, NOW);
    expect(entry.replay).toMatchObject({ pointsRule: "centimetre" });
    const source = sourceOfEntry(entry);
    if (!source) throw new Error("no source");
    expect(source.start(on).setup.pointsRule).toBe("centimetre");
    expect(entryPlaysTrue(entry, source, on)).toBe(true);
    expect(result.points).not.toBe(trainingJump().result.points);
  });

  it("is worked out from the points when an older game has written the replay back without it", () => {
    const { hill: on, recording, result } = trainingJump("centimetre", 1);
    // Not a whole tenth, so only counting to the centimetre gives these points.
    expect(Math.abs(Math.round(result.points * 100) % 10)).toBeGreaterThan(0);
    const entry = ownEntry("kept", on, { recording, result }, NOW);
    if (entry.replay.kind !== "own") throw new Error("not own");
    // As a game that does not know the field reads an entry and stores it again.
    const { pointsRule: _dropped, ...replay } = entry.replay;
    const read = readShelf({ schemaVersion: 1, entries: [{ ...entry, replay }] }).shelf[0];
    const source = read && sourceOfEntry(read);
    if (!read || !source) throw new Error("not read");
    expect(pointsRuleOf(read)).toBe("centimetre");
    expect(source.start(on).setup.pointsRule).toBe("centimetre");
    expect(entryPlaysTrue(read, source, on)).toBe(true);
  });

  it("is DSJ2's for a replay kept before it could be chosen", () => {
    const { hill: on, recording, result } = trainingJump();
    const kept = ownEntry("kept", on, { recording, result }, NOW);
    if (kept.replay.kind !== "own") throw new Error("not own");
    const { seed, inputs } = kept.replay;
    const before = { ...kept, replay: { kind: "own" as const, seed, inputs } };
    const source = sourceOfEntry(before);
    if (!source) throw new Error("no source");
    expect(pointsRuleOf(before)).toBe("dsj2");
    expect(source.start(on).setup.pointsRule).toBe("dsj2");
    expect(entryPlaysTrue(before, source, on)).toBe(true);
  });
});

describe("a replay on the shelf", () => {
  it("plays back to the result it was kept with", () => {
    const { hill: on, recording, result } = trainingJump();
    const entry = ownEntry("kept", on, { recording, result }, NOW);
    expect(entry.id).toContain("kept:own-3:");
    const source = sourceOfEntry(entry);
    if (!source) throw new Error("no source");
    expect(playedResult(source, on)).toEqual(result);
    expect(entryPlaysTrue(entry, source, on)).toBe(true);
  });

  it("does not pass as its jump once its result or its inputs were changed", () => {
    const { hill: on, recording, result } = trainingJump();
    const entry = ownEntry("kept", on, { recording, result }, NOW);
    const source = sourceOfEntry(entry);
    if (!source) throw new Error("no source");
    expect(entryPlaysTrue({ ...entry, result: { ...result, distanceM: result.distanceM + 10 } }, source, on)).toBe(
      false,
    );
    const changed = {
      ...entry,
      replay: {
        kind: "own" as const,
        seed: entry.replay.kind === "own" ? entry.replay.seed + 1 : 0,
        inputs: entry.replay.kind === "own" ? entry.replay.inputs : "",
      },
    };
    const other = sourceOfEntry(changed);
    if (!other) throw new Error("no source");
    expect(entryPlaysTrue(changed, other, on)).toBe(false);
  });

  it("of a hill's record is found for the hill list, and only while it plays true", () => {
    const { hill: on, recording, result } = trainingJump();
    const record = ownEntry("record", on, { recording, result }, NOW);
    expect(recordReplayOf([record], on)?.origin).toBe("original");
    expect(recordReplayOf([{ ...record, kind: "kept" }], on)).toBeNull();
    expect(recordReplayOf([{ ...record, result: { ...result, points: result.points + 1 } }], on)).toBeNull();
  });

  it("has no source when its data cannot be read", () => {
    const { hill: on, recording, result } = trainingJump();
    const entry = ownEntry("kept", on, { recording, result }, NOW);
    expect(sourceOfEntry({ ...entry, replay: { kind: "own", seed: 1, inputs: "!!" } })).toBeNull();
    expect(sourceOfEntry({ ...entry, replay: { kind: "original", rpl: "AAAA" } })).toBeNull();
  });
});

describe("a slimmed recording", () => {
  it("drops the motion the jump did not react to, plays the same jump and is stored much smaller", () => {
    const jump = trainingJump();
    // A mouse never still: on the gate, in the inrun and in the outrun as well.
    const restless = jump.recording.inputs.map((input, i) => ({ ...input, dy: input.dy || (i % 5) - 2 }));
    const recording = { ...jump.recording, inputs: restless };
    const slim = slimRecording(jump.hill, recording);
    expect(slim.inputs.filter((input) => input.dy !== 0).length).toBeLessThan(restless.length / 2);
    const play = (r: JumpRecording) => {
      const source = recordingSource(r);
      let played = source.start(jump.hill);
      for (let f = 0; f < 4000 && !isJumpOver(played); f++) {
        played = stepJump(played, { steps: 1, leftHeld: false, record: undefined }, source.input).jump;
      }
      return played.state;
    };
    expect(play(slim)).toEqual(play(recording));
    const stored = (r: JumpRecording) =>
      entryBytes(ownEntry("kept", jump.hill, { recording: r, result: jump.result }, NOW));
    expect(stored(slim)).toBeLessThan(stored(recording) / 2);
  });

  it("is the recording itself when nothing could go", () => {
    const jump = trainingJump();
    const still = { ...jump.recording, inputs: jump.recording.inputs.map((input) => ({ ...input, dy: 0 })) };
    expect(slimRecording(jump.hill, still)).toBe(still);
  });
});
