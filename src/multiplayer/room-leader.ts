import { leaderOf } from "./room-observe";
import { nextRoundAt } from "./room-round";
import { ROOM } from "./room-rules";
import type { RoomPlayer, RoomState } from "./room";

const byJoin = (a: RoomPlayer, b: RoomPlayer): number => a.joinedAtMs - b.joinedAtMs;

const earliestConnected = (players: readonly RoomPlayer[], except: string | null = null): RoomPlayer | null =>
  players.filter((player) => player.connected && player.id !== except).toSorted(byJoin)[0] ?? null;

const earliestAny = (players: readonly RoomPlayer[], except: string | null = null): RoomPlayer | null =>
  players.filter((player) => player.id !== except).toSorted(byJoin)[0] ?? null;

/** The connected player after `id` in the order of the players, going round; null when there is no other. */
const nextConnected = (players: readonly RoomPlayer[], id: string | null): RoomPlayer | null => {
  const at = players.findIndex((player) => player.id === id);
  return [...players.slice(at + 1), ...players.slice(0, at)].find((player) => player.connected) ?? null;
};

/** The next leader when the leader leaves for good: the earliest connected, else the earliest left. */
export function successorOf(players: readonly RoomPlayer[]): RoomPlayer | null {
  return earliestConnected(players) ?? earliestAny(players);
}

export interface LeadershipChange {
  claim?: LeaderClaim;
  clearClaims?: boolean;
  /** For a leader chosen while disconnected: when that loss counts from. */
  lostAtMs?: number;
}

export interface LeaderClaim {
  player: string;
  lostAtMs: number;
}

/** Makes `id` the leader, resetting the leadership clocks and recording a claim if one is asked for. */
export function withLeader(state: RoomState, id: string, nowMs: number, change: LeadershipChange = {}): RoomState {
  const nextLeader = state.players.find((player) => player.id === id) ?? null;
  let reclaims = change.clearClaims === true ? [] : state.reclaims.filter((claim) => claim.player !== id);
  if (change.claim !== undefined) {
    reclaims = [...reclaims.filter((claim) => claim.player !== change.claim?.player), change.claim];
  }
  const lostAt = nextLeader?.connected === true ? null : (change.lostAtMs ?? nowMs);
  const silenced = state.silenced.includes(id) ? state.silenced.filter((player) => player !== id) : state.silenced;
  return {
    ...state,
    hostId: id,
    silenced,
    leaderLostAtMs: lostAt,
    leaderTakeoverAtMs: lostAt === null ? null : lostAt + ROOM.LEADER_TAKEOVER_MS,
    reclaims,
    leaderActAtMs: nowMs,
    nextRoundAtMs: state.phase === "between" ? nextRoundAt(state, nowMs) : state.nextRoundAtMs,
  };
}

/** Drops claims older than five minutes. */
function dropOldClaims(state: RoomState, nowMs: number): RoomState {
  const kept = state.reclaims.filter((claim) => nowMs - claim.lostAtMs <= ROOM.LEADER_RECLAIM_MS);
  return kept.length === state.reclaims.length ? state : { ...state, reclaims: kept };
}

/**
 * When the idle leader's lead passes: in the lobby or after the end with the others ready, and in a break that has no
 * countdown, which only the leader can end. Null when no such countdown runs.
 */
export function passLeaderAt(state: RoomState): number | null {
  if (state.phase === "round" || (state.phase === "between" && state.nextRoundAtMs !== null)) return null;
  const leader = leaderOf(state);
  if (leader?.connected !== true) return null;
  const others = state.players.filter((player) => player.id !== state.hostId && player.connected);
  if (others.length === 0) return null;
  if (state.phase === "between") return state.leaderActAtMs + ROOM.LEADER_IDLE_BREAK_MS;
  if (others.some((player) => !player.ready || player.readyAtMs === null)) return null;
  const since = Math.max(state.leaderActAtMs, ...others.map((player) => player.readyAtMs ?? state.leaderActAtMs));
  return since + ROOM.LEADER_PASS_MS;
}

/** Checks the lost leader's thirty seconds and the idle leader's countdown, changing the lead as they say. */
export function normalizeLeadership(state: RoomState, nowMs: number): RoomState {
  let next = dropOldClaims(state, nowMs);
  const leader = leaderOf(next);
  if (leader === null) return next;
  if (leader.connected) {
    if (next.leaderLostAtMs !== null || next.leaderTakeoverAtMs !== null) {
      next = { ...next, leaderLostAtMs: null, leaderTakeoverAtMs: null };
    }
  } else if (next.leaderTakeoverAtMs !== null && nowMs >= next.leaderTakeoverAtMs) {
    const candidate = earliestConnected(next.players, leader.id);
    if (candidate === null) {
      next = { ...next, leaderTakeoverAtMs: null };
    } else {
      const lostAtMs = next.leaderLostAtMs ?? next.leaderTakeoverAtMs - ROOM.LEADER_TAKEOVER_MS;
      next = withLeader(next, candidate.id, nowMs, { claim: { player: leader.id, lostAtMs } });
    }
  }
  const pass = passLeaderAt(next);
  if (pass !== null && nowMs >= pass) {
    const candidate = nextConnected(next.players, next.hostId);
    if (candidate !== null) next = withLeader(next, candidate.id, nowMs, { clearClaims: true });
  }
  return next;
}

/** Gives a returning former leader the lead back when still inside five minutes of the loss. */
export function reclaimLead(state: RoomState, player: string, nowMs: number): RoomState {
  if (player === state.hostId) return state;
  const claim = state.reclaims.find((one) => one.player === player);
  if (claim === undefined || nowMs - claim.lostAtMs > ROOM.LEADER_RECLAIM_MS) return state;
  const cleared = state.reclaims.filter((one) => one.player === player || one.lostAtMs <= claim.lostAtMs);
  return withLeader({ ...state, reclaims: cleared }, player, nowMs);
}
