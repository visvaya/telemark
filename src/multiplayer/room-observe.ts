import type { FlightPhase, RoomComputerView, RoomPlayerView, RoomScoreView, RoomView } from "./room-protocol";
import { ROOM } from "./room-rules";
import { hillOfRound, scheduleOf } from "./room-schedule";
import { cupStandingsOf, hasJumped, hillTotal } from "./room-standings";
import type { RoomPlayer, RoomState } from "./room";

/** The player who leads the room now. */
export function leaderOf(state: RoomState): RoomPlayer | null {
  return state.players.find((player) => player.id === state.hostId) ?? null;
}

/** The name of the player who leads the room now, or null before anyone leads it. */
function hostNameOf(state: RoomState): string | null {
  return leaderOf(state)?.name ?? null;
}

/** What the list shows of a room, without internal values; the list keeps only this. */
interface ListedFields {
  id: string;
  access: RoomState["access"];
  name: string | null;
  hostName: string | null;
  hillId: string;
  hillCount: number;
  players: number;
  connected: number;
  places: number;
  state: "waiting" | "playing";
  createdAtMs: number;
  revision: number;
}

export function listedFieldsOf(state: RoomState): ListedFields {
  return {
    id: state.id,
    access: state.access,
    name: state.name,
    hostName: hostNameOf(state),
    hillId: hillOfRound(state, state.round),
    hillCount: scheduleOf(state).length,
    players: state.players.length,
    connected: state.players.filter((player) => player.connected).length,
    places: state.places,
    state: state.phase === "lobby" || state.phase === "finished" ? "waiting" : "playing",
    createdAtMs: state.createdAtMs,
    revision: state.listedRevision,
  };
}

const scoreViewOf = (jump: RoomScoreView | null): RoomScoreView | null =>
  jump === null ? null : { distanceM: jump.distanceM, points: jump.points, fell: jump.fell };

/** The whole room as one player (their hash, or null for a spectator) sees it at `nowMs`; no key, no hash, no inputs. */
export function viewFor(
  state: RoomState,
  player: string | null,
  nowMs: number,
  phaseOf: (playerId: string) => FlightPhase | null = () => null,
): RoomView {
  const nameNumbers = new Map<string, number>();
  const ranked = state.players.map((one) => {
    const key = one.name.toLowerCase();
    const number = (nameNumbers.get(key) ?? 0) + 1;
    nameNumbers.set(key, number);
    return { one, number, total: hillTotal(one.jumps), tookPart: one.joinsFromRound <= state.round };
  });
  const computerTotals = state.computers.map((computer) => hillTotal(computer.jumps));
  const totals = [...ranked.filter((row) => row.tookPart).map((row) => row.total), ...computerTotals].toSorted(
    (a, b) => b - a,
  );
  // No place without a jump on the hill: the cup pays for none.
  const placeOf = (jumps: readonly (RoomScoreView | null)[], total: number): number | null =>
    hasJumped({ jumps }) ? totals.indexOf(total) + 1 : null;
  const leader = leaderOf(state);
  const cup = cupStandingsOf([...state.players, ...state.computers]);
  const cupValues = (at: number) => ({
    cupPoints: cup[at]?.cupPoints ?? 0,
    cupPlace: cup[at]?.cupPlace ?? null,
    lastCupPoints: cup[at]?.lastCupPoints ?? 0,
  });
  const computers: RoomComputerView[] = state.computers.map((computer, index) => {
    const total = computerTotals[index] ?? 0;
    return {
      person: computer.person,
      scores: computer.jumps.map(scoreViewOf),
      totalPoints: total / 100,
      place: placeOf(computer.jumps, total),
      ...cupValues(state.players.length + index),
    };
  });
  const players: RoomPlayerView[] = ranked.map(({ one, number, total, tookPart }, index) => ({
    id: one.shortId,
    name: one.name,
    number,
    host: leader?.id === one.id,
    ready: one.ready,
    connected: one.connected,
    joinsFromRound: one.joinsFromRound,
    phase: state.phase === "round" && one.joinsFromRound <= state.round ? (phaseOf(one.id) ?? "gate") : null,
    scores: one.jumps.map(scoreViewOf),
    totalPoints: total / 100,
    place: tookPart ? placeOf(one.jumps, total) : null,
    ...cupValues(index),
    own: player !== null && one.id === player,
    silenced: state.silenced.includes(one.id),
  }));
  const running = state.phase === "round";
  const isLeader = player !== null && player === state.hostId;
  return {
    code: state.code,
    access: state.access,
    name: state.name,
    places: state.places,
    chatOn: state.chatOn,
    listId: state.access === "hidden" ? null : state.id,
    phase: state.phase,
    round: state.round,
    hillIds: state.hillIds,
    doubleCup: state.doubleCup,
    hillId: hillOfRound(state, state.round),
    hostId: leader?.shortId ?? null,
    leaderUntilMs: state.leaderTakeoverAtMs,
    nextRoundAtMs: state.phase === "between" ? state.nextRoundAtMs : null,
    banned: isLeader ? state.bans.map((ban) => ({ id: ban.id, name: ban.name })) : [],
    seed: running ? state.roundSeed : null,
    roundStartsAtMs: running ? state.roundStartedAtMs : null,
    roundEndsAtMs: running ? roundDeadlineFor(state) : null,
    nowMs,
    ended: state.ended,
    players,
    computerLevel: state.computerLevel,
    computers,
  };
}

const roundDeadlineFor = (state: RoomState): number | null =>
  state.roundStartedAtMs === null ? null : state.roundStartedAtMs + ROOM.ROUND_MS;
