import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hillGoldenFiles } from "../sim/test-support/golden-files";
import { ORIGINAL_SAMPLE_LENGTHS } from "../audio/test-support/original-sample-lengths";
import { readOriginalSounds } from "./dsj-sounds";

const golden = hillGoldenFiles();
const datPath = golden.dat;

describe.skipIf(!golden.requested)("sounds read from the original data file", () => {
  it.skipIf(datPath === undefined)("reads all 15 samples at their lengths", () => {
    const result = readOriginalSounds(new Uint8Array(readFileSync(datPath ?? "")));
    if (!result.ok) throw new Error(`not read: ${result.reason} ${result.id}`);
    const lengths = Object.fromEntries([...result.samples].map(([id, bytes]) => [id, bytes.length]));
    expect(lengths).toEqual(ORIGINAL_SAMPLE_LENGTHS);
  });
});
