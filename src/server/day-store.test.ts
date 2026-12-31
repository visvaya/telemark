import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { hillOfDay } from "../challenge/challenge-day";
import { CHALLENGE, CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { pilotJump } from "../challenge/test-support/pilot-jump";
import { encodeInputs } from "../storage/input-codec";
import { ATTEMPT_LEFTOVER_ROWS, ATTEMPT_ROWS, MAX_ATTEMPTS_PER_DAY } from "./day-store";
import { putJump, type Sql } from "./day-table";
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

const GOOD_JUMP = { name: "P", distanceCm: 30_000, fell: false, sentMs: NOON_MS };

/** A day in which players start and send jumps a minute apart. */
function openDay() {
  const { store, startMs, database, statements } = memoryDay();
  const jump = (player: string, attempt: string, number: number, atMs = NOON_MS) => {
    const started = store.issue(player, attempt, CHALLENGE_REVISION, atMs);
    if (!started.ok) return started;
    return store.record(
      { player, attempt, name: `Name ${player}`, inputs: jumpNumber(number).inputs },
      atMs + MINUTE_MS,
    );
  };
  return { store, startMs, database, statements, jump };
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
      const left = { ok: true, attemptsLeft: CHALLENGE.ATTEMPTS_PER_DAY - used };
      expect(store.use("a", `${used}`, NOON_MS)).toEqual(left);
      expect(store.use("a", `${used}`, NOON_MS)).toEqual(left);
    }
    expect(store.issue("a", "9", CHALLENGE_REVISION, NOON_MS)).toEqual({ ok: false, error: "noAttempts" });
    expect(store.table("b").attemptsLeft).toBe(CHALLENGE.ATTEMPTS_PER_DAY);
  });

  it("counts no attempt it does not know", () => {
    const { store } = openDay();
    expect(store.use("a", "1", NOON_MS)).toEqual({ ok: false, error: "unknownAttempt" });
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    expect(store.use("b", "1", NOON_MS)).toEqual({ ok: false, error: "unknownAttempt" });
  });

  it("answers a start told twice the same and starts the attempt anew only when it has grown old", () => {
    const { store, database } = openDay();
    const issuedMs = () => database.prepare("SELECT issued_ms FROM attempts").all();
    const first = store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    expect(store.issue("a", "1", CHALLENGE_REVISION, NOON_MS + MINUTE_MS)).toEqual(first);
    expect(issuedMs()).toEqual([{ issued_ms: NOON_MS }]);
    const lateMs = NOON_MS + CHALLENGE.ATTEMPT_REUSE_MS + 1;
    expect(store.issue("a", "1", CHALLENGE_REVISION, lateMs)).toEqual(first);
    expect(issuedMs()).toEqual([{ issued_ms: lateMs }]);
  });

  it("does not count an attempt too old to take the jump, unless it counts already", () => {
    const { store } = openDay();
    const lateMs = NOON_MS + CHALLENGE.ATTEMPT_LIFETIME_MS + 1;
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    expect(store.use("a", "1", lateMs)).toEqual({ ok: false, error: "expired" });
    expect(store.table("a").attemptsLeft).toBe(CHALLENGE.ATTEMPTS_PER_DAY);
    store.use("a", "1", NOON_MS);
    expect(store.use("a", "1", lateMs)).toEqual({ ok: true, attemptsLeft: CHALLENGE.ATTEMPTS_PER_DAY - 1 });
  });

  it("starts no attempt again once it is used", () => {
    const { store } = openDay();
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    store.use("a", "1", NOON_MS);
    expect(store.issue("a", "1", CHALLENGE_REVISION, NOON_MS)).toEqual({ ok: false, error: "alreadySent" });
    expect(store.table("a").attemptsLeft).toBe(CHALLENGE.ATTEMPTS_PER_DAY - 1);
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
    database.exec(`WITH RECURSIVE n (i) AS (SELECT 3 UNION ALL SELECT i + 1 FROM n WHERE i < ${MAX_ATTEMPTS_PER_DAY})
      INSERT INTO attempts (id, player, attempt, revision, issued_ms) SELECT i, 'p' || i, 'x', 1, 0 FROM n`);
    expect(store.issue("c", "c0", 1, startMs)).toEqual({ ok: false, error: "dayFull" });
    expect(store.issue("a", "a9", 1, startMs)).toMatchObject({ ok: true });
  });

  // The nominal rate in one location of the host, which counts approximately and in each location on its own.
  it("keeps room in a day for others when one network starts attempts all day long", () => {
    const configuration = readFileSync("deploy/wrangler.jsonc", "utf8");
    const limit = /"START_LIMIT".*"limit": (\d+), "period": 60 /.exec(configuration)?.[1];
    const startsPerDay = Number(limit) * (DAY_MS / MINUTE_MS);
    expect(startsPerDay).toBeGreaterThan(0);
    expect(startsPerDay).toBeLessThan(MAX_ATTEMPTS_PER_DAY);
  });

  it("writes no more rows for an attempt than its constants allow", () => {
    const { store, database } = openDay();
    // Another attempt opens the day and fills the table first, so neither its rows nor the day's are counted here.
    store.issue("z", "1", CHALLENGE_REVISION, NOON_MS);
    store.use("z", "1", NOON_MS);
    store.record({ player: "z", attempt: "1", name: "Z", inputs: jumpNumber(0).inputs }, NOON_MS + MINUTE_MS);
    const changes = () => Number(database.prepare("SELECT total_changes() AS n").get()?.["n"]);
    const beforeAttempt = changes();
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    store.use("a", "1", NOON_MS);
    store.record({ player: "a", attempt: "1", name: "A", inputs: jumpNumber(0).inputs }, NOON_MS + MINUTE_MS);
    // total_changes() counts rows alone; the host also counts the entries written to UNIQUE (player, attempt) for
    // the start and to best_order for the place in the table.
    const attemptIndexEntries = 2;
    expect(changes() - beforeAttempt + attemptIndexEntries).toBe(ATTEMPT_ROWS);
    store.issue("b", "1", CHALLENGE_REVISION, NOON_MS);
    const beforeLeftover = changes();
    store.dropEmptyAttempts();
    // Deleting the empty attempt also deletes its entry in UNIQUE (player, attempt).
    const leftoverIndexEntries = 1;
    expect(changes() - beforeLeftover + leftoverIndexEntries).toBe(ATTEMPT_LEFTOVER_ROWS);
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
    const sql: Sql = (query, ...params) => database.prepare(query).all(...params);
    for (let i = 1; i <= 150; i++) {
      const pointsHundredths = 90_000 + i;
      putJump(sql, { ...GOOD_JUMP, player: `p${i}`, attemptId: 1000 + i, pointsHundredths });
    }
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

  it("renames a player in the table without a jump, and only one who is in it", () => {
    const { store, jump, statements } = openDay();
    jump("a", "1", 0);
    jump("b", "1", 1);
    const results = () => store.table(null).rows.map(({ id, place, points }) => [id, place, points]);
    const before = results();
    expect(store.rename("a", "New")).toBe(true);
    expect(store.table("a").rows.find(({ own }) => own)?.name).toBe("New");
    expect(results()).toEqual(before);
    expect(store.table("a").attemptsLeft).toBe(2);
    statements.length = 0;
    expect(store.rename("a", "New")).toBe(true);
    expect(store.rename("c", "New")).toBe(false);
    expect(statements.filter((query) => !query.startsWith("SELECT"))).toEqual([]);
    expect(memoryDay().store.rename("a", "New")).toBe(false);
  });

  it("tells players of one name apart by a tag, and tags no other", () => {
    const { store, jump } = openDay();
    for (const player of ["a1b2c3", "d4e5f6", "0718293a"]) jump(player, "1", 0);
    const tags = () => store.table(null).rows.map(({ name, tag }) => [name, tag]);
    store.rename("a1b2c3", "Ala");
    store.rename("d4e5f6", "ALA");
    store.rename("0718293a", "Ola");
    expect(tags()).toEqual([
      ["Ala", "A1B"],
      ["ALA", "D4E"],
      ["Ola", null],
    ]);
    store.rename("d4e5f6", "Ela");
    expect(tags().map(([, tag]) => tag)).toEqual([null, null, null]);
  });

  it("forgets a player's jumps, and during the day gives no attempts back", () => {
    const { store, startMs, jump, database } = openDay();
    jump("a", "1", 0);
    jump("b", "1", 1);
    store.forget("a", NOON_MS);
    expect(store.table("a")).toMatchObject({ playerCount: 1, attemptsLeft: 2 });
    expect(database.prepare("SELECT inputs, issued_ms FROM attempts WHERE player = 'a'").all()).toEqual([
      { inputs: null, issued_ms: 0 },
    ]);
    expect(JSON.stringify(database.prepare("SELECT * FROM best, top").all())).not.toContain("Name a");
    store.forget("b", startMs + 2 * DAY_MS);
    expect(database.prepare("SELECT id FROM attempts WHERE player = 'b'").all()).toEqual([]);
  });

  it("keeps no trace of a player without a jump once the day is over", () => {
    const { store, jump, database } = openDay();
    jump("a", "1", 0);
    jump("b", "1", 1);
    store.issue("c", "1", CHALLENGE_REVISION, NOON_MS);
    store.use("c", "1", NOON_MS);
    store.forget("a", NOON_MS);
    const table = store.table(null);
    store.dropEmptyAttempts();
    expect(database.prepare("SELECT player FROM attempts").all()).toEqual([{ player: "b" }]);
    expect(store.table(null)).toEqual(table);
  });

  it("keeps the table right as jumps come and players leave", () => {
    const { store, jump } = openDay();
    const byPoints = [0, 1, 2, 3].toSorted((a, b) => jumpNumber(b).points - jumpNumber(a).points);
    const [best = 0, second = 0, third = 0] = byPoints;
    const places = () => store.table(null).rows.map(({ name, place }) => `${place} ${name}`);
    jump("a", "1", third);
    jump("b", "1", second);
    jump("c", "1", second);
    expect(places()).toEqual(["1 Name b", "1 Name c", "3 Name a"]);
    jump("a", "2", best);
    expect(places()).toEqual(["1 Name a", "2 Name b", "2 Name c"]);
    store.forget("b", NOON_MS);
    expect(places()).toEqual(["1 Name a", "2 Name c"]);
    expect(store.table("b")).toMatchObject({ playerCount: 2, attemptsLeft: 2 });
  });

  it("keeps nothing of a jump whose last write fails, so that it can be sent again", () => {
    const { store, jump, database } = openDay();
    jump("b", "1", 1);
    const before = store.table(null);
    store.issue("a", "1", CHALLENGE_REVISION, NOON_MS);
    const send = () =>
      store.record({ player: "a", attempt: "1", name: "A", inputs: jumpNumber(0).inputs }, NOON_MS + MINUTE_MS);
    database.exec("CREATE TRIGGER full BEFORE UPDATE ON top BEGIN SELECT RAISE(ABORT, 'full'); END");
    expect(send).toThrow("full");
    expect(() => {
      store.forget("b", NOON_MS);
    }).toThrow("full");
    expect(store.table(null)).toEqual(before);
    database.exec("DROP TRIGGER full");
    expect(send()).toMatchObject({ ok: true });
    expect(store.table("a")).toMatchObject({ playerCount: 2, attemptsLeft: 2 });
    expect(store.table("a").rows).toHaveLength(2);
  });

  it("reads through no table of all players or attempts, only the top of one in order", () => {
    const { store, startMs, jump, database, statements } = openDay();
    jump("a", "1", 0);
    jump("a", "2", 1);
    store.use("a", "2", NOON_MS);
    store.rename("a", "New");
    store.table("a");
    store.replay(1, startMs + 2 * DAY_MS);
    store.forget("a", NOON_MS);
    store.forget("a", startMs + 2 * DAY_MS);
    const scans = [...new Set(statements)]
      .filter((query) => /^(SELECT|UPDATE|DELETE)/.test(query))
      .flatMap((query) => database.prepare(`EXPLAIN QUERY PLAN ${query}`).all())
      .map((step) => String(step["detail"]))
      .filter((detail) => /^(SCAN (attempts|best)|.*TEMP B-TREE)/.test(detail));
    expect(scans).toEqual(["SCAN best USING INDEX best_order"]);
  });

  it("changes nothing when a player looks, or tells the same again", () => {
    const { store, jump, statements } = openDay();
    jump("a", "1", 0);
    statements.length = 0;
    store.table("a");
    store.use("a", "1", NOON_MS);
    store.record({ player: "a", attempt: "1", name: "A", inputs: jumpNumber(0).inputs }, NOON_MS + 2 * MINUTE_MS);
    expect(statements.filter((query) => !query.startsWith("SELECT"))).toEqual([]);
  });

  it("stores nothing when only looked at", () => {
    const { store, startMs, database } = openDay();
    expect(store.table(null)).toMatchObject({ rows: [], hillId: HILL_ID });
    expect(store.replay(1, startMs + 3 * DAY_MS)).toBeNull();
    store.forget("a", NOON_MS);
    store.dropEmptyAttempts();
    expect(database.prepare("SELECT name FROM sqlite_master").all()).toEqual([]);
  });
});
