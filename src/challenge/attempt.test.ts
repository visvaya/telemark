import { describe, expect, it } from "vitest";
import { lastStartMs, startAttempt, NO_ATTEMPT, type AttemptMemory } from "./attempt";
import type { Answer } from "./challenge-client";
import { dayStartMs } from "./challenge-day";
import { CHALLENGE } from "./challenge-rules";
import type { StartedAttempt } from "./protocol";

const DAY = "2027-01-15";
const NOON_MS = (dayStartMs(DAY) ?? 0) + 12 * 3_600_000;
const STARTED: StartedAttempt = { hillId: "own-15", seed: 77, attemptsLeft: 3 };

const MINUTE_MS = 60_000;

type Scripted = Answer<StartedAttempt>;
const ok: Scripted = { ok: true, value: STARTED };
const refused = (error: "offline" | "tooMany" | "failed" | "noAttempts"): Scripted => ({
  ok: false,
  error,
});

/** A game that asks for attempts: the clock, the ids it makes and the answers the server gives, in turn. */
function game(...answers: Scripted[]) {
  const asked: string[] = [];
  let memory: AttemptMemory = NO_ATTEMPT;
  let ids = 0;
  const clock = { nowMs: NOON_MS };
  const start = async (day = DAY) =>
    startAttempt(day, {
      nowMs: () => clock.nowMs,
      newId: () => `id-${++ids}`,
      memory: () => memory,
      remember: (next) => {
        memory = next;
      },
      request: async ({ attempt }) => {
        asked.push(attempt);
        const answer = answers.shift();
        if (answer === undefined) throw new Error("asked more often than scripted");
        return Promise.resolve(answer);
      },
    });
  return { start, asked, clock, memory: () => memory };
}

describe("starting an attempt", () => {
  it("asks for a new id and keeps the conditions as the open attempt", async () => {
    const t = game(ok);
    expect(await t.start()).toEqual({ ok: true, value: { ...STARTED, day: DAY, id: "id-1", askedAtMs: NOON_MS } });
    expect(t.memory().open?.id).toBe("id-1");
  });

  it.each(["offline", "tooMany", "failed"] as const)("asks again with the same id after %s", async (error) => {
    const t = game(refused(error), refused(error), ok);
    expect(await t.start()).toEqual({ ok: false, error });
    await t.start();
    expect((await t.start()).ok).toBe(true);
    expect(t.asked).toEqual(["id-1", "id-1", "id-1"]);
  });

  it("takes the open attempt again without asking, for 5 minutes", async () => {
    const t = game(ok, ok);
    await t.start();
    t.clock.nowMs += CHALLENGE.ATTEMPT_REUSE_MS - 1;
    expect((await t.start()).ok).toBe(true);
    expect(t.asked).toEqual(["id-1"]);
    t.clock.nowMs += 1;
    await t.start();
    expect(t.asked).toEqual(["id-1", "id-2"]);
  });

  it("takes the open attempt again on a device with another date than the server", async () => {
    const t = game(ok);
    await t.start("2027-01-16");
    expect((await t.start("2027-01-16")).ok).toBe(true);
    expect(t.asked).toEqual(["id-1"]);
  });

  it("asks again when the day of the open attempt is over", async () => {
    const t = game(ok, ok);
    t.clock.nowMs = (dayStartMs("2027-01-16") ?? 0) - 1000;
    await t.start();
    t.clock.nowMs += 2000;
    await t.start("2027-01-16");
    expect(t.asked).toEqual(["id-1", "id-2"]);
  });

  it("asks with a new id once the unanswered one is too old, so that one request is enough", async () => {
    const t = game(refused("offline"), ok);
    await t.start();
    t.clock.nowMs += CHALLENGE.ATTEMPT_REUSE_MS;
    const started = await t.start();
    expect(started).toMatchObject({ ok: true, value: { id: "id-2" } });
    expect(t.asked).toEqual(["id-1", "id-2"]);
  });

  it("gives a refusal back and forgets the id", async () => {
    const t = game(refused("noAttempts"), ok);
    expect(await t.start()).toEqual({ ok: false, error: "noAttempts" });
    await t.start();
    expect(t.asked).toEqual(["id-1", "id-2"]);
  });
});

describe("the last moment to leave the gate", () => {
  it("leaves room in the attempt's lifetime for a whole jump and its sending", () => {
    expect(lastStartMs(NOON_MS)).toBe(NOON_MS + CHALLENGE.ATTEMPT_LIFETIME_MS - 2 * MINUTE_MS);
  });
});
