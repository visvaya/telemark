import { cupSchedule } from "../game/cup";
import type { RoomPhase } from "./room-protocol";
import { ROOM } from "./room-rules";

/*
 * The competitions of a room and its rounds. Rounds count on through the whole competition: the first hill has
 * rounds 1 and 2, the second rounds 3 and 4, and so on; 0 is the lobby.
 */

/** What decides the competitions of a room: its ticked hills, in list order, once or twice over. */
interface RoomSeries {
  readonly hillIds: readonly string[];
  readonly doubleCup: boolean;
}

/** One hill id per competition, in the order they run. */
export const scheduleOf = ({ hillIds, doubleCup }: RoomSeries): string[] => cupSchedule(hillIds, hillIds, doubleCup);

export const roundsInAll = (series: RoomSeries): number => scheduleOf(series).length * ROOM.ROUND_COUNT;

/** The index in the schedule of the hill of a round; the first in the lobby. */
export const hillIndexOf = (round: number): number => Math.max(0, Math.ceil(round / ROOM.ROUND_COUNT) - 1);

export const hillOfRound = (series: RoomSeries, round: number): string => scheduleOf(series)[hillIndexOf(round)] ?? "";

/** The number of a round on its own hill, from 1; 0 in the lobby. */
export const roundOnHill = (round: number): number => ((round - 1) % ROOM.ROUND_COUNT) + 1;

export const isLastRoundOfHill = (round: number): boolean => roundOnHill(round) === ROOM.ROUND_COUNT;

export const isLastRound = (series: RoomSeries, round: number): boolean => round >= roundsInAll(series);

/** How many hills have had both rounds; a running round is not over yet. */
export const finishedHills = ({ phase, round }: { readonly phase: RoomPhase; readonly round: number }): number =>
  Math.floor((phase === "round" ? round - 1 : round) / ROOM.ROUND_COUNT);
