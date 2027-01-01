import type { PendingJump } from "../../multiplayer/room-connection";
import type { RoomPlayerView, RoomScoreView, RoomView } from "../../multiplayer/room-protocol";
import { roundOnHill, roundsInAll } from "../../multiplayer/room-schedule";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { formatDistance, formatPoints } from "../number-text";
import { numberedName } from "./names";
import { competitionsOf, playerActivityText, type PlayerActivity } from "./room-model";

/** One drawn cell of a room table: a jump, a missed jump, an earlier round, a jump on its way or points added. */
type RoomTableCell =
  | { readonly kind: "score"; readonly text: string; readonly distanceText: string; readonly fell: boolean }
  | { readonly kind: "noJump"; readonly text: string }
  | { readonly kind: "earlier"; readonly text: string }
  | { readonly kind: "pending"; readonly text: string }
  | { readonly kind: "points"; readonly text: string };

/** One player in the result table, with the place the server gave and not counted again. */
export interface RoomTableRow {
  readonly id: string;
  readonly name: string;
  readonly own: boolean;
  readonly leader: boolean;
  readonly away: boolean;
  readonly place: number | null;
  readonly cells: readonly RoomTableCell[];
  readonly totalText: string;
}

/** One player who is not in a table row of the running round, with the words that say where they are. */
interface WaitingRow {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

/** Everything the three result screens show of a view: the table rows, those still jumping and the late joiners. */
export interface RoomResults {
  readonly rows: readonly RoomTableRow[];
  readonly jumping: readonly WaitingRow[];
  readonly late: readonly WaitingRow[];
}

/** A jump as the table reads it, with a fall named. */
function scoreText(score: RoomScoreView, halfMetres: boolean): string {
  return UI_TEXT.replays.distance(formatDistance(score.distanceM, halfMetres), score.fell);
}

function cellOf(
  player: RoomPlayerView,
  round: number,
  view: RoomView,
  halfMetres: boolean,
  pendingJump: PendingJump | null,
): RoomTableCell {
  if (round < player.joinsFromRound) return { kind: "earlier", text: UI_TEXT.competition.noJump };
  const score = player.scores[roundOnHill(round) - 1] ?? null;
  if (score !== null) {
    return {
      kind: "score",
      text: scoreText(score, halfMetres),
      distanceText: formatDistance(score.distanceM, halfMetres),
      fell: score.fell,
    };
  }
  if (player.own && pendingJump?.round === round && pendingJump.seed === view.seed) {
    return { kind: "pending", text: ROOMS_TEXT.state.jumping };
  }
  return { kind: "noJump", text: ROOMS_TEXT.table.noJump };
}

const displayName = (player: RoomPlayerView): string => numberedName(player.name, player.number);

const activityOf = (player: RoomPlayerView): PlayerActivity => {
  if (!player.connected) return "offline";
  return player.phase === "flying" ? "flying" : "gate";
};

const rowOf = (player: RoomPlayerView, cells: readonly RoomTableCell[]): RoomTableRow => ({
  id: player.id,
  name: displayName(player),
  own: player.own,
  leader: player.host,
  away: !player.connected,
  place: player.place,
  cells,
  totalText: formatPoints(player.totalPoints, "centimetre"),
});

/** Places from the first; those without one come last, and equal ones keep their order. */
const byPlace = (first: number | null, second: number | null): number =>
  first === second ? 0 : (first ?? Number.POSITIVE_INFINITY) - (second ?? Number.POSITIVE_INFINITY);

/** The classification of a room with several competitions: the points the last hill added and the total. */
export const cupRows = (view: RoomView): RoomTableRow[] =>
  view.players
    .toSorted((a, b) => byPlace(a.cupPlace, b.cupPlace))
    .map((player) => ({
      ...rowOf(player, [{ kind: "points", text: UI_TEXT.competition.cupGained(player.lastCupPoints) }]),
      place: player.cupPlace,
      totalText: String(player.cupPoints),
    }));

/** Whether a running round already has something of this player to show. */
const aboutToShow = (player: RoomPlayerView, cells: readonly RoomTableCell[]): boolean =>
  player.own || cells.at(-1)?.kind === "score";

/**
 * The rows of the table, the players still jumping in the round under way and the players who joined during it.
 * Rows keep the places the view gives, those with a place first and the others after, with equal places keeping
 * their order and number. In a running round the rows are those the wait screen shows.
 */
export function roomResults(view: RoomView, halfMetres = false, pendingJump: PendingJump | null = null): RoomResults {
  // The cells are the rounds of the shown hill; `view.round` counts through all hills.
  const shownRounds = roundOnHill(view.round);
  const ranked = view.players.map((player) => ({
    player,
    cells: Array.from({ length: shownRounds }, (_value, at) =>
      cellOf(player, view.round - shownRounds + at + 1, view, halfMetres, pendingJump),
    ),
  }));
  ranked.sort((a, b) => byPlace(a.player.place, b.player.place));
  const shown = ranked.filter(({ player, cells }) => (view.phase === "round" ? aboutToShow(player, cells) : true));
  const rows = shown.map(({ player, cells }) => rowOf(player, cells));
  const jumping: WaitingRow[] = [];
  const late: WaitingRow[] = [];
  if (view.phase === "round") {
    for (const player of view.players) {
      if (player.own) continue;
      if (player.joinsFromRound > view.round) {
        const rematch = view.round >= roundsInAll(view);
        late.push({
          id: player.id,
          name: displayName(player),
          text: rematch ? ROOMS_TEXT.wait.lateRematch : ROOMS_TEXT.wait.lateNext,
        });
        continue;
      }
      if ((player.scores[shownRounds - 1] ?? null) !== null) continue;
      jumping.push({ id: player.id, name: displayName(player), text: playerActivityText(activityOf(player)) });
    }
  }
  return { rows, jumping, late };
}

/** The winners: those first in the cup of several competitions, else those first on the hill with a score. */
export function winnersOf(view: RoomView): string[] {
  if (competitionsOf(view) > 1) return view.players.filter((player) => player.cupPlace === 1).map(displayName);
  return roomResults(view)
    .rows.filter((row) => row.place === 1 && row.cells.some((cell) => cell.kind === "score"))
    .map((row) => row.name);
}

/** The longest jump of the contest and who made it; null when nobody jumped. */
export function longestJumpOf(view: RoomView): { readonly distanceM: number; readonly name: string } | null {
  let best: { readonly distanceM: number; readonly name: string } | null = null;
  for (const player of view.players) {
    for (const score of player.scores) {
      if (score === null) continue;
      if (best === null || score.distanceM > best.distanceM) {
        best = { distanceM: score.distanceM, name: displayName(player) };
      }
    }
  }
  return best;
}
