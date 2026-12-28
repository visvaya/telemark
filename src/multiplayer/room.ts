import type { JumpCheck } from "../challenge/jump-check";
import { isTooFast } from "../challenge/jump-time";
import { isNameAllowed } from "../challenge/name-check";
import { isHillId } from "../game/competition";
import { cleanTeamName } from "../game/team-competition";
import { FLIGHT_PHASES, type FlightPhase, type RoomPhase, type RoomRefusal } from "./room-protocol";
import { leaderOf, listedFieldsOf } from "./room-observe";
import { ROOM, ROOM_ACCESS, readRoomCode, type RoomAccess } from "./room-rules";

export { listedFieldsOf, viewFor } from "./room-observe";

/** The jump of one player in one round, with the inputs kept out of every view. */
export interface RoomJump {
  inputs: string;
  distanceM: number;
  points: number;
  fell: boolean;
}

/** One player of a room as it is kept; no view carries its hash. */
export interface RoomPlayer {
  /** The hash of the player's key; no view carries it. */
  id: string;
  /** A short id made by the room, in join order and not from the hash. */
  shortId: string;
  name: string;
  connected: boolean;
  disconnectedAtMs: number | null;
  /** While a lost connection holds up the running round: until when it does. */
  holdUntilMs: number | null;
  ready: boolean;
  /** When the player last became ready; null while not ready. */
  readyAtMs: number | null;
  joinedAtMs: number;
  /** The first round the player takes part in; later than the running one for a late arrival. */
  joinsFromRound: number;
  /** One jump per round of the room, null for a round the player did not jump. */
  jumps: readonly (RoomJump | null)[];
  /** Keyed hash of the network the player came from, never the address. */
  network: string | null;
}

/** A banned player: the key hash, maybe the keyed network hash, and the short id the leader sees. */
interface RoomBan {
  /** The short id shown to the leader and given back to `unban`. */
  id: string;
  name: string;
  /** The hash of the banned player's key. */
  player: string;
  /** Keyed hash of the network the ban covers, or null for a ban of the key only. */
  network: string | null;
  bannedAtMs: number;
}

/** A former leader who may take the lead back if they return soon enough. */
interface LeaderClaim {
  player: string;
  lostAtMs: number;
}

/** What a room has been granted and has really written. */
interface RoomMeter {
  /** Rows granted to the room so far that have not been withdrawn. */
  granted: number;
  /** Rows the room has written: its row and its alarms. */
  spent: number;
  /** The UTC day of the latest grant. */
  day: number;
}

/** Everything a room keeps, as plain JSON that can be stored between two events. */
export interface RoomState {
  schemaVersion: typeof ROOM.SCHEMA_VERSION;
  /** The random id under which this room and its list row are known. */
  id: string;
  code: string;
  access: RoomAccess;
  /** The name given when the room was made, or null to be named after its leader. */
  name: string | null;
  places: number;
  createdAtMs: number;
  phase: RoomPhase;
  ended: boolean;
  hillId: string;
  /** The player who leads the room now. */
  hostId: string | null;
  /** When the leader's connection was lost; null while the leader is connected. */
  leaderLostAtMs: number | null;
  /** When the lead passes to the next connected player; null when no countdown is running or it has ended. */
  leaderTakeoverAtMs: number | null;
  /** Former leaders who may take the lead back within their five minutes. */
  reclaims: readonly LeaderClaim[];
  /** The last act of the leader, which restarts the sixty seconds. */
  leaderActAtMs: number;
  /** Between the rounds: when the next one starts by itself; null otherwise. */
  nextRoundAtMs: number | null;
  /** The round running or last run; 0 in the lobby. */
  round: number;
  roundStartedAtMs: number | null;
  roundSeed: number | null;
  lastActivityMs: number;
  nextPlayerNumber: number;
  /** In join order. */
  players: readonly RoomPlayer[];
  /** In ban order; the oldest are forgotten when full. */
  bans: readonly RoomBan[];
  /** Hashes of keys that have been in the room, so a network ban does not shut them out. */
  seen: readonly string[];
  meter: RoomMeter;
  /** When the host's alarm is set, as last written by the room; null before it is set. */
  alarmAtMs: number | null;
  /** When a running round next looks for lost connections; null outside a round. */
  lossCheckAtMs: number | null;
  /** Failed attempts to delete the ended room, for the wait before the next try. */
  deleteFailures: number;
  /** Random key with which the room hashes networks; it goes with the room. */
  networkKey: string;
  /** Changes whenever something the list shows changes. */
  listedRevision: number;
  /** When the room next renews its list row; null while it is hidden. */
  listRenewAtMs: number | null;
}

/** The clock, the draw of a new seed and the challenge revision come from the caller; nothing is read from globals. */
export interface RoomDeps {
  nowMs: number;
  /** The seed of a round started by this event, or a draw to ignore. */
  newSeed: number;
  /** The challenge revision this server runs, `CHALLENGE_REVISION`. */
  revision: number;
  /** Checks a jump of the room's hill and seed, as the daily challenge does. */
  checkJump: (hillId: string, seed: number, inputs: string) => JumpCheck;
  /** Whether the server can compute jumps on this hill. */
  isHill: (hillId: string) => boolean;
  /** The number of frames in the encoded input, or null when it cannot be read. */
  framesOf: (inputs: string) => number | null;
  /** True when the list has no room left for a new listed room. */
  listFull?: boolean;
}

/** What the game and the server's own clock say to the room. */
export type RoomEvent =
  | {
      type: "hello";
      player: string;
      name: string;
      revision: number;
      protocol: number;
      /** Keyed hash of the network the connection came from, never the address. */
      network?: string | null;
    }
  | { type: "ready"; player: string; ready: boolean }
  | { type: "settings"; player: string; hillId: string }
  | { type: "start"; player: string }
  | { type: "phase"; player: string; phase: FlightPhase; round: number; from: FlightPhase }
  | { type: "jump"; player: string; round: number; inputs: string }
  | { type: "rematch"; player: string }
  | { type: "leave"; player: string }
  | { type: "access"; player: string; access: RoomAccess }
  | { type: "newCode"; player: string; code: string }
  | { type: "remove"; player: string; id: string }
  | { type: "ban"; player: string; id: string; network?: boolean }
  | { type: "unban"; player: string; id: string }
  | { type: "disconnect"; player: string; lostAtMs?: number }
  | { type: "tick" };

export interface RoomDecision {
  state: RoomState;
  refused: RoomRefusal | null;
}

export interface RoomOptions {
  id?: string;
  access?: RoomAccess;
  name?: string | null;
  places?: number;
  networkKey?: string;
}

/** A new, empty room in its lobby, with its hill and the time its idle wait counts from. */
export function createRoom(code: string, hillId: string, nowMs: number, options: RoomOptions = {}): RoomState {
  const normal = readRoomCode(code);
  if (normal === null) throw new Error("a room code has six characters of the room alphabet");
  if (!isHillId(hillId)) throw new Error("a room needs a hill");
  const access = options.access ?? "hidden";
  if (!ROOM_ACCESS.includes(access)) throw new Error("unknown room access");
  const places = options.places ?? ROOM.DEFAULT_PLACES;
  if (!Number.isInteger(places) || places < 1 || places > ROOM.MAX_PLAYERS) throw new Error("a room needs places");
  const listed = access !== "hidden";
  return {
    schemaVersion: ROOM.SCHEMA_VERSION,
    id: options.id ?? "0".repeat(ROOM.ID_CHARS),
    code: normal,
    access,
    name: options.name ?? null,
    places,
    createdAtMs: nowMs,
    phase: "lobby",
    ended: false,
    hillId,
    hostId: null,
    leaderLostAtMs: null,
    leaderTakeoverAtMs: null,
    reclaims: [],
    leaderActAtMs: nowMs,
    nextRoundAtMs: null,
    round: 0,
    roundStartedAtMs: null,
    roundSeed: null,
    lastActivityMs: nowMs,
    nextPlayerNumber: 1,
    players: [],
    bans: [],
    seen: [],
    meter: { granted: 0, spent: 0, day: 0 },
    alarmAtMs: null,
    lossCheckAtMs: null,
    deleteFailures: 0,
    networkKey: options.networkKey ?? "0".repeat(64),
    listedRevision: listed ? 1 : 0,
    listRenewAtMs: listed ? nowMs + ROOM.LIST_RENEW_MS : null,
  };
}

const refuse = (state: RoomState, refused: RoomRefusal): RoomDecision => ({ state, refused });

const noJumps = (): (RoomJump | null)[] => Array.from({ length: ROOM.ROUND_COUNT }, () => null);

const roundDeadlineMs = (state: RoomState): number | null =>
  state.roundStartedAtMs === null ? null : state.roundStartedAtMs + ROOM.ROUND_MS;

const isParticipant = (player: RoomPlayer, round: number): boolean => player.joinsFromRound <= round;

const jumpAt = (player: RoomPlayer, round: number): RoomJump | null => player.jumps[round - 1] ?? null;

/** Whether a participant has not jumped and still holds up the end of the round. */
function isPending(player: RoomPlayer, round: number, nowMs: number): boolean {
  if (!isParticipant(player, round) || jumpAt(player, round) !== null) return false;
  if (player.connected) return true;
  return player.holdUntilMs !== null && nowMs < player.holdUntilMs;
}

function withPlayer(state: RoomState, id: string, change: (player: RoomPlayer) => RoomPlayer): RoomState {
  return { ...state, players: state.players.map((player) => (player.id === id ? change(player) : player)) };
}

function connectedPlayer(state: RoomState, id: string): RoomPlayer | null {
  const player = state.players.find((one) => one.id === id);
  return player?.connected === true ? player : null;
}

const byJoin = (a: RoomPlayer, b: RoomPlayer): number => a.joinedAtMs - b.joinedAtMs;

const earliestConnected = (players: readonly RoomPlayer[], except: string | null = null): RoomPlayer | null =>
  players.filter((player) => player.connected && player.id !== except).toSorted(byJoin)[0] ?? null;

const earliestAny = (players: readonly RoomPlayer[], except: string | null = null): RoomPlayer | null =>
  players.filter((player) => player.id !== except).toSorted(byJoin)[0] ?? null;

const listedContent = (state: RoomState): string => JSON.stringify(listedFieldsOf(state));

interface LeadershipChange {
  claim?: LeaderClaim;
  clearClaims?: boolean;
  /** For a leader chosen while disconnected: when that loss counts from. */
  lostAtMs?: number;
}

/** Makes `id` the leader, resetting the leadership clocks and recording a claim if one is asked for. */
function withLeader(state: RoomState, id: string, nowMs: number, change: LeadershipChange = {}): RoomState {
  const nextLeader = state.players.find((player) => player.id === id) ?? null;
  let reclaims = change.clearClaims === true ? [] : state.reclaims.filter((claim) => claim.player !== id);
  if (change.claim !== undefined) {
    reclaims = [...reclaims.filter((claim) => claim.player !== change.claim?.player), change.claim];
  }
  const lostAt = nextLeader?.connected === true ? null : (change.lostAtMs ?? nowMs);
  return {
    ...state,
    hostId: id,
    leaderLostAtMs: lostAt,
    leaderTakeoverAtMs: lostAt === null ? null : lostAt + ROOM.LEADER_TAKEOVER_MS,
    reclaims,
    leaderActAtMs: nowMs,
    nextRoundAtMs: state.phase === "between" ? nowMs + ROOM.NEXT_ROUND_MS : state.nextRoundAtMs,
  };
}

/** Drops claims older than five minutes. */
function dropOldClaims(state: RoomState, nowMs: number): RoomState {
  const kept = state.reclaims.filter((claim) => nowMs - claim.lostAtMs <= ROOM.LEADER_RECLAIM_MS);
  return kept.length === state.reclaims.length ? state : { ...state, reclaims: kept };
}

/** Checks the lost leader's thirty seconds and the idle leader's sixty seconds, changing the lead as they say. */
function normalizeLeadership(state: RoomState, nowMs: number): RoomState {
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
    const candidate = earliestConnected(next.players, next.hostId);
    if (candidate !== null) next = withLeader(next, candidate.id, nowMs, { clearClaims: true });
  }
  return next;
}

/** When the idle leader's lead passes in the lobby or after the end; null when no such countdown runs. */
function passLeaderAt(state: RoomState): number | null {
  if (state.phase !== "lobby" && state.phase !== "finished") return null;
  const leader = leaderOf(state);
  if (leader?.connected !== true) return null;
  const others = state.players.filter((player) => player.id !== state.hostId && player.connected);
  if (others.length === 0 || others.some((player) => !player.ready || player.readyAtMs === null)) return null;
  const since = Math.max(state.leaderActAtMs, ...others.map((player) => player.readyAtMs ?? state.leaderActAtMs));
  return since + ROOM.LEADER_PASS_MS;
}

/** Gives a returning former leader the lead back when still inside five minutes of the loss. */
function reclaimLead(state: RoomState, player: string, nowMs: number): RoomState {
  if (player === state.hostId) return state;
  const claim = state.reclaims.find((one) => one.player === player);
  if (claim === undefined || nowMs - claim.lostAtMs > ROOM.LEADER_RECLAIM_MS) return state;
  return withLeader(state, player, nowMs);
}

function endRound(state: RoomState, nowMs: number): RoomState {
  const phase: RoomPhase = state.round >= ROOM.ROUND_COUNT ? "finished" : "between";
  return {
    ...state,
    phase,
    nextRoundAtMs: phase === "between" ? nowMs + ROOM.NEXT_ROUND_MS : null,
    roundStartedAtMs: null,
    roundSeed: null,
    lossCheckAtMs: null,
    players: state.players.map((player) => (player.holdUntilMs === null ? player : { ...player, holdUntilMs: null })),
  };
}

/** Ends a running round once nobody holds it up any more or its deadline has come. */
function finishRoundIfDone(state: RoomState, nowMs: number): RoomState {
  if (state.phase !== "round") return state;
  const deadline = roundDeadlineMs(state);
  if (deadline !== null && nowMs >= deadline) return endRound(state, nowMs);
  const round = state.round;
  return state.players.some((player) => isPending(player, round, nowMs)) ? state : endRound(state, nowMs);
}

function startRound(state: RoomState, round: number, nowMs: number, seed: number): RoomState {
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
      holdUntilMs: null,
      ready: false,
      readyAtMs: null,
    })),
  };
}

function expiredHolds(state: RoomState, nowMs: number): RoomState {
  const expired = state.players.some((player) => player.holdUntilMs !== null && nowMs >= player.holdUntilMs);
  if (!expired) return state;
  return {
    ...state,
    players: state.players.map((player) =>
      player.holdUntilMs !== null && nowMs >= player.holdUntilMs ? { ...player, holdUntilMs: null } : player,
    ),
  };
}

/** Renews the room's activity time when a minute has passed since the last renewal; otherwise keeps the state. */
function renewActivity(state: RoomState, nowMs: number): RoomState {
  return nowMs - state.lastActivityMs >= ROOM.ACTIVITY_RENEW_MS ? { ...state, lastActivityMs: nowMs } : state;
}

const isBannedKey = (state: RoomState, player: string): boolean => state.bans.some((ban) => ban.player === player);

const isBannedNetwork = (state: RoomState, player: string, network: string | null): boolean => {
  if (network === null) return false;
  const known = state.seen.includes(player) || state.players.some((one) => one.id === player);
  return !known && state.bans.some((ban) => ban.network === network);
};

/** Remembers a key that was in the room, keeping the newest ones when the bound is reached. */
function rememberSeen(state: RoomState, player: string): RoomState {
  if (state.seen.includes(player)) return state;
  const seen =
    state.seen.length >= ROOM.MAX_SEEN_KEYS
      ? [...state.seen.slice(state.seen.length - ROOM.MAX_SEEN_KEYS + 1), player]
      : [...state.seen, player];
  return { ...state, seen };
}

/** The next leader when the leader leaves for good: the earliest connected, else the earliest left. */
function successorOf(players: readonly RoomPlayer[]): RoomPlayer | null {
  return earliestConnected(players) ?? earliestAny(players);
}

interface HelloInfo {
  id: string;
  name: string;
  network: string | null;
}

function returningHello(state: RoomState, info: HelloInfo, nowMs: number): RoomDecision {
  const { id, name, network } = info;
  const returning = state.players.find((player) => player.id === id);
  if (returning === undefined) throw new Error("the returning player is not in the room");
  const unchanged =
    returning.name === name &&
    returning.connected &&
    returning.disconnectedAtMs === null &&
    returning.holdUntilMs === null &&
    returning.network === network &&
    state.seen.includes(id);
  if (unchanged) return { state, refused: null };
  let next = withPlayer(state, id, (player) => ({
    ...player,
    name,
    connected: true,
    disconnectedAtMs: null,
    holdUntilMs: null,
    network,
  }));
  next = rememberSeen(next, id);
  const leader = leaderOf(next);
  const due =
    leader !== null &&
    !leader.connected &&
    next.leaderLostAtMs !== null &&
    nowMs >= next.leaderLostAtMs + ROOM.LEADER_TAKEOVER_MS &&
    (next.leaderTakeoverAtMs === null || nowMs >= next.leaderTakeoverAtMs);
  if (next.hostId === id && next.leaderLostAtMs !== null) {
    next = { ...next, leaderLostAtMs: null, leaderTakeoverAtMs: null };
  } else if (due && next.hostId !== id) {
    const lostAtMs = next.leaderLostAtMs ?? nowMs;
    const oldLeader = next.hostId;
    const change = oldLeader === null ? {} : { claim: { player: oldLeader, lostAtMs } };
    next = withLeader(next, id, nowMs, change);
  } else {
    next = reclaimLead(next, id, nowMs);
  }
  return { state: renewActivity(next, nowMs), refused: null };
}

/** Makes room for a new player: refuses a full room or drops the longest lost player in the lobby. */
function placeForNewcomer(
  state: RoomState,
  nowMs: number,
): { players: readonly RoomPlayer[]; hostId: string | null } | { refused: "full" } {
  if (state.players.length < state.places) return { players: state.players, hostId: state.hostId };
  if (state.phase !== "lobby") return { refused: "full" };
  const stale = state.players
    .filter(
      (player) =>
        !player.connected &&
        player.disconnectedAtMs !== null &&
        nowMs - player.disconnectedAtMs > ROOM.LOBBY_DISCONNECT_MS,
    )
    .toSorted((a, b) => (a.disconnectedAtMs ?? 0) - (b.disconnectedAtMs ?? 0))[0];
  if (stale === undefined) return { refused: "full" };
  const players = state.players.filter((player) => player.id !== stale.id);
  if (state.hostId !== stale.id) return { players, hostId: state.hostId };
  return { players, hostId: successorOf(players)?.id ?? null };
}

/** The host of a newly added player: the newcomer when nobody led, the stand-in when the lost host's 30 s are over. */
function hostForNewcomer(state: RoomState, hostId: string | null, id: string, nowMs: number): RoomState {
  if (hostId === null) return withLeader({ ...state, hostId: id }, id, nowMs, { clearClaims: true });
  if (hostId !== state.hostId) return { ...state, hostId };
  const oldHost = state.players.find((one) => one.id === state.hostId);
  if (oldHost === undefined || oldHost.connected) return state;
  const deadline = state.leaderTakeoverAtMs ?? (state.leaderLostAtMs ?? nowMs) + ROOM.LEADER_TAKEOVER_MS;
  const due = state.leaderTakeoverAtMs === null || nowMs >= deadline;
  if (!due) return state;
  const lostAt = state.leaderLostAtMs ?? deadline - ROOM.LEADER_TAKEOVER_MS;
  return withLeader(state, id, nowMs, { claim: { player: oldHost.id, lostAtMs: lostAt } });
}

function newHello(state: RoomState, info: HelloInfo, nowMs: number): RoomDecision {
  const place = placeForNewcomer(state, nowMs);
  if ("refused" in place) return refuse(state, place.refused);
  const joinsFromRound = state.phase === "lobby" ? 1 : state.round + 1;
  const player: RoomPlayer = {
    id: info.id,
    shortId: `p${state.nextPlayerNumber}`,
    name: info.name,
    connected: true,
    disconnectedAtMs: null,
    holdUntilMs: null,
    ready: false,
    readyAtMs: null,
    joinedAtMs: nowMs,
    joinsFromRound,
    jumps: noJumps(),
    network: info.network,
  };
  let next: RoomState = {
    ...state,
    players: [...place.players, player],
    nextPlayerNumber: state.nextPlayerNumber + 1,
    seen: rememberSeen(state, info.id).seen,
  };
  next = hostForNewcomer(next, place.hostId, info.id, nowMs);
  return { state: renewActivity(next, nowMs), refused: null };
}

function hello(state: RoomState, event: Extract<RoomEvent, { type: "hello" }>, deps: RoomDeps): RoomDecision {
  const { nowMs } = deps;
  const name = cleanTeamName(event.name);
  if (name === undefined || !isNameAllowed(name)) return refuse(state, "badName");
  if (event.revision !== deps.revision || event.protocol !== ROOM.PROTOCOL) return refuse(state, "otherRevision");
  const info: HelloInfo = { id: event.player, name, network: event.network ?? null };
  if (isBannedKey(state, info.id) || isBannedNetwork(state, info.id, info.network)) return refuse(state, "banned");
  return state.players.some((player) => player.id === info.id)
    ? returningHello(state, info, nowMs)
    : newHello(state, info, nowMs);
}

function jumpOfPlayer(state: RoomState, event: Extract<RoomEvent, { type: "jump" }>, deps: RoomDeps): RoomDecision {
  const nowMs = deps.nowMs;
  const player = connectedPlayer(state, event.player);
  if (player === null) return refuse(state, "notInRoom");
  if (state.phase !== "round") return refuse(state, "wrongPhase");
  if (event.round !== state.round) return refuse(state, "wrongRound");
  if (!isParticipant(player, state.round)) return refuse(state, "notParticipant");
  const roundIndex = event.round - 1;
  const known = player.jumps[roundIndex] ?? null;
  if (known !== null) {
    return known.inputs === event.inputs ? { state, refused: null } : refuse(state, "alreadyJumped");
  }
  const deadline = roundDeadlineMs(state);
  if (deadline !== null && nowMs >= deadline) return refuse(state, "late");
  const seed = state.roundSeed;
  const startedMs = state.roundStartedAtMs;
  if (seed === null || startedMs === null) return refuse(state, "wrongPhase");
  const elapsedMs = nowMs - startedMs;
  const frames = deps.framesOf(event.inputs);
  if (frames !== null && isTooFast(frames, elapsedMs)) return refuse(state, "tooFast");
  const check = deps.checkJump(state.hillId, seed, event.inputs);
  if (!check.ok) return refuse(state, "badInputs");
  const { distanceM, points, fell, frames: jumpFrames } = check.jump;
  if (isTooFast(jumpFrames, elapsedMs)) return refuse(state, "tooFast");
  const jump: RoomJump = { inputs: event.inputs, distanceM, points, fell };
  const next = withPlayer(state, event.player, (current) => ({
    ...current,
    holdUntilMs: null,
    jumps: current.jumps.map((stored, i) => (i === roundIndex ? jump : stored)),
  }));
  return { state: renewActivity(finishRoundIfDone(next, nowMs), nowMs), refused: null };
}

/** Removes a player from the room, handing the lead on if it was theirs, and ends a round that loses its last hold. */
function removePlayer(state: RoomState, playerId: string, nowMs: number): RoomState {
  const remaining = state.players.filter((one) => one.id !== playerId);
  if (remaining.length === 0) {
    return renewActivity(
      {
        ...state,
        ended: true,
        listRenewAtMs: null,
        phase: "lobby",
        nextRoundAtMs: null,
        round: 0,
        roundStartedAtMs: null,
        roundSeed: null,
        lossCheckAtMs: null,
        players: [],
        hostId: null,
        leaderLostAtMs: null,
        leaderTakeoverAtMs: null,
        reclaims: state.reclaims.filter((claim) => claim.player !== playerId),
      },
      nowMs,
    );
  }
  let next: RoomState = { ...state, players: remaining };
  if (state.hostId === playerId) {
    next = { ...next, reclaims: next.reclaims.filter((claim) => claim.player !== playerId) };
    const successor = successorOf(remaining);
    if (successor === null) next = { ...next, hostId: null };
    else next = withLeader(next, successor.id, nowMs, { lostAtMs: nowMs });
  } else {
    next = { ...next, reclaims: next.reclaims.filter((claim) => claim.player !== playerId) };
  }
  return renewActivity(finishRoundIfDone(next, nowMs), nowMs);
}

function leave(state: RoomState, player: string, nowMs: number): RoomDecision {
  if (!state.players.some((one) => one.id === player)) return refuse(state, "notInRoom");
  return { state: removePlayer(state, player, nowMs), refused: null };
}

function phaseEvent(state: RoomState, event: Extract<RoomEvent, { type: "phase" }>, nowMs: number): RoomDecision {
  const player = connectedPlayer(state, event.player);
  if (player === null) return refuse(state, "notInRoom");
  if (state.phase !== "round") return refuse(state, "wrongPhase");
  if (event.round !== state.round) return refuse(state, "wrongRound");
  if (!isParticipant(player, state.round)) return refuse(state, "notParticipant");
  const deadline = roundDeadlineMs(state);
  if (deadline !== null && nowMs >= deadline) return refuse(state, "late");
  if (FLIGHT_PHASES.indexOf(event.phase) < FLIGHT_PHASES.indexOf(event.from)) return refuse(state, "phaseBackwards");
  return { state, refused: null };
}

function readyEvent(state: RoomState, event: Extract<RoomEvent, { type: "ready" }>, nowMs: number): RoomDecision {
  const player = connectedPlayer(state, event.player);
  if (player === null) return refuse(state, "notInRoom");
  if (state.phase !== "lobby" && state.phase !== "finished") return refuse(state, "wrongPhase");
  if (player.ready === event.ready) return { state, refused: null };
  const next = withPlayer(state, event.player, (current) => ({
    ...current,
    ready: event.ready,
    readyAtMs: event.ready ? nowMs : null,
  }));
  return { state: renewActivity(next, nowMs), refused: null };
}

function settingsEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "settings" }>,
  deps: RoomDeps,
): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (state.phase !== "lobby") return refuse(state, "wrongPhase");
  if (!deps.isHill(event.hillId)) return refuse(state, "badHill");
  if (state.hillId === event.hillId) return { state, refused: null };
  return { state: renewActivity({ ...state, hillId: event.hillId }, deps.nowMs), refused: null };
}

function startEvent(state: RoomState, event: Extract<RoomEvent, { type: "start" }>, deps: RoomDeps): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (state.phase !== "lobby" && state.phase !== "between") return refuse(state, "wrongPhase");
  const round = state.phase === "lobby" ? 1 : state.round + 1;
  if (round > ROOM.ROUND_COUNT) return refuse(state, "wrongPhase");
  const started = startRound(state, round, deps.nowMs, deps.newSeed);
  return { state: renewActivity(started, deps.nowMs), refused: null };
}

function rematchEvent(state: RoomState, event: Extract<RoomEvent, { type: "rematch" }>, nowMs: number): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (state.phase !== "finished") return refuse(state, "wrongPhase");
  const next = {
    ...state,
    phase: "lobby" as const,
    nextRoundAtMs: null,
    round: 0,
    roundStartedAtMs: null,
    roundSeed: null,
    lossCheckAtMs: null,
    leaderActAtMs: nowMs,
    players: state.players.map((player) => ({
      ...player,
      ready: false,
      readyAtMs: null,
      joinsFromRound: 1,
      holdUntilMs: null,
      jumps: noJumps(),
    })),
  };
  return { state: renewActivity(next, nowMs), refused: null };
}

function accessEvent(state: RoomState, event: Extract<RoomEvent, { type: "access" }>, deps: RoomDeps): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (event.access === state.access) return { state, refused: null };
  if (state.access === "hidden" && event.access !== "hidden" && deps.listFull === true)
    return refuse(state, "listFull");
  const listed = event.access !== "hidden";
  return {
    state: renewActivity(
      { ...state, access: event.access, listRenewAtMs: listed ? deps.nowMs + ROOM.LIST_RENEW_MS : null },
      deps.nowMs,
    ),
    refused: null,
  };
}

function newCodeEvent(state: RoomState, event: Extract<RoomEvent, { type: "newCode" }>, nowMs: number): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  const code = readRoomCode(event.code);
  if (code === null) return refuse(state, "failed");
  if (code === state.code) return { state, refused: null };
  return { state: renewActivity({ ...state, code }, nowMs), refused: null };
}

function targetPlayer(
  state: RoomState,
  actor: string,
  shortId: string,
): { player: RoomPlayer } | { refused: RoomRefusal } {
  if (connectedPlayer(state, actor) === null) return { refused: "notInRoom" };
  if (state.hostId !== actor) return { refused: "notHost" };
  const target = state.players.find((player) => player.shortId === shortId);
  if (target === undefined) return { refused: "notInRoom" };
  if (target.id === actor) return { refused: "notSelf" };
  return { player: target };
}

function removeEvent(state: RoomState, event: Extract<RoomEvent, { type: "remove" }>, nowMs: number): RoomDecision {
  const target = targetPlayer(state, event.player, event.id);
  if ("refused" in target) return refuse(state, target.refused);
  return { state: removePlayer(state, target.player.id, nowMs), refused: null };
}

function banEvent(state: RoomState, event: Extract<RoomEvent, { type: "ban" }>, nowMs: number): RoomDecision {
  const target = targetPlayer(state, event.player, event.id);
  if ("refused" in target) return refuse(state, target.refused);
  let next = removePlayer(state, target.player.id, nowMs);
  const ban: RoomBan = {
    id: target.player.shortId,
    name: target.player.name,
    player: target.player.id,
    network: (event.network ?? true) ? target.player.network : null,
    bannedAtMs: nowMs,
  };
  const kept = next.bans.length >= ROOM.MAX_BANS ? next.bans.slice(next.bans.length - ROOM.MAX_BANS + 1) : next.bans;
  next = { ...next, bans: [...kept, ban] };
  return { state: next, refused: null };
}

function unbanEvent(state: RoomState, event: Extract<RoomEvent, { type: "unban" }>, nowMs: number): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (!state.bans.some((ban) => ban.id === event.id)) return refuse(state, "notInRoom");
  return {
    state: renewActivity({ ...state, bans: state.bans.filter((ban) => ban.id !== event.id) }, nowMs),
    refused: null,
  };
}

function disconnectEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "disconnect" }>,
  nowMs: number,
): RoomDecision {
  const player = state.players.find((one) => one.id === event.player);
  if (player?.connected !== true) return { state, refused: null };
  const holdsRound =
    state.phase === "round" && isParticipant(player, state.round) && jumpAt(player, state.round) === null;
  const holdFromMs = event.lostAtMs ?? nowMs;
  let next = withPlayer(state, event.player, (current) => ({
    ...current,
    connected: false,
    disconnectedAtMs: nowMs,
    holdUntilMs: holdsRound ? holdFromMs + ROOM.ROUND_DISCONNECT_MS : null,
  }));
  if (next.hostId === event.player) {
    next = { ...next, leaderLostAtMs: nowMs, leaderTakeoverAtMs: nowMs + ROOM.LEADER_TAKEOVER_MS };
  }
  return { state: renewActivity(finishRoundIfDone(next, nowMs), nowMs), refused: null };
}

function tickEvent(state: RoomState, deps: RoomDeps): RoomDecision {
  const nowMs = deps.nowMs;
  let next = state;
  if (next.phase === "round") next = finishRoundIfDone(expiredHolds(next, nowMs), nowMs);
  if (next.phase === "between" && next.nextRoundAtMs !== null && nowMs >= next.nextRoundAtMs) {
    const leader = leaderOf(next);
    if (leader?.connected === true) {
      next = renewActivity(startRound(next, next.round + 1, nowMs, deps.newSeed), nowMs);
    }
  }
  if (next.phase === "round" && next.lossCheckAtMs !== null && nowMs >= next.lossCheckAtMs) {
    next = { ...next, lossCheckAtMs: nowMs + ROOM.LOSS_CHECK_MS };
  }
  if (next.access !== "hidden" && next.listRenewAtMs !== null && nowMs >= next.listRenewAtMs) {
    next = { ...next, listRenewAtMs: nowMs + ROOM.LIST_RENEW_MS };
  }
  return { state: next, refused: null };
}

/** Whether an accepted event is an act of the leader that restarts the sixty seconds. */
function isLeaderAct(event: RoomEvent): boolean {
  return (
    event.type === "ready" ||
    event.type === "settings" ||
    event.type === "start" ||
    event.type === "rematch" ||
    event.type === "access" ||
    event.type === "newCode" ||
    event.type === "remove" ||
    event.type === "ban" ||
    event.type === "unban"
  );
}

function touchLeaderAct(state: RoomState, event: RoomEvent, before: RoomState, nowMs: number): RoomState {
  if (!isLeaderAct(event) || !("player" in event) || event.player !== before.hostId) return state;
  if (state.phase === "between") return { ...state, leaderActAtMs: nowMs, nextRoundAtMs: nowMs + ROOM.NEXT_ROUND_MS };
  if (state.phase === "lobby" || state.phase === "finished") {
    const others = state.players.filter((player) => player.id !== state.hostId && player.connected && player.ready);
    if (others.length > 0) return { ...state, leaderActAtMs: nowMs };
  }
  return state;
}

/** The room after one event: a new state and the refusal, if any, with a refused event leaving the state as it was. */
export function decide(state: RoomState, event: RoomEvent, deps: RoomDeps): RoomDecision {
  const nowMs = deps.nowMs;
  const resolved = normalizeLeadership(state, nowMs);
  if (!resolved.ended && nowMs >= resolved.lastActivityMs + ROOM.IDLE_ROOM_MS) {
    const ended = { ...resolved, ended: true, listRenewAtMs: null };
    const decision =
      event.type === "tick" || event.type === "disconnect" ? { state: ended, refused: null } : refuse(ended, "ended");
    return finalize(state, decision, event, deps);
  }
  if (resolved.ended) {
    const decision =
      event.type === "tick" || event.type === "disconnect"
        ? { state: resolved, refused: null }
        : refuse(resolved, "ended");
    return finalize(state, decision, event, deps);
  }
  let decision: RoomDecision;
  switch (event.type) {
    case "hello":
      decision = hello(resolved, event, deps);
      break;
    case "ready":
      decision = readyEvent(resolved, event, nowMs);
      break;
    case "settings":
      decision = settingsEvent(resolved, event, deps);
      break;
    case "start":
      decision = startEvent(resolved, event, deps);
      break;
    case "phase":
      decision = phaseEvent(resolved, event, nowMs);
      break;
    case "jump":
      decision = jumpOfPlayer(resolved, event, deps);
      break;
    case "rematch":
      decision = rematchEvent(resolved, event, nowMs);
      break;
    case "leave":
      decision = leave(resolved, event.player, nowMs);
      break;
    case "access":
      decision = accessEvent(resolved, event, deps);
      break;
    case "newCode":
      decision = newCodeEvent(resolved, event, nowMs);
      break;
    case "remove":
      decision = removeEvent(resolved, event, nowMs);
      break;
    case "ban":
      decision = banEvent(resolved, event, nowMs);
      break;
    case "unban":
      decision = unbanEvent(resolved, event, nowMs);
      break;
    case "disconnect":
      decision = disconnectEvent(resolved, event, nowMs);
      break;
    case "tick":
      decision = tickEvent(resolved, deps);
      break;
    default:
      decision = refuse(resolved, "ended");
  }
  return finalize(state, decision, event, deps);
}

/** Keeps the listed revision and renewal time in step with what the list shows. */
function finalize(previous: RoomState, decision: RoomDecision, event: RoomEvent, deps: RoomDeps): RoomDecision {
  let next = decision.state;
  if (decision.refused === null) next = touchLeaderAct(next, event, previous, deps.nowMs);
  if (next.access === "hidden" && next.listRenewAtMs !== null) next = { ...next, listRenewAtMs: null };
  if (next !== previous && !previous.ended && !next.ended && listedContent(previous) !== listedContent(next)) {
    next = { ...next, listedRevision: previous.listedRevision + 1 };
    if (next.access !== "hidden") next = { ...next, listRenewAtMs: deps.nowMs + ROOM.LIST_RENEW_MS };
  }
  return { state: next, refused: decision.refused };
}

/** When the server next needs a tick: deadlines, the leadership clocks, the list renewal and the idle end. */
export function nextWakeMs(state: RoomState): number | null {
  if (state.ended) return null;
  let wake = state.lastActivityMs + ROOM.IDLE_ROOM_MS;
  if (state.leaderTakeoverAtMs !== null) wake = Math.min(wake, state.leaderTakeoverAtMs);
  const pass = passLeaderAt(state);
  if (pass !== null) wake = Math.min(wake, pass);
  if (state.phase === "between" && state.nextRoundAtMs !== null && leaderOf(state)?.connected === true) {
    wake = Math.min(wake, state.nextRoundAtMs);
  }
  if (state.access !== "hidden" && state.listRenewAtMs !== null) wake = Math.min(wake, state.listRenewAtMs);
  if (state.phase !== "round") return wake;
  const deadline = roundDeadlineMs(state);
  if (deadline !== null) wake = Math.min(wake, deadline);
  if (state.lossCheckAtMs !== null) wake = Math.min(wake, state.lossCheckAtMs);
  for (const player of state.players) {
    if (player.holdUntilMs !== null && isParticipant(player, state.round) && jumpAt(player, state.round) === null) {
      wake = Math.min(wake, player.holdUntilMs);
    }
  }
  return wake;
}
