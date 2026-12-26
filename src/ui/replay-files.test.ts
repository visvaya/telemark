import { afterEach, describe, expect, it } from "vitest";
import { OWN_HILLS, originalHillId, type HillChoice } from "../game/hill-choice";
import { isJumpOver, type TrainingJump } from "../game/training-session";
import { startTestJump } from "../game/test-support/test-jump";
import type { FrameInput } from "../sim/jump-logic";
import { decodeReplayFile } from "../sim/replay";
import { encodeReplayFile } from "../storage/original-replay-file";
import { REPLAY_FILE_MAX_ENTRIES, replayFileText } from "../storage/replay-file";
import { readZip, zipFile } from "../storage/zip-file";
import { messages as en } from "../text/locales/en";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts, UI_TEXT } from "../text/ui-text";
import { jumpResult, stepJump } from "./jump-round";
import { exportedReplaysFile, readChosenFile } from "./replay-files";
import { rplExport } from "./rpl-export";
import { ownEntry } from "./shelf-replays";

const NOW = new Date(2026, 9, 15, 9, 0, 0);

/** The original's hill 1, played on the built-in profile: the test needs no file of the original. */
const hillOne = (): HillChoice => {
  const own = OWN_HILLS[0];
  if (!own) throw new Error("no hill");
  return { ...own, id: originalHillId(1), source: "original" };
};

const handsAt = (frame: number): FrameInput => ({
  left: frame === 70 || (frame > 500 && frame < 520),
  right: frame > 500 && frame < 520,
  dy: 0,
});

/** A training jump kept on the shelf, jumped at the given minute. */
function kept(minute: number) {
  const hill = hillOne();
  let jump: TrainingJump = startTestJump(hill, 100 + minute);
  const inputs: FrameInput[] = [];
  for (let f = 0; f < 4000 && !isJumpOver(jump); f++) {
    const step = stepJump(jump, { steps: 1, leftHeld: false, record: undefined }, (l) => handsAt(l.frame));
    jump = step.jump;
    inputs.push(...step.taken);
  }
  const recording = { seed: 100 + minute, inputs, newRecord: false, pointsRule: "dsj2" as const };
  return ownEntry("kept", hill, { recording, result: jumpResult(jump) }, new Date(2026, 9, 15, 8, minute, 0));
}

const bytesOf = async (file: File): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await file.arrayBuffer());

describe("replays handed over as files", () => {
  it("are one file for one replay, named after its jump", async () => {
    const file = exportedReplaysFile([kept(1)], NOW);
    expect(file.name).toBe("telemark-powtorka_2026-10-15_08-01-00_finlandia-k90.json");
    const read = await readChosenFile(await bytesOf(file), [], NOW);
    expect(read).toMatchObject({ kind: "replays", unreadable: 0, skipped: 0 });
    expect(read.kind === "replays" ? read.entries : []).toHaveLength(1);
  });

  it("are an archive with a file for each replay for several, read back whole", async () => {
    const file = exportedReplaysFile([kept(1), kept(2), kept(2)], NOW);
    expect(file.name).toBe("telemark-powtorki_2026-10-15_09-00-00.zip");
    const names = ((await readZip(await bytesOf(file))) ?? []).map((f) => f.name);
    expect(names).toEqual([
      "telemark-powtorka_2026-10-15_08-01-00_finlandia-k90.json",
      "telemark-powtorka_2026-10-15_08-02-00_finlandia-k90.json",
      "telemark-powtorka_2026-10-15_08-02-00_finlandia-k90-2.json",
    ]);
    const read = await readChosenFile(await bytesOf(file), [], NOW);
    expect(read.kind === "replays" ? read.entries : []).toHaveLength(3);
  });
});

const nameAt = (id: string) => {
  const entry = kept(1);
  return exportedReplaysFile([{ ...entry, hill: { ...entry.hill, id } }], NOW).name;
};

describe("the name of a downloaded replay of an original hill", () => {
  afterEach(() => {
    setTexts("pl", pl);
  });

  it("names the hill by its number in the language shown", () => {
    setTexts("en", en);
    expect(nameAt(originalHillId(1))).toBe("telemark-replay_2026-10-15_08-01-00_finland-k90.json");
  });

  it("names it by its id where the language shown writes no Latin letters", () => {
    setTexts("ja", ja);
    expect(nameAt(originalHillId(1))).toBe("telemark-replay_2026-10-15_08-01-00_original-1-k90.json");
    // Not by the digit that the name of a town ends in.
    expect(nameAt(originalHillId(33))).toBe("telemark-replay_2026-10-15_08-01-00_original-33-k90.json");
  });
});

describe("an archive chosen to read", () => {
  it("gives its replays and files of the original, and counts what is neither", async () => {
    const hill = hillOne();
    const made = rplExport(kept(3), [hill]);
    if (!made.ok) throw new Error(made.message);
    const json = await bytesOf(exportedReplaysFile([kept(4)], NOW));
    const zip = zipFile([
      { name: "a.json", bytes: json },
      { name: "15080300.rpl", bytes: made.file },
      { name: "notes.txt", bytes: new TextEncoder().encode("hello") },
    ]);
    const read = await readChosenFile(zip, [hill], NOW);
    expect(read).toMatchObject({ kind: "replays", unreadable: 0, skipped: 1 });
    expect(read.kind === "replays" ? read.entries.map((e) => e.replay.kind) : []).toEqual(["own", "original"]);
  });

  it("gives no more replays than one file may, and counts the rest as unreadable", async () => {
    const perFile = Array.from({ length: 200 }, () => kept(5));
    const text = new TextEncoder().encode(replayFileText(perFile, NOW));
    const zip = zipFile([
      { name: "a.json", bytes: text },
      { name: "b.json", bytes: text },
    ]);
    const read = await readChosenFile(zip, [], NOW);
    expect(read.kind === "replays" ? read.entries : []).toHaveLength(REPLAY_FILE_MAX_ENTRIES);
    expect(read).toMatchObject({ kind: "replays", unreadable: 2 * perFile.length - REPLAY_FILE_MAX_ENTRIES });
  });

  it("counts replays of the original that cannot be placed apart, and says why", async () => {
    const hill = hillOne();
    const made = rplExport(kept(3), [hill]);
    if (!made.ok) throw new Error(made.message);
    const zip = zipFile([
      { name: "15080300.rpl", bytes: made.file },
      { name: "notes.txt", bytes: new TextEncoder().encode("hello") },
    ]);
    // No Dsj.exe was read: the replay has no hill to play on.
    const noGame = await readChosenFile(zip, [], NOW);
    expect(noGame).toMatchObject({
      kind: "replays",
      entries: [],
      skipped: 1,
      unplaceable: [UI_TEXT.replays.needsGame],
    });
    // Another hill was read: the replay's hill is not among them.
    const noHill = await readChosenFile(zip, [{ ...hill, id: originalHillId(2) }], NOW);
    expect(noHill).toMatchObject({
      kind: "replays",
      entries: [],
      skipped: 1,
      unplaceable: [UI_TEXT.replays.noHill(1)],
    });
  });

  it("counts a damaged replay of the original, or one with bad values, as unreadable", async () => {
    const hill = hillOne();
    const made = rplExport(kept(3), [hill]);
    if (!made.ok) throw new Error(made.message);
    const damaged = made.file.slice();
    damaged[200] = (damaged[200] ?? 0) ^ 0xff;
    const { header, record } = decodeReplayFile(made.file);
    const badRecord = record.slice();
    new DataView(badRecord.buffer, badRecord.byteOffset, badRecord.byteLength).setFloat32(0, Number.NaN, true);
    const badValues = encodeReplayFile(header, badRecord);
    const zip = zipFile([
      { name: "15080300.rpl", bytes: damaged },
      { name: "15080301.rpl", bytes: badValues },
      { name: "notes.txt", bytes: new TextEncoder().encode("hello") },
    ]);
    const read = await readChosenFile(zip, [hill], NOW);
    expect(read).toMatchObject({ kind: "replays", entries: [], unreadable: 2, skipped: 1, unplaceable: [] });
  });

  it("reads an empty archive as no replays and no files left out", async () => {
    const read = await readChosenFile(zipFile([]), [], NOW);
    expect(read).toEqual({
      kind: "replays",
      entries: [],
      unreadable: 0,
      skipped: 0,
      unplaceable: [],
    });
  });

  it("is refused when it cannot be read", async () => {
    const broken = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    expect(await readChosenFile(broken, [], NOW)).toEqual({ kind: "refused", message: UI_TEXT.replays.notReplayFile });
  });
});
