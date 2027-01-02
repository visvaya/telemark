import type { RoomPhase } from "./room-protocol";
import { ROOM } from "./room-rules";
import { isLastRound, isLastRoundOfHill, roundOnHill } from "./room-schedule";
import { hasJumped, withHillPlaces } from "./room-standings";
import type { RoomJump, RoomPlayer, RoomState } from "./room";

export const noJumps = (): (RoomJump | null)[] => Array.from({ length: ROOM.ROUND_COUNT }, () => null);

export const roundDeadlineMs = (state: RoomState): number | null =>
  state.roundStartedAtMs === null ? null : state.roundStartedAtMs + ROOM.ROUND_MS;

export const isParticipant = (player: RoomPlayer, round: number): boolean => player.joinsFromRound <= round;

/** The jump of a round of the hill being jumped; a player keeps no other. */
export const jumpAt = <Jump>(player: { readonly jumps: readonly (Jump | null)[] }, round: number): Jump | null =>
  player.jumps[roundOnHill(round) - 1] ?? null;

/** Whether a participant has not jumped and the round waits for them, connected or lost a moment ago. */
export const holdsRound = (player: RoomPlayer, round: number): boolean =>
  isParticipant(player, round) && jumpAt(player, round) === null && (player.connected || player.holdUntilMs !== null);

/** Whether a participant has not jumped and still holds up the end of the round at `nowMs`. */
const isPending = (player: RoomPlayer, round: number, nowMs: number): boolean =>
  holdsRound(player, round) && (player.connected || nowMs < (player.holdUntilMs ?? 0));

/**
 * When the next round of a break starts by itself. Null after a hill nobody jumped: the next one waits for the
 * leader, so a room left alone does not play its series to nobody.
 */
export const nextRoundAt = (
  state: { readonly players: readonly Pick<RoomPlayer, "jumps">[]; readonly round: number },
  nowMs: number,
): number | null =>
  isLastRoundOfHill(state.round) && !state.players.some(hasJumped) ? null : nowMs + ROOM.NEXT_ROUND_MS;

function endRound(state: RoomState, nowMs: number): RoomState {
  const phase: RoomPhase = isLastRound(state, state.round) ? "finished" : "between";
  const players = state.players.map((player) =>
    player.holdUntilMs === null ? player : { ...player, holdUntilMs: null },
  );
  const ended: RoomState = {
    ...state,
    phase,
    nextRoundAtMs: phase === "between" ? nextRoundAt(state, nowMs) : null,
    roundStartedAtMs: null,
    roundSeed: null,
    lossCheckAtMs: null,
    leaderActAtMs: nowMs,
    players,
  };
  return isLastRoundOfHill(state.round) ? withPlacesGiven(ended) : ended;
}

/** The places of the hill just over, among the people and the computer jumpers together. */
function withPlacesGiven(state: RoomState): RoomState {
  const field = [...state.players, ...state.computers];
  return {
    ...state,
    players: withHillPlaces(state.players, field),
    computers: withHillPlaces(state.computers, field),
  };
}

/** Whether a computer jumper has yet to jump in the running round. */
const computerPending = (state: RoomState): boolean =>
  state.computers.some((computer) => jumpAt(computer, state.round) === null);

/** Ends a running round once nobody holds it up any more or its deadline has come. */
export function finishRoundIfDone(state: RoomState, nowMs: number): RoomState {
  if (state.phase !== "round") return state;
  const deadline = roundDeadlineMs(state);
  if (deadline !== null && nowMs >= deadline) return endRound(state, nowMs);
  const round = state.round;
  const pending = state.players.some((player) => isPending(player, round, nowMs)) || computerPending(state);
  return pending ? state : endRound(state, nowMs);
}

export function startRound(state: RoomState, round: number, nowMs: number, seed: number): RoomState {
  return {
    ...state,
    phase: "round",
    nextRoundAtMs: null,
    round,
    roundStartedAtMs: nowMs,
    roundSeed: seed,
    lossCheckAtMs: nowMs + ROOM.LOSS_CHECK_MS,
    leaderActAtMs: nowMs,
    players: state.players.map((player) => ({
      ...player,
      // The first round of a hill opens it: the jumps of the hill before go.
      jumps: roundOnHill(round) === 1 ? noJumps() : player.jumps,
      holdUntilMs: null,
      ready: false,
      readyAtMs: null,
    })),
  };
}

export function expiredHolds(state: RoomState, nowMs: number): RoomState {
  const expired = state.players.some((player) => player.holdUntilMs !== null && nowMs >= player.holdUntilMs);
  if (!expired) return state;
  return {
    ...state,
    players: state.players.map((player) =>
      player.holdUntilMs !== null && nowMs >= player.holdUntilMs ? { ...player, holdUntilMs: null } : player,
    ),
  };
}
