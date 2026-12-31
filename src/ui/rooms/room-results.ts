import type { PendingJump } from "../../multiplayer/room-connection";
import type { RoomPlayerView, RoomScoreView, RoomView } from "../../multiplayer/room-protocol";
import { ROOM } from "../../multiplayer/room-rules";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { formatExactDistance, formatPoints } from "../number-text";
import { numberedName } from "./names";
import { playerActivityText, type PlayerActivity } from "./room-model";

/** One drawn cell of the room table: a jump, a missed jump, a round before the player joined or a jump on its way. */
type RoomTableCell =
  | { readonly kind: "score"; readonly text: string; readonly distanceText: string; readonly fell: boolean }
  | { readonly kind: "noJump"; readonly text: string }
  | { readonly kind: "earlier"; readonly text: string }
  | { readonly kind: "pending"; readonly text: string };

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
  return UI_TEXT.replays.distance(formatExactDistance(score.distanceM, halfMetres), score.fell);
}

function cellOf(
  player: RoomPlayerView,
  round: number,
  view: RoomView,
  halfMetres: boolean,
  pendingJump: PendingJump | null,
): RoomTableCell {
  if (round < player.joinsFromRound) return { kind: "earlier", text: UI_TEXT.competition.noJump };
  const score = player.scores[round - 1] ?? null;
  if (score !== null) {
    return {
      kind: "score",
      text: scoreText(score, halfMetres),
      distanceText: formatExactDistance(score.distanceM, halfMetres),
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

/**
 * The rows of the table, the players still jumping in the round under way and the players who joined during it.
 * Rows keep the places the view gives, those with a place first and the others after, with equal places keeping
 * their order and number. In a running round the rows are those the wait screen shows.
 */
export function roomResults(view: RoomView, halfMetres = false, pendingJump: PendingJump | null = null): RoomResults {
  const indexed = view.players.map((player, index) => ({
    player,
    index,
    cells: Array.from({ length: view.round }, (_value, at) => cellOf(player, at + 1, view, halfMetres, pendingJump)),
  }));
  indexed.sort((a, b) => {
    const first = a.player.place ?? Number.POSITIVE_INFINITY;
    const second = b.player.place ?? Number.POSITIVE_INFINITY;
    return first === second ? a.index - b.index : first - second;
  });
  const aboutToShow = (player: RoomPlayerView, cells: readonly RoomTableCell[]): boolean =>
    player.own || cells[view.round - 1]?.kind === "score";
  const shown = indexed.filter(({ player, cells }) => (view.phase === "round" ? aboutToShow(player, cells) : true));
  const rows = shown.map(({ player, cells }) => rowOf(player, cells));
  const jumping: WaitingRow[] = [];
  const late: WaitingRow[] = [];
  if (view.phase === "round") {
    for (const player of view.players) {
      if (player.own) continue;
      if (player.joinsFromRound > view.round) {
        const rematch = view.round >= ROOM.ROUND_COUNT;
        late.push({
          id: player.id,
          name: displayName(player),
          text: rematch ? ROOMS_TEXT.wait.lateRematch : ROOMS_TEXT.wait.lateNext,
        });
        continue;
      }
      if ((player.scores[view.round - 1] ?? null) !== null) continue;
      jumping.push({ id: player.id, name: displayName(player), text: playerActivityText(activityOf(player)) });
    }
  }
  return { rows, jumping, late };
}

/** The winners of the contest: the players with a score who share first place, or nobody. */
export function winnersOf(view: RoomView): string[] {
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
