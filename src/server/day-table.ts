import { CHALLENGE } from "../challenge/challenge-rules";
import type { TableRow } from "../challenge/protocol";

/** Runs one statement of SQL on the day's database and gives its rows. */
export type Sql = (query: string, ...params: (string | number)[]) => Record<string, unknown>[];

export interface ScoredJump {
  player: string;
  attemptId: number;
  name: string;
  distanceCm: number;
  pointsHundredths: number;
  fell: boolean;
  sentMs: number;
}

/**
 * The best jump of each player, and what a look at the table needs, as it was after the last change, kept in one row:
 * the points of all players, the most first, and the jumps at the top. A look reads that row and the player's own,
 * however many have jumped. The host counts every row read.
 */
export const TABLE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS best (
    player TEXT PRIMARY KEY,
    attempt_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    distance_cm INTEGER NOT NULL,
    points_hundredths INTEGER NOT NULL,
    fell INTEGER NOT NULL,
    sent_ms INTEGER NOT NULL
  ) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS best_order ON best (points_hundredths DESC, distance_cm DESC, sent_ms, attempt_id)",
  "CREATE TABLE IF NOT EXISTS top (id INTEGER PRIMARY KEY CHECK (id = 1), content TEXT NOT NULL)",
  `INSERT OR IGNORE INTO top (id, content) VALUES (1, '{"points":[],"jumps":[]}')`,
];

const scoredJump = (row: Record<string, unknown>): ScoredJump => ({
  player: String(row["player"]),
  attemptId: Number(row["attempt_id"]),
  name: String(row["name"]),
  distanceCm: Number(row["distance_cm"]),
  pointsHundredths: Number(row["points_hundredths"]),
  fell: row["fell"] === 1,
  sentMs: Number(row["sent_ms"]),
});

const bestOf = (sql: Sql, player: string): ScoredJump | null => {
  const row = sql("SELECT * FROM best WHERE player = ?", player)[0];
  return row === undefined ? null : scoredJump(row);
};

interface Top {
  points: readonly number[];
  jumps: readonly ScoredJump[];
}

function readTop(sql: Sql): Top {
  const row = sql("SELECT content FROM top WHERE id = 1")[0];
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- written by `keepTop` alone, and no one else can
  return JSON.parse(String(row?.["content"])) as Top;
}

const without = (points: readonly number[], gone: number): readonly number[] =>
  points.toSpliced(points.indexOf(gone), 1);

function withAdded(points: readonly number[], added: number): readonly number[] {
  const at = points.findIndex((other) => other < added);
  return points.toSpliced(at === -1 ? points.length : at, 0, added);
}

/** Brings the kept row up to date once a player's best jump has changed from `before` to `after`. */
function keepTop(sql: Sql, before: ScoredJump | null, after: ScoredJump | null): void {
  const { points } = readTop(sql);
  const others = before === null ? points : without(points, before.pointsHundredths);
  const all = after === null ? others : withAdded(others, after.pointsHundredths);
  const jumps = sql(
    "SELECT * FROM best ORDER BY points_hundredths DESC, distance_cm DESC, sent_ms, attempt_id LIMIT ?",
    CHALLENGE.TABLE_ROW_COUNT,
  ).map(scoredJump);
  sql("UPDATE top SET content = ? WHERE id = 1", JSON.stringify({ points: all, jumps } satisfies Top));
}

/** Shows a player of the table under another name; false for one who is not in it. */
export function renamePlayer(sql: Sql, player: string, name: string): boolean {
  const before = bestOf(sql, player);
  if (before !== null && before.name !== name) {
    sql("UPDATE best SET name = ? WHERE player = ?", name, player);
    keepTop(sql, before, before);
  }
  return before !== null;
}

/** Takes a player's jump into the table when it is their best, and their name, the last one given, in any case. */
export function putJump(sql: Sql, jump: ScoredJump): void {
  const before = bestOf(sql, jump.player);
  const better =
    before === null ||
    jump.pointsHundredths > before.pointsHundredths ||
    (jump.pointsHundredths === before.pointsHundredths && jump.distanceCm > before.distanceCm);
  if (jump.distanceCm === 0 || !better) {
    renamePlayer(sql, jump.player, jump.name);
    return;
  }
  sql(
    "INSERT OR REPLACE INTO best (player, attempt_id, name, distance_cm, points_hundredths, fell, sent_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
    jump.player,
    jump.attemptId,
    jump.name,
    jump.distanceCm,
    jump.pointsHundredths,
    jump.fell ? 1 : 0,
    jump.sentMs,
  );
  keepTop(sql, before, bestOf(sql, jump.player));
}

export function removePlayer(sql: Sql, player: string): void {
  const before = bestOf(sql, player);
  if (before === null) return;
  sql("DELETE FROM best WHERE player = ?", player);
  keepTop(sql, before, null);
}

/** So much of a player's hash tells apart the few who share a name, and says nothing of the key behind it. */
const TAG_CHARS = 3;
const tagOf = (player: string): string => player.slice(0, TAG_CHARS).toUpperCase();

/** The rows a player sees: the top, and their own below it when it is further down. */
export function tableRows(sql: Sql, player: string | null): { playerCount: number; rows: readonly TableRow[] } {
  const { points, jumps } = readTop(sql);
  const own = player === null || jumps.some((jump) => jump.player === player) ? null : bestOf(sql, player);
  const shown = own === null ? jumps : [...jumps, own];
  // Names that differ only in the case of their letters count as one.
  const names = shown.map((jump) => jump.name.toLowerCase());
  const repeated = new Set(names.filter((name, i) => names.indexOf(name) !== i));
  const rows = shown.map((jump) => ({
    id: jump.attemptId,
    // One more than the number of players with more points, so equal points share a place.
    place: points.indexOf(jump.pointsHundredths) + 1,
    name: jump.name,
    tag: repeated.has(jump.name.toLowerCase()) ? tagOf(jump.player) : null,
    distanceM: jump.distanceCm / 100,
    points: jump.pointsHundredths / 100,
    fell: jump.fell,
    own: jump.player === player,
  }));
  return { playerCount: points.length, rows };
}

/** The name a jump of the table stands under; null for a jump that is not in it. */
export function nameOfListed(sql: Sql, player: string, attemptId: number): string | null {
  const best = bestOf(sql, player);
  return best?.attemptId === attemptId ? best.name : null;
}
