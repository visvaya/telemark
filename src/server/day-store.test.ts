import { describe, expect, it } from "vitest";

import { hillOfDay } from "../challenge/challenge-day";
import { CHALLENGE, CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { pilotJump } from "../challenge/test-support/pilot-jump";
import { encodeInputs } from "../storage/input-codec";
import { memoryDay, TEST_SEED } from "./test-support/memory-day";

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const day = memoryDay();
const NOON_MS = day.startMs + DAY_MS / 2;
const HILL_ID = hillOfDay(day.startMs).id;
const jumps = [1, 2, 3, 4].map((pilotSeed) => {
  const { inputs, logic } = pilotJump(HILL_ID, TEST_SEED, pilotSeed);
  return { inputs: encodeInputs(inputs), distanceM: logic.distanceM, points: logic.points, fell: logic.fallType !== 0 };
});
const jumpNumber = (i: number) => {
  const jump = jumps[i];
  if (jump === undefined) throw new Error(`no jump ${i}`);
  return jump;
};

/** A day in which players start and send jumps a minute apart. */
function openDay() {
  const { store, startMs, database } = memoryDay();
  const jump = (player: string, attempt: string, number: number, atMs = NOON_MS) => {
    const started = store.issue(player, attempt, CHALLENGE_REVISION, atMs);
    if (!started.ok) return started;
    return store.record(
      { player, attempt, name: `Name ${player}`, inputs: jumpNumber(number).inputs },
      atMs + MINUTE_MS,
    );
  };
  return { store, startMs, database, jump };
}

describe("a day of the challenge", () => {
  it("has jumps to test with that differ and reach a distance", () => {
    expect(new Set(jumps.map((jump) => jump.points)).size).toBe(jumps.length);
    expect(jumps.every((jump) => jump.distanceM > 0)).toBe(true);
  });

  it("gives every player the same conditions", () => {
    const { store } = openDay();
    const first = store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    expect(first).toEqual({ ok: true, started: { hillId: HILL_ID, seed: TEST_SEED, attemptsLeft: 3 } });
    expect(store.issue("b", "1", CHALLENGE_REVISION, NOON_MS + 1)).toEqual(first);
  });

  it("counts an attempt once its jumper is past the edge, and gives no more than the day's", () => {
    const { store } = openDay();
    for (let used = 1; used <= CHALLENGE.ATTEMPTS_PER_DAY; used++) {
      expect(store.issue("a", `${used}`, CHALLENGE_REVISION, NOON_MS)).toMatchObject({ ok: true });
      expect(store.table("a").attemptsLeft).toBe(CHALLENGE.ATTEMPTS_PER_DAY - used + 1);
      const left = { attemptsLeft: CHALLENGE.ATTEMPTS_PER_DAY - used };
      expect(store.use("a", `${used}`)).toEqual(left);
      expect(store.use("a", `${used}`)).toEqual(left);
    }
    expect(store.issue("a", "9", CHALLENGE_REVISION, NOON_MS)).toEqual({ ok: false, error: "noAttempts" });
    expect(store.table("b").attemptsLeft).toBe(CHALLENGE.ATTEMPTS_PER_DAY);
  });

  it("lets a jump left before the edge be started again at no cost, and closes the one before", () => {
    const { store, database } = openDay();
    for (let i = 1; i <= 20; i++) store.issue("a", `${i}`, CHALLENGE_REVISION, NOON_MS);
    expect(store.table("a").attemptsLeft).toBe(CHALLENGE.ATTEMPTS_PER_DAY);
    expect(database.prepare("SELECT attempt FROM attempts").all()).toEqual([{ attempt: "20" }]);
    const sent = { player: "a", name: "A", inputs: jumpNumber(0).inputs };
    expect(store.record({ ...sent, attempt: "19" }, NOON_MS + MINUTE_MS)).toMatchObject({ error: "unknownAttempt" });
    expect(store.record({ ...sent, attempt: "20" }, NOON_MS + MINUTE_MS)).toMatchObject({ ok: true });
  });

  it("fills the day with players, never with one player starting again", () => {
    const { store, startMs, database } = memoryDay();
    const rowCount = () => Number(database.prepare("SELECT MAX(id) AS n FROM attempts").get()?.["n"]);
    for (let i = 0; i < 5; i++) {
      store.issue("a", `a${i}`, 1, startMs);
      store.issue("b", `b${i}`, 1, startMs);
    }
    expect(rowCount()).toBe(2);
    database.exec(`WITH RECURSIVE n (i) AS (SELECT 3 UNION ALL SELECT i + 1 FROM n WHERE i < 30000)
      INSERT INTO attempts (id, player, attempt, revision, issued_ms) SELECT i, 'p' || i, 'x', 1, 0 FROM n`);
    expect(store.issue("c", "c0", 1, startMs)).toEqual({ ok: false, error: "dayFull" });
    expect(store.issue("a", "a9", 1, startMs)).toMatchObject({ ok: true });
  });

  it("counts a jump that is sent, also when its use was never told", () => {
    const { store, jump } = openDay();
    jump("a", "1", 0);
    expect(store.table("a").attemptsLeft).toBe(2);
  });

  it("starts no attempt after the day", () => {
    const { store, startMs } = openDay();
    expect(store.issue("a", "1", CHALLENGE_REVISION, startMs + DAY_MS)).toEqual({ ok: false, error: "dayOver" });
  });

  it("computes the jump itself, to the result the game showed", () => {
    const { distanceM, points, fell } = jumpNumber(0);
    const outcome = openDay().jump("a", "1", 0);
    expect(outcome).toMatchObject({ ok: true, result: { fell, place: 1, attemptsLeft: 2 } });
    if (!("result" in outcome)) throw new Error("the jump was refused");
    expect(outcome.result.distanceM).toBeCloseTo(distanceM, 3);
    expect(outcome.result.points).toBeCloseTo(points, 3);
  });

  it("answers the same when the same jump is sent again, and takes no other in its place", () => {
    const { store, jump } = openDay();
    const first = jump("a", "1", 0);
    const again = { player: "a", attempt: "1", name: "A", inputs: jumpNumber(0).inputs };
    expect(store.record(again, NOON_MS + 5 * MINUTE_MS)).toEqual(first);
    expect(store.record({ ...again, inputs: jumpNumber(1).inputs }, NOON_MS + 5 * MINUTE_MS)).toEqual({
      ok: false,
      error: "alreadySent",
    });
  });

  it("refuses a jump of an attempt that was not started, or by another player", () => {
    const { store } = openDay();
    const sent = { player: "a", attempt: "1", name: "A", inputs: jumpNumber(0).inputs };
    expect(store.record(sent, NOON_MS)).toEqual({ ok: false, error: "unknownAttempt" });
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    expect(store.record({ ...sent, player: "b" }, NOON_MS + MINUTE_MS)).toEqual({ ok: false, error: "unknownAttempt" });
  });

  it("refuses a jump sent sooner than it lasts, or too late", () => {
    const { store } = openDay();
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    const sent = { player: "a", attempt: "1", name: "A", inputs: jumpNumber(0).inputs };
    expect(store.record(sent, NOON_MS + 1000)).toEqual({ ok: false, error: "tooFast" });
    expect(store.record(sent, NOON_MS + CHALLENGE.ATTEMPT_LIFETIME_MS + 1)).toEqual({ ok: false, error: "expired" });
    expect(store.record(sent, NOON_MS + MINUTE_MS)).toMatchObject({ ok: true });
  });

  it("takes a jump started before midnight and sent after it", () => {
    const { startMs, jump, store } = openDay();
    expect(jump("a", "1", 0, startMs + DAY_MS - 1000)).toMatchObject({ ok: true });
    expect(store.table("a").rows).toHaveLength(1);
  });

  it("puts each player's best jump in the table, the best first", () => {
    const { store, jump } = openDay();
    const byPoints = [0, 1, 2, 3].toSorted((a, b) => jumpNumber(b).points - jumpNumber(a).points);
    const [best = 0, second = 0, third = 0, worst = 0] = byPoints;
    jump("a", "1", second);
    jump("a", "2", worst);
    jump("b", "1", best);
    jump("c", "1", third);
    const { rows, playerCount } = store.table("a");
    expect(rows.map(({ name, place, own }) => [name, place, own])).toEqual([
      ["Name b", 1, false],
      ["Name a", 2, true],
      ["Name c", 3, false],
    ]);
    expect(rows[1]?.points).toBeCloseTo(jumpNumber(second).points, 3);
    expect(playerCount).toBe(3);
  });

  it("gives players equal on points one place, the earlier first", () => {
    const { store, jump } = openDay();
    jump("late", "1", 0, NOON_MS + MINUTE_MS);
    jump("early", "1", 0, NOON_MS);
    expect(store.table(null).rows.map(({ name, place }) => [name, place])).toEqual([
      ["Name early", 1],
      ["Name late", 1],
    ]);
  });

  it("shows the player's own row also below the rows sent", () => {
    const { store, jump, database } = openDay();
    jump("last", "1", 0);
    database.exec(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 150)
       INSERT INTO attempts (player, attempt, revision, issued_ms, sent_ms, name, inputs, distance_cm, points_hundredths, fell)
       SELECT 'p' || i, '1', 1, 0, i, 'P', '', 30000, 90000 + i, 0 FROM n`,
    );
    jump("last", "2", 1);
    const { rows, playerCount } = store.table("last");
    expect(playerCount).toBe(151);
    expect(rows).toHaveLength(CHALLENGE.TABLE_ROW_COUNT + 1);
    expect(rows.at(-1)).toMatchObject({ own: true, place: 151 });
    expect(store.table(null).rows).toHaveLength(CHALLENGE.TABLE_ROW_COUNT);
  });

  it("never tells a player's key hash or the seed in the table", () => {
    const { store, jump } = openDay();
    jump("secret-player", "1", 0);
    const text = JSON.stringify(store.table("other")).replace("Name secret-player", "");
    expect(text).not.toContain("secret-player");
    expect(text).not.toContain(String(TEST_SEED));
  });

  it("gives a replay only when no attempt of the day can be sent any more", () => {
    const { store, startMs, jump } = openDay();
    jump("a", "1", 0);
    const id = store.table("a").rows[0]?.id ?? 0;
    const openFromMs = startMs + DAY_MS + CHALLENGE.ATTEMPT_LIFETIME_MS;
    expect(store.replay(id, openFromMs - 1)).toBeNull();
    expect(store.replay(id, openFromMs)).toEqual({
      hillId: HILL_ID,
      seed: TEST_SEED,
      inputs: jumpNumber(0).inputs,
      revision: CHALLENGE_REVISION,
      name: "Name a",
    });
    expect(store.replay(id + 1, openFromMs)).toBeNull();
  });

  it("shows a player under the last name given", () => {
    const { store, jump } = openDay();
    jump("a", "1", 0);
    store.issue("a", "2", CHALLENGE_REVISION, NOON_MS);
    store.record({ player: "a", attempt: "2", name: "New", inputs: jumpNumber(1).inputs }, NOON_MS + MINUTE_MS);
    expect(store.table("a").rows.map((row) => row.name)).toEqual(["New"]);
  });

  it("forgets a player's jumps, and during the day gives no attempts back", () => {
    const { store, startMs, jump, database } = openDay();
    jump("a", "1", 0);
    jump("b", "1", 1);
    store.forget("a", NOON_MS);
    expect(store.table("a")).toMatchObject({ playerCount: 1, attemptsLeft: 2 });
    expect(database.prepare("SELECT name, inputs FROM attempts WHERE player = 'a'").all()).toEqual([
      { name: null, inputs: null },
    ]);
    store.forget("b", startMs + 2 * DAY_MS);
    expect(database.prepare("SELECT id FROM attempts WHERE player = 'b'").all()).toEqual([]);
  });

  it("stores nothing when only looked at", () => {
    const { store, startMs, database } = openDay();
    expect(store.table(null)).toMatchObject({ rows: [], hillId: HILL_ID });
    expect(store.replay(1, startMs + 3 * DAY_MS)).toBeNull();
    store.forget("a", NOON_MS);
    expect(database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
  });
});
