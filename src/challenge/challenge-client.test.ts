import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryApi } from "../server/test-support/memory-api";
import { TEST_DAY, TEST_SEED } from "../server/test-support/memory-day";
import { encodeInputs } from "../storage/input-codec";
import {
  changeName,
  fetchDay,
  fetchReplay,
  forgetDay,
  playerKeyFrom,
  reportUse,
  requestAttempt,
  sendJump,
  type Send,
} from "./challenge-client";
import { dayStartMs } from "./challenge-day";
import { CHALLENGE_REVISION } from "./challenge-rules";
import { isPlayerKey } from "./protocol";
import { pilotJump } from "./test-support/pilot-jump";

const START_MS = dayStartMs(TEST_DAY) ?? 0;
const KEY = playerKeyFrom(new Uint8Array(32).fill(7));
const ATTEMPT = "11111111-2222-4333-8444-555555555555";

/** The requests of the client answered by the server's rules over days kept in memory. */
function served() {
  const api = memoryApi(START_MS + 1000);
  const sent: { url: string; init: RequestInit }[] = [];
  const send: Send = async (url, init) => {
    sent.push({ url, init });
    const { status, body } = await api.send(url, init);
    return Response.json(body, { status });
  };
  return { api, send, sent };
}

const answering =
  (body: string, status = 200): Send =>
  async () =>
    Promise.resolve(new Response(body, { status }));

const failing: Send = async () => Promise.reject(new TypeError("no network"));

/** A network that never answers; only giving up ends the request. */
const silent: Send = async (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

describe("the requests of the challenge", () => {
  it("carry a jump from the start of an attempt to the table and its replay", async () => {
    const { api, send } = served();
    const empty = await fetchDay(send, "today", null);
    expect(empty).toMatchObject({ ok: true, value: { day: TEST_DAY, rows: [], attemptsLeft: 3 } });

    const started = await requestAttempt(send, KEY, { day: TEST_DAY, attempt: ATTEMPT });
    expect(started).toMatchObject({ ok: true, value: { seed: TEST_SEED, attemptsLeft: 3 } });
    if (!started.ok) return;
    expect(await reportUse(send, KEY, { day: TEST_DAY, attempt: ATTEMPT })).toEqual({
      ok: true,
      value: { attemptsLeft: 2 },
    });

    const jump = pilotJump(started.value.hillId, started.value.seed, 1);
    const inputs = encodeInputs(jump.inputs);
    api.state.nowMs += 60_000;
    const pending = { day: TEST_DAY, attempt: ATTEMPT, name: "Ola", inputs, revision: CHALLENGE_REVISION };
    const result = await sendJump(send, KEY, pending);
    // The server keeps a distance in centimetres.
    const distanceM = Math.round(jump.logic.distanceM * 100) / 100;
    expect(result).toMatchObject({ ok: true, value: { distanceM, attemptsLeft: 2 } });

    const table = await fetchDay(send, TEST_DAY, KEY);
    expect(table).toMatchObject({ ok: true, value: { playerCount: 1, rows: [{ name: "Ola", own: true }] } });
    if (!table.ok) return;

    api.state.nowMs = table.value.replaysFromMs;
    const replay = await fetchReplay(send, TEST_DAY, table.value.rows[0]?.id ?? 0);
    expect(replay).toMatchObject({ ok: true, value: { inputs, name: "Ola", revision: CHALLENGE_REVISION } });
  });

  it("give the key in the Authorization header alone", async () => {
    const { send, sent } = served();
    await fetchDay(send, "today", KEY);
    await requestAttempt(send, KEY, { day: TEST_DAY, attempt: ATTEMPT });
    await reportUse(send, KEY, { day: TEST_DAY, attempt: ATTEMPT });
    expect(sent).toHaveLength(3);
    for (const { url, init } of sent) {
      expect(url).not.toContain(KEY);
      expect(init.body ?? "").not.toContain(KEY);
      expect(new Headers(init.headers).get("Authorization")).toBe(`Bearer ${KEY}`);
    }
  });

  it("change the name on one day", async () => {
    const sent: unknown[] = [];
    const send: Send = async (url, init) => {
      sent.push({ url, body: init.body });
      return Promise.resolve(Response.json({}));
    };
    expect(await changeName(send, KEY, TEST_DAY, "Ela")).toEqual({ ok: true, value: null });
    expect(sent).toEqual([{ url: "/api/challenge/name", body: JSON.stringify({ day: TEST_DAY, name: "Ela" }) }]);
    // Nobody in the table has this key.
    expect(await changeName(served().send, KEY, TEST_DAY, "Ela")).toEqual({ ok: false, error: "notFound" });
  });

  it("forget one day at a time", async () => {
    const sent: unknown[] = [];
    const send: Send = async (url, init) => {
      sent.push({ url, body: init.body });
      return Promise.resolve(Response.json({}));
    };
    expect(await forgetDay(send, KEY, TEST_DAY)).toEqual({ ok: true, value: null });
    expect(sent).toEqual([{ url: "/api/challenge/forget", body: JSON.stringify({ day: TEST_DAY }) }]);
  });

  it("pass on why the server refused", async () => {
    const { send } = served();
    expect(await requestAttempt(send, KEY, { day: "2027-01-14", attempt: ATTEMPT })).toEqual({
      ok: false,
      error: "dayOver",
    });
  });
});

describe("an answer the game cannot use", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const table = {
    day: TEST_DAY,
    endsAtMs: 1,
    replaysFromMs: 2,
    hillId: "own-15",
    attemptsLeft: 3,
    playerCount: 0,
    rows: [],
  };
  const row = { id: 1, place: 1, name: "Ola", distanceM: 10, points: 5, fell: false, own: false };

  it.each([
    ["a page instead of JSON", "<!doctype html>", 200],
    ["an error the game does not know", JSON.stringify({ error: "teapot" }), 418],
    ["a refusal without a word", "{}", 500],
    ["a table without its hill", JSON.stringify({ ...table, hillId: undefined }), 200],
    ["a row with no distance", JSON.stringify({ ...table, rows: [{ ...row, distanceM: "far" }] }), 200],
    ["rows that are no list", JSON.stringify({ ...table, rows: {} }), 200],
  ])("counts as no network: %s", async (_name, body, status) => {
    expect(await fetchDay(answering(body, status), "today", null)).toEqual({ ok: false, error: "offline" });
  });

  /** Every request with an answer that has all its parts. */
  const attempt = { day: TEST_DAY, attempt: ATTEMPT };
  const requests: [string, Record<string, unknown>, (send: Send) => Promise<unknown>][] = [
    ["a start", { hillId: "own-15", seed: 7, attemptsLeft: 3 }, async (send) => requestAttempt(send, KEY, attempt)],
    ["a use", { attemptsLeft: 2 }, async (send) => reportUse(send, KEY, attempt)],
    [
      "a result",
      { distanceM: 10, points: 5, fell: false, place: null, attemptsLeft: 2 },
      async (send) => sendJump(send, KEY, { ...attempt, name: "Ola", inputs: "", revision: CHALLENGE_REVISION }),
    ],
    [
      "a replay",
      { hillId: "own-15", seed: 7, inputs: "", revision: CHALLENGE_REVISION, name: "Ola" },
      async (send) => fetchReplay(send, TEST_DAY, 1),
    ],
  ];

  it.each(requests)("%s counts as no network when any part of it is missing", async (_name, whole, request) => {
    expect(await request(answering(JSON.stringify(whole)))).toEqual({ ok: true, value: whole });
    for (const part of Object.keys(whole)) {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time
      const answer = await request(answering(JSON.stringify({ ...whole, [part]: undefined })));
      expect({ part, answer }).toEqual({ part, answer: { ok: false, error: "offline" } });
    }
  });

  it.each(Object.keys(table))("a table counts as no network when it lacks its %s", async (part) => {
    const answer = await fetchDay(answering(JSON.stringify({ ...table, [part]: undefined })), "today", null);
    expect(answer).toEqual({ ok: false, error: "offline" });
  });

  const withRow = (only: object) => answering(JSON.stringify({ ...table, rows: [only] }));

  it.each(Object.keys(row))("a table counts as no network when a row lacks its %s", async (part) => {
    expect((await fetchDay(withRow(row), "today", null)).ok).toBe(true);
    const answer = await fetchDay(withRow({ ...row, [part]: undefined }), "today", null);
    expect(answer).toEqual({ ok: false, error: "offline" });
  });

  it("does not take results for deleted when the server refused", async () => {
    const send = answering(JSON.stringify({ error: "tooMany" }), 429);
    expect(await forgetDay(send, KEY, TEST_DAY)).toEqual({ ok: false, error: "tooMany" });
  });

  it("takes the table when every part of it is there", async () => {
    // A row without a tag, and a table without its first day, are of a server of an older release.
    const tagged = { ...row, id: 2, tag: "4F2" };
    const answer = await fetchDay(withRow(row), "today", null);
    expect(answer).toEqual({ ok: true, value: { ...table, firstDay: TEST_DAY, rows: [{ ...row, tag: null }] } });
    const whole = { ...table, firstDay: "2027-01-01", rows: [tagged] };
    expect(await fetchDay(answering(JSON.stringify(whole)), "today", null)).toEqual({ ok: true, value: whole });
  });

  it("counts as no network when the request fails", async () => {
    expect(await fetchDay(failing, "today", null)).toEqual({ ok: false, error: "offline" });
  });

  it("gives up after 10 seconds", async () => {
    vi.useFakeTimers();
    let answer: unknown;
    void fetchDay(silent, "today", null).then((value) => {
      answer = value;
    });
    await vi.advanceTimersByTimeAsync(9999);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toEqual({ ok: false, error: "offline" });
  });
});

describe("the player's key", () => {
  it("is 32 bytes as base64url", () => {
    const key = playerKeyFrom(Uint8Array.from({ length: 32 }, (_, i) => 255 - i));
    expect(isPlayerKey(key)).toBe(true);
    expect(key).not.toMatch(/[+/=]/);
  });
});
