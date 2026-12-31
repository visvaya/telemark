import { DAY_MS, dayAt, hillOfDay } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import type { DayTable, JumpResult, Replay, StartedAttempt } from "../challenge/protocol";
import { challengeHill, checkJump } from "../challenge/jump-check";
import { isTooFast } from "../challenge/jump-time";
import { TABLE_SCHEMA, nameOfListed, putJump, removePlayer, renamePlayer, tableRows, type Sql } from "./day-table";

export interface DayDeps {
  /** Runs a change of the database as one: when it fails halfway, nothing of it stays. */
  atomically: <T>(change: () => T) => T;
  sql: Sql;
  startMs: number;
  /** 32 random bits, from a source nobody can predict: the seed of the day is a secret until an attempt starts. */
  randomSeed: () => number;
}

type Refused<E extends string> = { ok: false; error: E };
type StartRefusal = "noAttempts" | "alreadySent" | "dayFull";
export type IssueOutcome = { ok: true; started: StartedAttempt } | Refused<StartRefusal | "dayOver">;
export type UseOutcome = { ok: true; attemptsLeft: number } | Refused<"unknownAttempt" | "expired">;
export type RecordOutcome =
  | { ok: true; result: JumpResult }
  | Refused<"unknownAttempt" | "alreadySent" | "expired" | "tooFast" | "badInputs">;

export interface JumpToRecord {
  player: string;
  attempt: string;
  name: string;
  inputs: string;
}

/**
 * Rows an attempt writes in its own day, from its start to its place in the table.
 * @internal Exported for tests; the game does not import it.
 */
export const ATTEMPT_ROWS = 7;
/**
 * Rows an attempt without a jump writes on the next day, when its empty row is dropped.
 * @internal Exported for tests; the game does not import it.
 */
export const ATTEMPT_LEFTOVER_ROWS = 2;

/**
 * Bounds what a flood of made-up players can write in a day: an attempt writes at most ATTEMPT_ROWS rows in its own
 * day and ATTEMPT_LEFTOVER_ROWS on the next day when it goes without a jump. The host allows 100 000 a day on its
 * free plan, shared with the rooms; a test sums the attempts of a day, their leftovers, the rooms' allowance and the
 * deletion of its day's rows under that limit. The sum leaves out up to 5 more rows when a player deletes an attempt,
 * 2 when an open attempt is started again, and 2 when a player changes the name; only the limit of starts holds them
 * back. That limit (START_LIMIT in deploy/wrangler.jsonc) has to leave room in a day for others.
 * @internal Exported for tests; the game does not import it.
 */
export const MAX_ATTEMPTS_PER_DAY = 7000;
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS day (id INTEGER PRIMARY KEY CHECK (id = 1), hill_id TEXT NOT NULL, seed INTEGER NOT NULL)",
  `CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY,
    player TEXT NOT NULL,
    attempt TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL,
    issued_ms INTEGER NOT NULL,
    inputs TEXT,
    distance_cm INTEGER,
    points_hundredths INTEGER,
    fell INTEGER,
    UNIQUE (player, attempt)
  )`,
  ...TABLE_SCHEMA,
];

/** A player has at most as many attempts as a day gives, so all of them are read at once. */
const attemptsOf = (sql: Sql, player: string) =>
  sql("SELECT id, attempt, used, issued_ms FROM attempts WHERE player = ?", player).map((row) => ({
    id: Number(row["id"]),
    attempt: String(row["attempt"]),
    used: row["used"] === 1,
    issuedMs: Number(row["issued_ms"]),
  }));

const isExpired = (issuedMs: number, nowMs: number): boolean => nowMs - issuedMs > CHALLENGE.ATTEMPT_LIFETIME_MS;

/**
 * Keeps the start of an attempt in the player's open row, or in a new one. Told twice, as after a lost answer, it
 * changes nothing while the attempt still has time for a jump.
 */
function keepStart(
  sql: Sql,
  { player, attempt, revision }: { player: string; attempt: string; revision: number },
  nowMs: number,
): { ok: true; attemptsLeft: number } | Refused<StartRefusal> {
  const attempts = attemptsOf(sql, player);
  const same = attempts.find((known) => known.attempt === attempt);
  if (same?.used === true) return { ok: false, error: "alreadySent" };
  const attemptsLeft = CHALLENGE.ATTEMPTS_PER_DAY - attempts.filter((known) => known.used).length;
  if (attemptsLeft <= 0) return { ok: false, error: "noAttempts" };
  if (same !== undefined && nowMs - same.issuedMs <= CHALLENGE.ATTEMPT_REUSE_MS) return { ok: true, attemptsLeft };
  const open = attempts.find((known) => !known.used);
  if (open !== undefined) {
    sql("UPDATE attempts SET attempt = ?, revision = ?, issued_ms = ? WHERE id = ?", attempt, revision, nowMs, open.id);
    return { ok: true, attemptsLeft };
  }
  // No row goes while the day lasts, so the last id is their number, without reading them all.
  if (Number(sql("SELECT MAX(id) AS n FROM attempts")[0]?.["n"] ?? 0) >= MAX_ATTEMPTS_PER_DAY) {
    return { ok: false, error: "dayFull" };
  }
  sql(
    "INSERT INTO attempts (player, attempt, revision, issued_ms) VALUES (?, ?, ?, ?)",
    player,
    attempt,
    revision,
    nowMs,
  );
  return { ok: true, attemptsLeft };
}

/**
 * One day of the challenge over its own database. The calls are synchronous from the first read to the last write, so
 * two requests cannot both take a player's last attempt.
 */
export function createDayStore({ sql, atomically, startMs, randomSeed }: DayDeps) {
  const endMs = startMs + DAY_MS;
  const exists = (): boolean => sql("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'day'").length > 0;

  const conditions = (): { hillId: string; seed: number } | null => {
    const row = exists() ? sql("SELECT hill_id, seed FROM day")[0] : undefined;
    return row === undefined ? null : { hillId: String(row["hill_id"]), seed: Number(row["seed"]) };
  };

  /** The conditions of the day, drawn when its first attempt starts. */
  const openedConditions = (): { hillId: string; seed: number } => {
    const known = conditions();
    if (known !== null) return known;
    for (const statement of SCHEMA) sql(statement);
    const drawn = { hillId: hillOfDay(startMs).id, seed: randomSeed() };
    sql("INSERT INTO day (id, hill_id, seed) VALUES (1, ?, ?)", drawn.hillId, drawn.seed);
    return drawn;
  };

  const attemptsLeft = (player: string): number =>
    CHALLENGE.ATTEMPTS_PER_DAY - (exists() ? attemptsOf(sql, player).filter(({ used }) => used).length : 0);

  /**
   * Starts an attempt. It is not used up yet (see `use`), so a player has at most one that is open: starting again
   * takes its place.
   */
  function issue(player: string, attempt: string, revision: number, nowMs: number): IssueOutcome {
    if (nowMs >= endMs) return { ok: false, error: "dayOver" };
    const conditionsOfDay = openedConditions();
    const kept = keepStart(sql, { player, attempt, revision }, nowMs);
    return kept.ok ? { ok: true, started: { ...conditionsOfDay, attemptsLeft: kept.attemptsLeft } } : kept;
  }

  /**
   * Counts a started attempt: its jumper has left the edge. Told again, it changes nothing. An attempt too old to take
   * the jump is not counted.
   */
  function use(player: string, attempt: string, nowMs: number): UseOutcome {
    const known = exists() ? attemptsOf(sql, player).find((of) => of.attempt === attempt) : undefined;
    if (known === undefined) return { ok: false, error: "unknownAttempt" };
    if (!known.used && isExpired(known.issuedMs, nowMs)) return { ok: false, error: "expired" };
    if (!known.used) sql("UPDATE attempts SET used = 1 WHERE id = ?", known.id);
    return { ok: true, attemptsLeft: attemptsLeft(player) };
  }

  /** What a stored jump gave, with the player's place in the table as it is now. */
  const resultOf = (row: Record<string, unknown>, player: string): JumpResult => ({
    distanceM: Number(row["distance_cm"]) / 100,
    points: Number(row["points_hundredths"]) / 100,
    fell: row["fell"] === 1,
    place: tableRows(sql, player).rows.find(({ own }) => own)?.place ?? null,
    attemptsLeft: attemptsLeft(player),
  });

  /** Computes the jump of an attempt from its input and keeps it. The same input sent again gives the same answer. */
  function record({ player, attempt, name, inputs }: JumpToRecord, nowMs: number): RecordOutcome {
    const day = conditions();
    const find = () => sql("SELECT * FROM attempts WHERE player = ? AND attempt = ?", player, attempt)[0];
    const row = day === null ? undefined : find();
    if (day === null || row === undefined) return { ok: false, error: "unknownAttempt" };
    if (row["inputs"] !== null) {
      return row["inputs"] === inputs
        ? { ok: true, result: resultOf(row, player) }
        : { ok: false, error: "alreadySent" };
    }
    const issuedMs = Number(row["issued_ms"]);
    if (isExpired(issuedMs, nowMs)) return { ok: false, error: "expired" };
    const hill = challengeHill(day.hillId);
    if (hill === null) throw new Error("the hill of the day is not in this release");
    const check = checkJump(hill, day.seed, inputs);
    if (!check.ok) return check;
    const { distanceM, points, fell, frames } = check.jump;
    if (isTooFast(frames, nowMs - issuedMs)) return { ok: false, error: "tooFast" };
    const attemptId = Number(row["id"]);
    const distanceCm = Math.round(distanceM * 100);
    const pointsHundredths = Math.round(points * 100);
    sql(
      "UPDATE attempts SET used = 1, inputs = ?, distance_cm = ?, points_hundredths = ?, fell = ? WHERE id = ?",
      inputs,
      distanceCm,
      pointsHundredths,
      fell ? 1 : 0,
      attemptId,
    );
    putJump(sql, { player, attemptId, name, distanceCm, pointsHundredths, fell, sentMs: nowMs });
    const kept = find();
    if (kept === undefined) throw new Error("the jump just kept is gone");
    return { ok: true, result: resultOf(kept, player) };
  }

  /** The table as one player sees it; `player` is null for someone who has not taken part yet. */
  function table(player: string | null): Omit<DayTable, "firstDay"> {
    const { playerCount, rows } = exists() ? tableRows(sql, player) : { playerCount: 0, rows: [] };
    return {
      day: dayAt(startMs),
      endsAtMs: endMs,
      replaysFromMs: endMs + CHALLENGE.ATTEMPT_LIFETIME_MS,
      hillId: conditions()?.hillId ?? hillOfDay(startMs).id,
      attemptsLeft: player === null ? CHALLENGE.ATTEMPTS_PER_DAY : attemptsLeft(player),
      playerCount,
      rows,
    };
  }

  /**
   * A jump of the table to watch. Everyone jumps in the same conditions, so a replay is an answer key: it is given
   * only once the last attempt of the day can no longer be sent.
   */
  function replay(id: number, nowMs: number): Replay | null {
    if (nowMs < endMs + CHALLENGE.ATTEMPT_LIFETIME_MS) return null;
    const day = conditions();
    const row = day === null ? undefined : sql("SELECT * FROM attempts WHERE id = ?", id)[0];
    const name = row === undefined ? null : nameOfListed(sql, String(row["player"]), id);
    if (day === null || row === undefined || name === null) return null;
    return { ...day, inputs: String(row["inputs"]), revision: Number(row["revision"]), name };
  }

  /**
   * Removes a player's jumps and name. While the day lasts, the attempts used stay used, with nothing in them, until
   * `dropEmptyAttempts`; afterwards nothing of the player stays.
   */
  function forget(player: string, nowMs: number): void {
    if (!exists()) return;
    removePlayer(sql, player);
    sql(
      nowMs >= endMs + CHALLENGE.ATTEMPT_LIFETIME_MS
        ? "DELETE FROM attempts WHERE player = ?"
        : `UPDATE attempts SET issued_ms = 0, inputs = NULL, distance_cm = NULL, points_hundredths = NULL, fell = NULL
           WHERE player = ? AND issued_ms > 0`,
      player,
    );
  }

  /** Once no jump of the day can come any more, an attempt without one only names a player: it goes. */
  function dropEmptyAttempts(): void {
    if (exists()) sql("DELETE FROM attempts WHERE inputs IS NULL");
  }

  return {
    issue: (...args: Parameters<typeof issue>) => atomically(() => issue(...args)),
    use,
    record: (...args: Parameters<typeof record>) => atomically(() => record(...args)),
    /** Changes a player's name in the table without a jump; false for one who is not in it. */
    rename: (player: string, name: string) => atomically(() => exists() && renamePlayer(sql, player, name)),
    table,
    replay,
    forget: (...args: Parameters<typeof forget>) => {
      atomically(() => {
        forget(...args);
      });
    },
    dropEmptyAttempts,
  };
}

export type DayStore = ReturnType<typeof createDayStore>;
