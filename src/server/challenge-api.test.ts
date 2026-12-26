import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { dayAt, dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE, CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import { encodeInputs } from "../storage/input-codec";
import { memoryApi } from "./test-support/memory-api";
import { TEST_DAY, TEST_SEED } from "./test-support/memory-day";

const DAY_MS = 86_400_000;
const START_MS = dayStartMs(TEST_DAY) ?? 0;
const NOON_MS = START_MS + DAY_MS / 2;
const ALA = "A".repeat(43);
const OLA = "o-_".padEnd(43, "x");
const attemptId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Ala's first attempt, started at noon and sent a minute later; the inputs fit the hill the server names. */
async function afterOneJump() {
  const api = memoryApi(NOON_MS);
  const started = await api.start(ALA, TEST_DAY, attemptId(1));
  const { inputs, logic } = pilotJump(String(field(started.body, "hillId")), TEST_SEED, 1);
  const jump = {
    day: TEST_DAY,
    attempt: attemptId(1),
    name: "Ala",
    inputs: encodeInputs(inputs),
    revision: CHALLENGE_REVISION,
  };
  api.state.nowMs += 60_000;
  const sent = await api.post("jump", ALA, jump);
  return { api, started, jump, sent, logic };
}

describe("the challenge's API", () => {
  it("starts an attempt, computes the jump and shows it in the table", async () => {
    const { api, started, sent, logic } = await afterOneJump();
    expect(started).toMatchObject({ status: 200, body: { seed: TEST_SEED, attemptsLeft: 3 } });
    expect(sent).toMatchObject({ status: 200, body: { place: 1, attemptsLeft: 2, fell: false } });
    const table = await api.get("today", OLA);
    expect(table.status).toBe(200);
    expect(table.body).toMatchObject({
      day: TEST_DAY,
      firstDay: "2026-12-16",
      playerCount: 1,
      attemptsLeft: 3,
      rows: [{ name: "Ala" }],
    });
    expect(field(sent.body, "points")).toBeCloseTo(logic.points, 3);
    expect((await api.get("today", ALA)).body).toMatchObject({ rows: [{ own: true }], attemptsLeft: 2 });
  });

  it("counts an attempt when told that the jumper is past the edge", async () => {
    const api = memoryApi(NOON_MS);
    await api.start(ALA, TEST_DAY, attemptId(1));
    const used = await api.post("use", ALA, { day: TEST_DAY, attempt: attemptId(1) });
    expect(used).toMatchObject({ status: 200, body: { attemptsLeft: 2 } });
  });

  it("lets nothing be cached and lets no other site read an answer", async () => {
    const { headers } = await memoryApi(NOON_MS).get("today");
    expect(headers.get("Cache-Control")).toBe("no-store");
    expect(headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
  });

  it("hands the store a hash of the player's key, never the key", async () => {
    const { api } = await afterOneJump();
    expect([...api.players]).toEqual([createHash("sha256").update(ALA).digest("hex")]);
  });

  it.each([
    ["no key", null],
    ["a short key", "A".repeat(42)],
    ["a key with other characters", `${"A".repeat(42)}!`],
  ])("refuses to start an attempt with %s", async (_what, key) => {
    const api = memoryApi(NOON_MS);
    const body = { day: TEST_DAY, attempt: attemptId(1), revision: CHALLENGE_REVISION };
    expect(await api.post("attempt", key, body)).toMatchObject({ status: 401, body: { error: "noKey" } });
    expect(api.asked).toEqual([]);
  });

  it("refuses a game of another revision and one that still shows yesterday", async () => {
    const api = memoryApi(NOON_MS);
    const body = { day: TEST_DAY, attempt: attemptId(1), revision: CHALLENGE_REVISION };
    expect(await api.post("attempt", ALA, { ...body, revision: CHALLENGE_REVISION + 1 })).toMatchObject({
      status: 409,
      body: { error: "otherRevision" },
    });
    expect(await api.post("attempt", ALA, { ...body, day: dayAt(START_MS - 1) })).toMatchObject({
      status: 409,
      body: { error: "dayOver" },
    });
    expect(api.asked).toEqual([]);
  });

  it.each([
    ["text that is not JSON", "{"],
    ["an array", []],
    ["nothing in it", {}],
    ["another kind of attempt id", { day: TEST_DAY, attempt: "1", revision: CHALLENGE_REVISION }],
  ])("refuses a start with %s", async (_what, body) => {
    expect(await memoryApi(NOON_MS).post("attempt", ALA, body)).toMatchObject({ status: 400 });
  });

  it("refuses a body that is not declared as JSON", async () => {
    const init = { method: "POST", headers: { Authorization: `Bearer ${ALA}` }, body: "{}" };
    expect(await memoryApi(NOON_MS).send("/api/challenge/attempt", init)).toMatchObject({ status: 400 });
  });

  it("reads no more of a body than the longest jump takes", async () => {
    const body = JSON.stringify({ inputs: "x".repeat(MAX_INPUTS_CHARS + 2000) });
    expect(await memoryApi(NOON_MS).post("jump", ALA, body)).toMatchObject({ status: 413 });
  });

  it.each([
    ["input that is not one", { inputs: "2:!" }, 422],
    ["input that ends before the jump", { inputs: encodeInputs([]) }, 422],
    ["input that is not text", { inputs: 5 }, 400],
    ["no name", { name: "   " }, 400],
    ["a vulgar name", { name: "kurwa 1" }, 422],
    ["a day long gone", { day: "2020-01-01" }, 404],
    ["a day that is not one", { day: "2027-02-30" }, 404],
  ])("refuses a jump with %s", async (_what, change, status) => {
    const { api, jump } = await afterOneJump();
    await api.start(ALA, TEST_DAY, attemptId(2));
    api.state.nowMs += 60_000;
    expect(await api.post("jump", ALA, { ...jump, attempt: attemptId(2), ...change })).toMatchObject({ status });
  });

  it("keeps of a name only what the game draws, cut to its length", async () => {
    const { api, jump } = await afterOneJump();
    await api.start(ALA, TEST_DAY, attemptId(2));
    api.state.nowMs += 60_000;
    await api.post("jump", ALA, { ...jump, attempt: attemptId(2), name: `  \u0000${"Żółw ".repeat(9)}` });
    expect((await api.get("today")).body).toMatchObject({ rows: [{ name: "Żółw Żółw Żółw Ż" }] });
  });

  it("renames a player in today's table", async () => {
    const { api } = await afterOneJump();
    expect(await api.post("name", ALA, { day: TEST_DAY, name: " Ela " })).toMatchObject({ status: 200 });
    expect((await api.get("today")).body).toMatchObject({ rows: [{ name: "Ela" }] });
    expect(await api.post("name", OLA, { day: TEST_DAY, name: "Ola" })).toMatchObject({ status: 404 });
  });

  it.each([
    ["no name", { name: "   " }, 400],
    ["a vulgar name", { name: "kurwa 1" }, 422],
    ["a day that is over", { day: dayAt(START_MS - 1) }, 409],
    ["a day that is not text", { day: 5 }, 409],
  ])("renames nobody with %s", async (_what, change, status) => {
    const { api } = await afterOneJump();
    expect(await api.post("name", ALA, { day: TEST_DAY, name: "Ela", ...change })).toMatchObject({ status });
    expect((await api.get("today")).body).toMatchObject({ rows: [{ name: "Ala" }] });
  });

  it("gives a replay after the day, and none during it", async () => {
    const { api, jump } = await afterOneJump();
    // The first jump kept in a day.
    const path = `${TEST_DAY}/replay/1`;
    expect(await api.get(path)).toMatchObject({ status: 404 });
    api.state.nowMs = START_MS + DAY_MS + CHALLENGE.ATTEMPT_LIFETIME_MS;
    expect(await api.get(path)).toMatchObject({ status: 200, body: { inputs: jump.inputs, seed: TEST_SEED } });
  });

  it("forgets a player on the day asked for, and asks no day that cannot hold them", async () => {
    const { api } = await afterOneJump();
    api.asked.length = 0;
    expect(await api.post("forget", ALA, { day: "2020-01-01" })).toMatchObject({ status: 200 });
    expect(await api.post("forget", ALA, { day: 5 })).toMatchObject({ status: 400 });
    expect(api.asked).toEqual([]);
    expect(await api.post("forget", ALA, { day: TEST_DAY })).toMatchObject({ status: 200 });
    expect(api.asked).toEqual([TEST_DAY]);
    expect((await api.get("today")).body).toMatchObject({ rows: [] });
  });

  it.each(["", "tomorrow", dayAt(START_MS + DAY_MS), dayAt(START_MS - 40 * DAY_MS), `${TEST_DAY}/x/1`])(
    "has nothing at “%s”",
    async (path) => {
      expect(await memoryApi(NOON_MS).get(path)).toMatchObject({ status: 404 });
    },
  );

  it("leaves other addresses to the rest of the site", async () => {
    expect(await memoryApi(NOON_MS).send("/api/challenges")).toMatchObject({ status: 0 });
  });

  it("answers an address that asks too often with nothing but that", async () => {
    const api = memoryApi(NOON_MS);
    api.state.refused.add("ask");
    expect(await api.get("today")).toMatchObject({ status: 429, body: { error: "tooMany" } });
    expect(api.asked).toEqual([]);
  });

  it("limits the changes of a name together with the starts", async () => {
    const { api } = await afterOneJump();
    api.state.refused.add("start");
    expect(await api.post("name", ALA, { day: TEST_DAY, name: "Ela" })).toMatchObject({ status: 429 });
  });

  it("limits the starts of attempts on their own", async () => {
    const api = memoryApi(NOON_MS);
    api.state.refused.add("start");
    expect(await api.start(ALA, TEST_DAY, attemptId(1))).toMatchObject({ status: 429, body: { error: "tooMany" } });
    expect(api.asked).toEqual([]);
    expect(await api.get("today")).toMatchObject({ status: 200 });
  });

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
    ["2001:db8:1:2::6", "2001:db8:1:2"],
    ["2001:db8::6", "2001:db8:0:0"],
    ["2001:db8::4:5:6:7:8", "2001:db8:0:4"],
    ["::1", "0:0:0:0"],
  ])("counts the requests of %s under %s: a home has a whole IPv6 network", async (address, network) => {
    const api = memoryApi(NOON_MS);
    await api.send("/api/challenge/today", { headers: { "CF-Connecting-IP": address } });
    expect(api.limited).toEqual([`ask ${network}`]);
  });
});
