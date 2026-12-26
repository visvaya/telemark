import { describe, expect, it } from "vitest";
import {
  parseChallenge,
  withAttemptDay,
  withChallengeForgotten,
  withKey,
  withoutChallengeDay,
  withoutPendingJump,
  withPendingJump,
  type ChallengeSave,
} from "./challenge-save";
import { emptySave, mergedSave, readableSave, saveTexts, withChallenge } from "./save-data";

const KEY = "k".repeat(43);
const ATTEMPT = "11111111-2222-4333-8444-555555555555";
const PENDING = { day: "2027-01-15", attempt: ATTEMPT, name: "Ola", inputs: "2:abc", revision: 1 };
const SAVED: ChallengeSave = { key: KEY, name: "Ola", days: ["2027-01-14", "2027-01-15"], pending: PENDING };

/** The device's part read back from the text it is stored as. */
const stored = (challenge: unknown) =>
  readableSave(saveTexts(emptySave()).save, null, JSON.stringify(challenge))?.challenge;

describe("what the device keeps of the challenge", () => {
  it("is read back as it was stored", () => {
    const save = withChallenge(emptySave(), () => SAVED);
    const texts = saveTexts(save);
    expect(readableSave(texts.save, null, texts.challenge)?.challenge).toEqual(SAVED);
  });

  it("is nothing in a new save and in one stored before the challenge", () => {
    expect(emptySave().challenge).toBeNull();
    expect(readableSave(JSON.stringify({ schemaVersion: 2, records: {} }))?.challenge).toBeNull();
  });

  it.each([
    ["no object", "yes"],
    ["no key", { ...SAVED, key: undefined }],
    ["a damaged key", { ...SAVED, key: "short" }],
  ])("is nothing when damaged: %s", (_name, value) => {
    expect(stored(value)).toBeNull();
  });

  it("drops the parts that are damaged and keeps the key", () => {
    expect(parseChallenge({ ...SAVED, name: 5, days: ["2027-01-14", "today", 3, "2027-01-14"] })).toMatchObject({
      key: KEY,
      name: "",
      days: ["2027-01-14"],
    });
    expect(parseChallenge({ ...SAVED, days: "all" })?.days).toEqual([]);
  });

  it.each([
    ["a day", { day: "soon" }],
    ["an attempt", { attempt: "one" }],
    ["a name", { name: "" }],
    ["inputs", { inputs: 7 }],
    ["a revision", { revision: "1" }],
  ])("drops a waiting jump without %s", (_name, damage) => {
    expect(parseChallenge({ ...SAVED, pending: { ...PENDING, ...damage } })?.pending).toBeNull();
  });

  it("makes a key once and keeps it", () => {
    const first = withKey(null, KEY);
    expect(first).toEqual({ key: KEY, name: "", days: [], pending: null });
    expect(withKey(first, "x".repeat(43))).toBe(first);
  });

  it("keeps the days with an attempt, the last 31 of them", () => {
    const days = Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, "0")}`);
    const full = { ...SAVED, days };
    expect(withAttemptDay(full, "2027-01-31")).toBe(full);
    expect(withAttemptDay(full, "2027-02-01").days).toEqual([...days.slice(1), "2027-02-01"]);
  });

  it("drops the waiting jump of the attempt named, and of no other", () => {
    expect(withoutPendingJump(SAVED, ATTEMPT).pending).toBeNull();
    expect(withoutPendingJump(SAVED, "another")).toBe(SAVED);
    expect(withPendingJump({ ...SAVED, pending: null }, PENDING).pending).toEqual(PENDING);
  });

  it("forgets the name and the waiting jump at once, and each day once it is deleted", () => {
    const forgotten = withChallengeForgotten(SAVED);
    expect(forgotten).toEqual({ ...SAVED, name: "", pending: null });
    expect(withoutChallengeDay(forgotten, "2027-01-14").days).toEqual(["2027-01-15"]);
  });

  it("survives a write by a window that has not heard of it", () => {
    const other = withChallenge(emptySave(), () => SAVED);
    expect(mergedSave(other, emptySave()).challenge).toEqual(SAVED);
  });

  it("leaves the save as it is when nothing of it changes", () => {
    const save = withChallenge(emptySave(), () => SAVED);
    expect(withChallenge(save, (challenge) => challenge)).toBe(save);
  });
});
