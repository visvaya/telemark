import { DAY_MS, dayAt, hillOfDay } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import type { DayTable, JumpResult, Replay, StartedAttempt, TableRow } from "../challenge/protocol";
import { challengeHill, checkJump } from "../challenge/jump-check";

/** Runs one statement of SQL on the day's database and gives its rows. */
type Sql = (query: string, ...params: (string | number)[]) => Record<string, unknown>[];

export interface DayDeps {
  sql: Sql;
  startMs: number;
  /** 32 random bits, from a source nobody can predict: the seed of the day is a secret until an attempt starts. */
  randomSeed: () => number;
}

type Refused<E extends string> = { ok: false; error: E };
export type IssueOutcome = { ok: true; started: StartedAttempt } | Refused<"noAttempts" | "dayOver" | "dayFull">;
export type RecordOutcome =
  | { ok: true; result: JumpResult }
  | Refused<"unknownAttempt" | "alreadySent" | "expired" | "tooFast" | "badInputs">;

export interface JumpToRecord {
  player: string;
  attempt: string;
  name: string;
  inputs: string;
}

/** Bounds what a flood of made-up players can write in a day. */
const MAX_ATTEMPTS_PER_DAY = 30_000;
/** A jump cannot be over sooner than it lasts; the allowance is for clocks and the first frames of a slow device. */
const CLOCK_ALLOWANCE_MS = 2000;
const FRAMES_PER_SECOND = 70;

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS day (id INTEGER PRIMARY KEY CHECK (id = 1), hill_id TEXT NOT NULL, seed INTEGER NOT NULL)",
  `CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY,
    player TEXT NOT NULL,
    attempt TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    revision INTEGER NOT NULL,
    issued_ms INTEGER NOT NULL,
    sent_ms INTEGER,
    name TEXT,
    inputs TEXT,
    distance_cm INTEGER,
    points_hundredths INTEGER,
    fell INTEGER,
    UNIQUE (player, attempt)
  )`,
];

const BEST_JUMPS = `
  SELECT id, player, name, distance_cm, points_hundredths, fell,
    RANK() OVER (ORDER BY points_hundredths DESC) AS place
  FROM (
    SELECT *, ROW_NUMBER() OVER (
      PARTITION BY player ORDER BY points_hundredths DESC, distance_cm DESC, sent_ms, id
    ) AS nth
    FROM attempts WHERE distance_cm > 0
  )
  WHERE nth = 1
  ORDER BY points_hundredths DESC, distance_cm DESC, sent_ms, id`;

interface RankedJump extends Omit<TableRow, "own"> {
  player: string;
}

const rankedJump = (row: Record<string, unknown>): RankedJump => ({
  id: Number(row["id"]),
  player: String(row["player"]),
  place: Number(row["place"]),
  name: String(row["name"]),
  distanceM: Number(row["distance_cm"]) / 100,
  points: Number(row["points_hundredths"]) / 100,
  fell: row["fell"] === 1,
});

/** Keeps the start of an attempt in the player's open row, or in a new one; false when the day takes no more rows. */
function keepStart(sql: Sql, player: string, attempt: string, revision: number, nowMs: number): boolean {
  const open = sql("SELECT id FROM attempts WHERE player = ? AND used = 0", player)[0]?.["id"];
  if (open !== undefined) {
    sql(
      "UPDATE OR IGNORE attempts SET attempt = ?, revision = ?, issued_ms = ? WHERE id = ?",
      attempt,
      revision,
      nowMs,
      Number(open),
    );
    return true;
  }
  // No row goes while the day lasts, so the last id is their number, without reading them all.
  if (Number(sql("SELECT MAX(id) AS n FROM attempts")[0]?.["n"] ?? 0) >= MAX_ATTEMPTS_PER_DAY) return false;
  sql(
    "INSERT OR IGNORE INTO attempts (player, attempt, revision, issued_ms) VALUES (?, ?, ?, ?)",
    player,
    attempt,
    revision,
    nowMs,
  );
  return true;
}

/**
 * One day of the challenge over its own database. The calls are synchronous from the first read to the last write, so
 * two requests cannot both take a player's last attempt.
 */
export function createDayStore({ sql, startMs, randomSeed }: DayDeps) {
  const endMs = startMs + DAY_MS;
  /** The table as last read; every write drops it, so looking at the table does not read the day over and over. */
  let ranked: readonly RankedJump[] | null = null;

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

  const attemptsLeft = (player: string): number => {
    if (!exists()) return CHALLENGE.ATTEMPTS_PER_DAY;
    const used = sql("SELECT COUNT(*) AS n FROM attempts WHERE player = ? AND used = 1", player)[0]?.["n"];
    return CHALLENGE.ATTEMPTS_PER_DAY - Number(used);
  };

  const rankedJumps = (): readonly RankedJump[] => {
    ranked ??= exists() ? sql(BEST_JUMPS).map(rankedJump) : [];
    return ranked;
  };

  /**
   * Starts an attempt. It is not used up yet (see `use`), so a player has at most one that is open: starting again
   * takes its place.
   */
  function issue(player: string, attempt: string, revision: number, nowMs: number): IssueOutcome {
    if (nowMs >= endMs) return { ok: false, error: "dayOver" };
    const { hillId, seed } = openedConditions();
    const left = attemptsLeft(player);
    if (left <= 0) return { ok: false, error: "noAttempts" };
    if (!keepStart(sql, player, attempt, revision, nowMs)) return { ok: false, error: "dayFull" };
    return { ok: true, started: { hillId, seed, attemptsLeft: left } };
  }

  /** Counts a started attempt: its jumper has left the edge. Told again, it changes nothing. */
  function use(player: string, attempt: string): { attemptsLeft: number } {
    if (exists()) sql("UPDATE attempts SET used = 1 WHERE player = ? AND attempt = ?", player, attempt);
    return { attemptsLeft: attemptsLeft(player) };
  }

  /** What a stored jump gave, with the player's place in the table as it is now. */
  const resultOf = (row: Record<string, unknown>, player: string): JumpResult => ({
    distanceM: Number(row["distance_cm"]) / 100,
    points: Number(row["points_hundredths"]) / 100,
    fell: row["fell"] === 1,
    place: rankedJumps().find((jump) => jump.player === player)?.place ?? null,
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
    const elapsedMs = nowMs - Number(row["issued_ms"]);
    if (elapsedMs > CHALLENGE.ATTEMPT_LIFETIME_MS) return { ok: false, error: "expired" };
    const hill = challengeHill(day.hillId);
    if (hill === null) throw new Error("the hill of the day is not in this release");
    const check = checkJump(hill, day.seed, inputs);
    if (!check.ok) return check;
    const { distanceM, points, fell, frames } = check.jump;
    if ((frames / FRAMES_PER_SECOND) * 1000 > elapsedMs + CLOCK_ALLOWANCE_MS) return { ok: false, error: "tooFast" };
    sql(
      `UPDATE attempts SET used = 1, sent_ms = ?, inputs = ?, distance_cm = ?, points_hundredths = ?, fell = ?
       WHERE player = ? AND attempt = ?`,
      nowMs,
      inputs,
      Math.round(distanceM * 100),
      Math.round(points * 100),
      fell ? 1 : 0,
      player,
      attempt,
    );
    // A player has one name in the table, the last one given.
    sql("UPDATE attempts SET name = ? WHERE player = ?", name, player);
    ranked = null;
    const kept = find();
    if (kept === undefined) throw new Error("the jump just kept is gone");
    return { ok: true, result: resultOf(kept, player) };
  }

  /** The table as one player sees it; `player` is null for someone who has not taken part yet. */
  function table(player: string | null): DayTable {
    const rows = rankedJumps().map(({ player: of, ...row }): TableRow => ({ ...row, own: of === player }));
    return {
      day: dayAt(startMs),
      endsAtMs: endMs,
      replaysFromMs: endMs + CHALLENGE.ATTEMPT_LIFETIME_MS,
      hillId: conditions()?.hillId ?? hillOfDay(startMs).id,
      attemptsLeft: player === null ? CHALLENGE.ATTEMPTS_PER_DAY : attemptsLeft(player),
      playerCount: rows.length,
      rows: rows.filter((row, i) => i < CHALLENGE.TABLE_ROW_COUNT || row.own),
    };
  }

  /**
   * A jump of the table to watch. Everyone jumps in the same conditions, so a replay is an answer key: it is given
   * only once the last attempt of the day can no longer be sent.
   */
  function replay(id: number, nowMs: number): Replay | null {
    if (nowMs < endMs + CHALLENGE.ATTEMPT_LIFETIME_MS) return null;
    const day = conditions();
    const row = day === null ? undefined : sql("SELECT * FROM attempts WHERE id = ? AND distance_cm > 0", id)[0];
    if (day === null || row === undefined) return null;
    return { ...day, inputs: String(row["inputs"]), revision: Number(row["revision"]), name: String(row["name"]) };
  }

  /**
   * Removes a player's jumps and name. While the day lasts, the attempts used stay used, with nothing in them;
   * afterwards nothing of the player stays.
   */
  function forget(player: string, nowMs: number): void {
    if (!exists()) return;
    sql(
      nowMs >= endMs + CHALLENGE.ATTEMPT_LIFETIME_MS
        ? "DELETE FROM attempts WHERE player = ?"
        : `UPDATE attempts SET issued_ms = 0, sent_ms = NULL, name = NULL, inputs = NULL, distance_cm = NULL,
             points_hundredths = NULL, fell = NULL WHERE player = ?`,
      player,
    );
    ranked = null;
  }

  return { issue, use, record, table, replay, forget };
}

export type DayStore = ReturnType<typeof createDayStore>;
