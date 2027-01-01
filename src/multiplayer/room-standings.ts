import { countedPoints } from "../game/competition";
import { hundredths } from "../game/competition-common";
import { compareCupTallies, cupPointsFor, cupTally } from "../game/cup";
import type { RoomJump, RoomPlayer } from "./room";

/** The sum of a player's jumps of one hill in whole hundredths, counted by the `fis` rule. */
export const hillTotal = (jumps: readonly (RoomJump | null)[]): number =>
  jumps.reduce((sum, jump) => sum + (jump === null ? 0 : hundredths(countedPoints(jump, "fis"))), 0);

export const hasJumped = (player: Pick<RoomPlayer, "jumps">): boolean => player.jumps.some((jump) => jump !== null);

/**
 * The players with the place of the hill just over added to their places: shared among equal totals, and null for
 * one who made no jump on it.
 */
export function withHillPlaces<P extends Pick<RoomPlayer, "jumps" | "hillPlaces">>(players: readonly P[]): P[] {
  const totals = players.filter(hasJumped).map((player) => hillTotal(player.jumps));
  return players.map((player) => {
    const own = hillTotal(player.jumps);
    const place = hasJumped(player) ? 1 + totals.filter((total) => total > own).length : null;
    return { ...player, hillPlaces: [...player.hillPlaces, place] };
  });
}

/** A player's standing in the cup of the room after the hills that are over. */
interface CupStanding {
  cupPoints: number;
  /** Null for a player without a place on any finished hill. */
  cupPlace: number | null;
  /** The points of the last finished hill. */
  lastCupPoints: number;
}

/** The standings of the players, in their order: by points, then wins, second places and so on; equal ones share. */
export function cupStandingsOf(players: readonly Pick<RoomPlayer, "hillPlaces">[]): CupStanding[] {
  const rows = players.map(({ hillPlaces }) => {
    const scored = hillPlaces.map(cupPointsFor);
    return { placed: hillPlaces.some((place) => place !== null), tally: cupTally(scored), last: scored.at(-1) ?? 0 };
  });
  const placed = rows.filter((row) => row.placed);
  return rows.map((row) => ({
    cupPoints: row.tally.totalPoints,
    cupPlace: row.placed ? 1 + placed.filter((other) => compareCupTallies(other.tally, row.tally) < 0).length : null,
    lastCupPoints: row.last,
  }));
}
