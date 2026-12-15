import { describe, expect, it } from "vitest";
import { readOriginalSounds } from "./dsj-sounds";
import { resourceFile } from "./test-support/resource-file";

const SOUND_IDS = Array.from({ length: 15 }, (_, i) => 400 + i);
const DIRECTORY_ENTRIES = 420;

/** A sample per id: id - 380 bytes, each byte the low byte of the id plus its index. */
const sample = (id: number) => Uint8Array.from({ length: id - 380 }, (_, i) => (id + i) & 0xff);
const allSounds = (except?: number) =>
  new Map(SOUND_IDS.filter((id) => id !== except).map((id) => [id, sample(id)] as const));

describe("original sounds", () => {
  it("reads every sample by id as a copy", () => {
    const dat = resourceFile(allSounds(), DIRECTORY_ENTRIES);
    const result = readOriginalSounds(dat);
    if (!result.ok) throw new Error(`not read: ${result.reason}`);
    expect([...result.samples.keys()]).toEqual(SOUND_IDS);
    for (const [id, bytes] of result.samples) expect(bytes).toEqual(sample(id));
    // Changing the file afterwards leaves the samples as they were read.
    dat.fill(0);
    expect(result.samples.get(404)).toEqual(sample(404));
  });

  it("names the first sample that is missing", () => {
    expect(readOriginalSounds(resourceFile(allSounds(407), DIRECTORY_ENTRIES))).toEqual({
      ok: false,
      reason: "missing",
      id: 407,
    });
    // A file whose directory ends before the sounds has none of them.
    expect(readOriginalSounds(resourceFile(new Map([[2, sample(400)]]), 8))).toEqual({
      ok: false,
      reason: "missing",
      id: 400,
    });
  });

  it("rejects a sample that ends past the file or is too short to play", () => {
    const dat = resourceFile(allSounds(), DIRECTORY_ENTRIES);
    expect(readOriginalSounds(dat.subarray(0, dat.length - 1))).toEqual({ ok: false, reason: "damaged", id: 414 });
    const short = new Map(allSounds()).set(410, new Uint8Array(16));
    expect(readOriginalSounds(resourceFile(short, DIRECTORY_ENTRIES))).toEqual({
      ok: false,
      reason: "damaged",
      id: 410,
    });
  });

  it("rejects a file that is not a resource file", () => {
    expect(readOriginalSounds(Uint8Array.of(1, 2))).toEqual({ ok: false, reason: "damaged", id: 400 });
  });
});
