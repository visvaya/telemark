import { countedPoints } from "../../src/game/competition";
import type { RoomView, RoomScoreView } from "../../src/multiplayer/room-protocol";
import { hillOfRound } from "../../src/multiplayer/room-schedule";
import { cupStandingsOf } from "../../src/multiplayer/room-standings";
import type { RoomAccess } from "../../src/multiplayer/room-rules";

/** A player of a fake room, as the view of the room needs them. */
export interface ViewPlayer {
  readonly id: string;
  readonly name: string;
  readonly host: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly silenced: boolean;
  readonly phase: "gate" | "flying";
  readonly joinsFromRound: number;
  readonly scores: readonly (RoomScoreView | null)[];
  /** The place on each finished hill; none before the first. */
  readonly hillPlaces?: readonly (number | null)[];
}

/** A computer jumper of a fake room. */
export interface ViewComputer {
  readonly person: number;
  readonly scores: readonly (RoomScoreView | null)[];
  readonly hillPlaces?: readonly (number | null)[];
}

/** A fake room, as the view of the room needs it. */
export interface ViewRoom<P extends ViewPlayer = ViewPlayer> {
  readonly id: string;
  readonly code: string;
  readonly access: RoomAccess;
  readonly name: string | null;
  readonly places: number;
  readonly chatOn: boolean;
  readonly phase: RoomView["phase"];
  readonly round: number;
  readonly hillIds: readonly string[];
  readonly doubleCup: boolean;
  readonly hostId: string | null;
  readonly nextRoundAtMs: number | null;
  readonly banned: readonly { readonly id: string; readonly name: string }[];
  readonly roundSeed: number | null;
  readonly roundStartsAtMs: number | null;
  readonly roundEndsAtMs: number | null;
  readonly players: readonly P[];
  readonly computerLevel: RoomView["computerLevel"];
  readonly computers: readonly ViewComputer[];
}

const totalOf = (scores: readonly (RoomScoreView | null)[]) =>
  scores.reduce(
    (sum, score) =>
      sum +
      (score === null
        ? 0
        : Math.round(countedPoints({ distanceM: score.distanceM, points: score.points }, "fis") * 100)),
    0,
  );

/** The view of a fake room, with places and totals counted as the room server counts them. */
export function viewOfRoom<P extends ViewPlayer>(
  room: ViewRoom<P>,
  viewerId: string,
  numberOf: (player: P) => number,
): RoomView {
  const inRound = room.phase === "round";
  const ranked = room.players.map((player, index) => ({
    player,
    index,
    total: totalOf(player.scores),
    tookPart: player.joinsFromRound <= room.round,
  }));
  const totals = [
    ...ranked.filter((row) => row.tookPart).map((row) => row.total),
    ...room.computers.map((computer) => totalOf(computer.scores)),
  ].toSorted((a, b) => b - a);
  const cup = cupStandingsOf(
    [...room.players, ...room.computers].map((jumper) => ({ hillPlaces: [...(jumper.hillPlaces ?? [])] })),
  );
  const cupOf = (index: number) => ({
    cupPoints: cup[index]?.cupPoints ?? 0,
    cupPlace: cup[index]?.cupPlace ?? null,
    lastCupPoints: cup[index]?.lastCupPoints ?? 0,
  });
  const placeOf = (scores: readonly (RoomScoreView | null)[]) =>
    scores.some((score) => score !== null) ? totals.indexOf(totalOf(scores)) + 1 : null;
  const players = ranked.map(({ player, index, total, tookPart }) => ({
    id: player.id,
    name: player.name,
    number: numberOf(player),
    host: player.id === room.hostId,
    ready: player.ready,
    connected: player.connected,
    joinsFromRound: player.joinsFromRound,
    phase: inRound && player.joinsFromRound <= room.round ? player.phase : null,
    scores: [player.scores[0] ?? null, player.scores[1] ?? null],
    totalPoints: total / 100,
    place: tookPart ? placeOf(player.scores) : null,
    ...cupOf(index),
    own: player.id === viewerId,
    silenced: player.silenced,
  }));
  return {
    code: room.code,
    access: room.access,
    name: room.name,
    places: room.places,
    chatOn: room.chatOn,
    listId: room.access === "hidden" ? null : room.id,
    phase: room.phase,
    round: room.round,
    hillIds: room.hillIds,
    doubleCup: room.doubleCup,
    hillId: hillOfRound(room, room.round),
    hostId: room.hostId,
    leaderUntilMs: null,
    nextRoundAtMs: room.phase === "between" ? room.nextRoundAtMs : null,
    banned: room.banned,
    seed: inRound ? room.roundSeed : null,
    roundStartsAtMs: inRound ? room.roundStartsAtMs : null,
    roundEndsAtMs: inRound ? room.roundEndsAtMs : null,
    nowMs: Date.now(),
    ended: false,
    players,
    computerLevel: room.computerLevel,
    computers: room.computers.map((computer, at) => ({
      person: computer.person,
      scores: [computer.scores[0] ?? null, computer.scores[1] ?? null],
      totalPoints: totalOf(computer.scores) / 100,
      place: placeOf(computer.scores),
      ...cupOf(room.players.length + at),
    })),
  };
}
