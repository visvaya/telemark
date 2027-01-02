import type { JumpCheck } from "../challenge/jump-check";
import { isTooFast } from "../challenge/jump-time";
import { isNameAllowed } from "../challenge/name-check";
import { isHillId } from "../game/competition";
import type { CpuLevelSetting } from "../game/competition-common";
import { cleanTeamName } from "../game/team-competition";
import type { CpuJumperRecord } from "../sim/cpu-pilot";
import {
  FLIGHT_PHASES,
  type ChatContent,
  type FlightPhase,
  type RoomNotice,
  type RoomPhase,
  type RoomRefusal,
  type RoomScoreView,
} from "./room-protocol";
import { chatEvent } from "./room-chat";
import { leaderOf, listedFieldsOf } from "./room-observe";
import { noticesBetween } from "./room-notices";
import {
  expiredHolds,
  finishRoundIfDone,
  isParticipant,
  jumpAt,
  nextRoundAt,
  noJumps,
  roundDeadlineMs,
  startRound,
} from "./room-round";
import { finishedHills, hillIndexOf, hillOfRound, roundOnHill, roundsInAll } from "./room-schedule";
import {
  normalizeLeadership,
  passLeaderAt,
  reclaimLead,
  successorOf,
  withLeader,
  type LeaderClaim,
} from "./room-leader";
import {
  fillField,
  jumpDueComputer,
  computerDueAtMs,
  withoutSurplusComputer,
  type RoomComputer,
} from "./room-computers";
import {
  chatOnEvent,
  computersEvent,
  connectedPlayer,
  handOverEvent,
  isLobbyEvent,
  placesEvent,
  renewActivity,
  silenceEvent,
  targetPlayer,
  unsilenceEvent,
} from "./room-tools";
import { ROOM, ROOM_ACCESS, isRoomId, readRoomCode, type RoomAccess } from "./room-rules";

export { listedFieldsOf, viewFor } from "./room-observe";

/** The jump of one player in one round, with the inputs kept out of every view. */
export interface RoomJump extends RoomScoreView {
  inputs: string;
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
  /** One jump per round of the hill being jumped or just over, null for a round the player did not jump. */
  jumps: readonly (RoomJump | null)[];
  /** One entry per finished hill: the place, or null for a hill the player made no jump on. */
  hillPlaces: readonly (number | null)[];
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
  /** Whether chat is on; the leader may turn it off and on. */
  chatOn: boolean;
  /** Player hashes the leader has silenced; kept when they leave and come back. */
  silenced: readonly string[];
  createdAtMs: number;
  phase: RoomPhase;
  ended: boolean;
  /** The ticked hills, in the order of the hill list; at least one. */
  hillIds: readonly string[];
  /** Whether the hills are jumped twice over. */
  doubleCup: boolean;
  /** The player who leads the room now. */
  hostId: string | null;
  /** When the leader's connection was lost; null while the leader is connected. */
  leaderLostAtMs: number | null;
  /** When the lead passes to the next connected player; null when no countdown is running or it has ended. */
  leaderTakeoverAtMs: number | null;
  /** Former leaders who may take the lead back within their five minutes. */
  reclaims: readonly LeaderClaim[];
  /** The last act of the leader, or the end of a round when that came later: an idle leader's countdown starts here. */
  leaderActAtMs: number;
  /** Between the rounds: when the next one starts by itself; null otherwise. */
  nextRoundAtMs: number | null;
  /** The round running or last run, counted through all hills; 0 in the lobby. */
  round: number;
  roundStartedAtMs: number | null;
  roundSeed: number | null;
  lastActivityMs: number;
  nextPlayerNumber: number;
  /** In join order. */
  players: readonly RoomPlayer[];
  /** The level of the computer jumpers who take the free places, or null for none. */
  computerLevel: CpuLevelSetting | null;
  /** The computer jumpers of the competition under way or just over; empty in the lobby. */
  computers: readonly RoomComputer[];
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
  /** The revision last sent to the list; 0 before a listed room has anything to report. */
  listedReportedRevision: number;
  /** When the room last reported to the list; null while it is hidden. */
  listedReportedAtMs: number | null;
  /** The hash of the key that made the room while it is still a player here; null once they left. */
  owner: string | null;
  /** Times of the latest accepted `access` and `newCode` messages, inside the window. */
  listChangesAtMs: readonly number[];
}

/** The clock, the draw of a new seed and the challenge revision come from the caller; nothing is read from globals. */
export interface RoomDeps {
  nowMs: number;
  /** The seed of a round started by this event, or a draw to ignore. */
  newSeed: number;
  /** A fresh draw for what no message carries: the form of computer jumpers and the seed of each of their jumps. */
  secretSeed: () => number;
  /** The challenge revision this server runs, `CHALLENGE_REVISION`. */
  revision: number;
  /** Checks a jump of the room's hill and seed, as the daily challenge does. */
  checkJump: (hillId: string, seed: number, inputs: string) => JumpCheck;
  /** Computes the jump of a computer jumper of this record on the hill, from the seed of that jump. */
  computerJump: (hillId: string, record: CpuJumperRecord, seed: number) => RoomScoreView;
  /** The hills the server can compute jumps on, in the order of the hill list. */
  hillIds: readonly string[];
  /** The number of frames in the encoded input, or null when it cannot be read. */
  framesOf: (inputs: string) => number | null;
  /** True when the list has no room left for a new listed room. */
  listFull?: boolean;
  /** True when the list could not be asked. */
  listFailed?: boolean;
  expectedCode?: string;
  /** The latest activity the object keeps in memory, as by chat, without a stored row; 0 when none. */
  activityAtMs?: number;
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
      /** The code or the list id the connection came by. */
      cameBy?: string;
    }
  | { type: "ready"; player: string; ready: boolean }
  | { type: "settings"; player: string; hillIds: readonly string[]; doubleCup: boolean }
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
  | { type: "chat"; player: string; text: string }
  | { type: "chatOn"; player: string; on: boolean }
  | { type: "silence"; player: string; id: string }
  | { type: "unsilence"; player: string; id: string }
  | { type: "handOver"; player: string; id: string }
  | { type: "places"; player: string; places: number }
  | { type: "computers"; player: string; level: CpuLevelSetting | null }
  | { type: "disconnect"; player: string; lostAtMs?: number }
  | { type: "tick" };

export interface RoomDecision {
  state: RoomState;
  refused: RoomRefusal | null;
  /** The cleaned chat line of an accepted `chat` event; it changes no state. */
  chat?: ChatContent;
  /** System events of the change, worded by the game. */
  notices?: readonly RoomNotice[];
}

export interface RoomOptions {
  id: string;
  access?: RoomAccess;
  name?: string | null;
  places: number;
  computerLevel?: CpuLevelSetting | null;
  networkKey: string;
  owner?: string | null;
}

/** A new, empty room in its lobby, with its one hill and the time its idle wait counts from. */
export function createRoom(code: string, hillId: string, nowMs: number, options: RoomOptions): RoomState {
  const normal = readRoomCode(code);
  if (normal === null) throw new Error("a room code has six characters of the room alphabet");
  if (!isHillId(hillId)) throw new Error("a room needs a hill");
  const access = options.access ?? "hidden";
  if (!ROOM_ACCESS.includes(access)) throw new Error("unknown room access");
  const places = options.places;
  if (!Number.isInteger(places) || places < ROOM.MIN_PLACES || places > ROOM.MAX_PLAYERS)
    throw new Error("a room needs places");
  const listed = access !== "hidden";
  return {
    schemaVersion: ROOM.SCHEMA_VERSION,
    id: options.id,
    code: normal,
    access,
    name: options.name ?? null,
    places,
    chatOn: true,
    silenced: [],
    createdAtMs: nowMs,
    phase: "lobby",
    ended: false,
    hillIds: [hillId],
    doubleCup: false,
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
    computerLevel: options.computerLevel ?? null,
    computers: [],
    bans: [],
    seen: [],
    meter: { granted: 0, spent: 0, day: 0 },
    alarmAtMs: null,
    lossCheckAtMs: null,
    deleteFailures: 0,
    networkKey: options.networkKey,
    listedRevision: listed ? 1 : 0,
    listedReportedRevision: listed ? 1 : 0,
    listedReportedAtMs: listed ? nowMs : null,
    owner: options.owner ?? null,
    listChangesAtMs: [],
  };
}

const refuse = (state: RoomState, refused: RoomRefusal): RoomDecision => ({ state, refused });

function withPlayer(state: RoomState, id: string, change: (player: RoomPlayer) => RoomPlayer): RoomState {
  return { ...state, players: state.players.map((player) => (player.id === id ? change(player) : player)) };
}

const listedContent = (state: RoomState): string => JSON.stringify(listedFieldsOf(state));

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
    next = {
      ...next,
      leaderLostAtMs: null,
      leaderTakeoverAtMs: null,
      ...(next.phase === "between" && next.nextRoundAtMs === null
        ? { nextRoundAtMs: nextRoundAt(next, nowMs), leaderActAtMs: nowMs }
        : {}),
    };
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
  if (hostId !== state.hostId) {
    // The leader lost their place, not their claim.
    const change =
      state.hostId === null ? {} : { claim: { player: state.hostId, lostAtMs: state.leaderLostAtMs ?? nowMs } };
    return withLeader(state, hostId, nowMs, change);
  }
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
    hillPlaces: Array.from({ length: finishedHills(state) }, () => null),
    network: info.network,
  };
  let next: RoomState = {
    ...state,
    players: [...place.players, player],
    nextPlayerNumber: state.nextPlayerNumber + 1,
    seen: rememberSeen(state, info.id).seen,
  };
  next = reclaimLead(hostForNewcomer(next, place.hostId, info.id, nowMs), info.id, nowMs);
  const yielded = withoutSurplusComputer(next);
  // The computer jumper who gave way may have been all the round still waited for.
  if (yielded !== next) next = finishRoundIfDone(yielded, nowMs);
  return { state: renewActivity(next, nowMs), refused: null };
}

/** Whether a code or list id lets a new player in now: the leader may have changed it since the connection opened. */
const admitsNow = (state: RoomState, cameBy: string): boolean =>
  isRoomId(cameBy) ? state.access === "open" : cameBy === state.code;

/** Whether a break that only the leader can end has nobody but the leader waiting in it. */
const nobodyWaits = (state: RoomState): boolean =>
  state.phase === "between" &&
  state.nextRoundAtMs === null &&
  !state.players.some((player) => player.connected && player.id !== state.hostId);

function hello(state: RoomState, event: Extract<RoomEvent, { type: "hello" }>, deps: RoomDeps): RoomDecision {
  const { nowMs } = deps;
  const name = cleanTeamName(event.name);
  if (name === undefined || !isNameAllowed(name)) return refuse(state, "badName");
  if (event.revision !== deps.revision || event.protocol !== ROOM.PROTOCOL) return refuse(state, "otherRevision");
  const info: HelloInfo = { id: event.player, name, network: event.network ?? null };
  const isNew = !state.players.some((player) => player.id === info.id);
  if (isNew && event.cameBy !== undefined && !admitsNow(state, event.cameBy)) return refuse(state, "notFound");
  if (isBannedKey(state, info.id) || isBannedNetwork(state, info.id, info.network)) return refuse(state, "banned");
  // A hold that has run out ends the round before the lost player is back in it.
  const entered = isNew ? newHello(state, info, nowMs) : returningHello(finishRoundIfDone(state, nowMs), info, nowMs);
  // The leader is idle only while somebody waits: the five minutes start when the first one comes.
  if (!nobodyWaits(state) || entered.state === state) return entered;
  return { ...entered, state: { ...entered.state, leaderActAtMs: nowMs } };
}

/** Whether a message is of a hill the room has left behind. */
const isOfEarlierHill = (state: RoomState, round: number): boolean => hillIndexOf(round) < hillIndexOf(state.round);

function jumpOfPlayer(state: RoomState, event: Extract<RoomEvent, { type: "jump" }>, deps: RoomDeps): RoomDecision {
  const nowMs = deps.nowMs;
  const player = connectedPlayer(state, event.player);
  if (player === null) return refuse(state, "notInRoom");
  if (isOfEarlierHill(state, event.round)) return refuse(state, "wrongRound");
  const known = hillIndexOf(event.round) === hillIndexOf(state.round) ? jumpAt(player, event.round) : null;
  // Checked first: the jump that ended its round may be sent again when its answer was lost.
  if (known?.inputs === event.inputs) return { state, refused: null };
  if (state.phase !== "round") return refuse(state, "wrongPhase");
  if (event.round !== state.round) return refuse(state, "wrongRound");
  if (!isParticipant(player, state.round)) return refuse(state, "notParticipant");
  if (known !== null) return refuse(state, "alreadyJumped");
  const deadline = roundDeadlineMs(state);
  if (deadline !== null && nowMs >= deadline) return refuse(state, "late");
  const seed = state.roundSeed;
  const startedMs = state.roundStartedAtMs;
  if (seed === null || startedMs === null) return refuse(state, "wrongPhase");
  const elapsedMs = nowMs - startedMs;
  const frames = deps.framesOf(event.inputs);
  if (frames !== null && isTooFast(frames, elapsedMs)) return refuse(state, "tooFast");
  const check = deps.checkJump(hillOfRound(state, state.round), seed, event.inputs);
  if (!check.ok) return refuse(state, "badInputs");
  const { distanceM, points, fell, frames: jumpFrames } = check.jump;
  if (isTooFast(jumpFrames, elapsedMs)) return refuse(state, "tooFast");
  const jump: RoomJump = { inputs: event.inputs, distanceM, points, fell };
  const next = withPlayer(state, event.player, (current) => ({
    ...current,
    holdUntilMs: null,
    jumps: current.jumps.map((stored, i) => (i === roundOnHill(event.round) - 1 ? jump : stored)),
  }));
  return { state: renewActivity(finishRoundIfDone(next, nowMs), nowMs), refused: null };
}

/** Removes a player from the room, handing the lead on if it was theirs, and ends a round that loses its last hold. */
function removePlayer(state: RoomState, playerId: string, nowMs: number): RoomState {
  const remaining = state.players.filter((one) => one.id !== playerId);
  const owner = state.owner === playerId ? null : state.owner;
  const reclaims = state.reclaims.filter((claim) => claim.player !== playerId);
  if (remaining.length === 0) {
    return renewActivity(
      {
        ...state,
        owner,
        ended: true,
        phase: "lobby",
        nextRoundAtMs: null,
        round: 0,
        roundStartedAtMs: null,
        roundSeed: null,
        lossCheckAtMs: null,
        players: [],
        computers: [],
        hostId: null,
        leaderLostAtMs: null,
        leaderTakeoverAtMs: null,
        reclaims,
      },
      nowMs,
    );
  }
  let next: RoomState = { ...state, players: remaining, owner, reclaims };
  if (state.hostId === playerId) {
    const successor = successorOf(remaining);
    if (successor === null) next = { ...next, hostId: null };
    else next = withLeader(next, successor.id, nowMs, { lostAtMs: nowMs });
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
  if (isOfEarlierHill(state, event.round)) return refuse(state, "wrongRound");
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
  const ticked = new Set(event.hillIds);
  const hillIds = deps.hillIds.filter((id) => ticked.has(id));
  if (hillIds.length === 0 || hillIds.length !== ticked.size) return refuse(state, "badHill");
  const { doubleCup } = event;
  if (doubleCup === state.doubleCup && hillIds.join() === state.hillIds.join()) return { state, refused: null };
  return { state: renewActivity({ ...state, hillIds, doubleCup }, deps.nowMs), refused: null };
}

/** Starts a round; the first of a hill also gives the free places to computer jumpers. */
const openRound = (state: RoomState, round: number, deps: RoomDeps): RoomState =>
  fillField(startRound(state, round, deps.nowMs, deps.newSeed), deps.secretSeed);

function startEvent(state: RoomState, event: Extract<RoomEvent, { type: "start" }>, deps: RoomDeps): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (state.phase !== "lobby" && state.phase !== "between") return refuse(state, "wrongPhase");
  const round = state.phase === "lobby" ? 1 : state.round + 1;
  if (round > roundsInAll(state)) return refuse(state, "wrongPhase");
  const started = openRound(state, round, deps);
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
      hillPlaces: [],
    })),
    computers: [],
  };
  return { state: renewActivity(next, nowMs), refused: null };
}

const recentListChanges = (state: RoomState, nowMs: number): number[] =>
  state.listChangesAtMs.filter((at) => nowMs - at < ROOM.LIST_CHANGE_WINDOW_MS);

const tooManyListChanges = (state: RoomState, nowMs: number): boolean =>
  recentListChanges(state, nowMs).length >= ROOM.LIST_CHANGE_LIMIT;

const withListChange = (state: RoomState, nowMs: number): RoomState => ({
  ...state,
  listChangesAtMs: [...recentListChanges(state, nowMs), nowMs],
});

function accessEvent(state: RoomState, event: Extract<RoomEvent, { type: "access" }>, deps: RoomDeps): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (tooManyListChanges(state, deps.nowMs)) return refuse(state, "tooOften");
  if (deps.listFailed === true) return refuse(state, "failed");
  if (event.access === state.access) return { state, refused: null };
  if (state.access === "hidden" && event.access !== "hidden" && deps.listFull === true)
    return refuse(state, "listFull");
  return {
    state: renewActivity(
      withListChange(
        { ...state, access: event.access, listedReportedAtMs: event.access === "hidden" ? null : deps.nowMs },
        deps.nowMs,
      ),
      deps.nowMs,
    ),
    refused: null,
  };
}

function newCodeEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "newCode" }>,
  nowMs: number,
  deps: RoomDeps,
): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (state.hostId !== event.player) return refuse(state, "notHost");
  if (tooManyListChanges(state, nowMs)) return refuse(state, "tooOften");
  if (deps.listFailed === true) return refuse(state, "failed");
  if (deps.expectedCode !== undefined && state.code !== deps.expectedCode) return refuse(state, "failed");
  const code = readRoomCode(event.code);
  if (code === null) return refuse(state, "failed");
  if (code === state.code) return { state, refused: null };
  return { state: renewActivity(withListChange({ ...state, code }, nowMs), nowMs), refused: null };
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
  if (next.phase === "round") {
    next = finishRoundIfDone(expiredHolds(next, nowMs), nowMs);
    next = finishRoundIfDone(jumpDueComputer(next, deps), nowMs);
  }
  if (next.phase === "between" && next.nextRoundAtMs !== null && nowMs >= next.nextRoundAtMs) {
    const leader = leaderOf(next);
    if (leader?.connected === true) {
      next = renewActivity(openRound(next, next.round + 1, deps), nowMs);
    }
  }
  if (next.phase === "round" && next.lossCheckAtMs !== null && nowMs >= next.lossCheckAtMs) {
    next = { ...next, lossCheckAtMs: nowMs + ROOM.LOSS_CHECK_MS };
  }
  return { state: next, refused: null };
}

function touchLeaderAct(state: RoomState, event: RoomEvent, before: RoomState, nowMs: number): RoomState {
  if (!isLobbyEvent(event.type) || !("player" in event) || event.player !== before.hostId) return state;
  if (state.phase === "between") return { ...state, leaderActAtMs: nowMs, nextRoundAtMs: nextRoundAt(state, nowMs) };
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
  const activityMs = Math.max(resolved.lastActivityMs, deps.activityAtMs ?? 0);
  if (resolved.ended || nowMs >= activityMs + ROOM.IDLE_ROOM_MS) {
    const ended = resolved.ended ? resolved : { ...resolved, ended: true };
    // An ended room takes nothing but the passing of time and a lost connection.
    const decision =
      event.type === "tick" || event.type === "disconnect" ? { state: ended, refused: null } : refuse(ended, "ended");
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
      decision = newCodeEvent(resolved, event, nowMs, deps);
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
    case "chat":
      decision = chatEvent(resolved, event);
      break;
    case "chatOn":
      decision = chatOnEvent(resolved, event, nowMs);
      break;
    case "silence":
      decision = silenceEvent(resolved, event, nowMs);
      break;
    case "unsilence":
      decision = unsilenceEvent(resolved, event, nowMs);
      break;
    case "handOver":
      decision = handOverEvent(resolved, event, nowMs);
      break;
    case "places":
      decision = placesEvent(resolved, event, nowMs);
      break;
    case "computers":
      decision = computersEvent(resolved, event, nowMs);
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

/** Keeps the listed revision, report time and system notices in step with what the event did. */
function finalize(previous: RoomState, decision: RoomDecision, event: RoomEvent, deps: RoomDeps): RoomDecision {
  let next = decision.state;
  if (decision.refused === null) next = touchLeaderAct(next, event, previous, deps.nowMs);
  if (next.access === "hidden" && next.listedReportedAtMs !== null) next = { ...next, listedReportedAtMs: null };
  if (next !== previous && !previous.ended && !next.ended && listedContent(previous) !== listedContent(next)) {
    next = { ...next, listedRevision: previous.listedRevision + 1 };
  }
  let result: RoomDecision = next === decision.state ? decision : { ...decision, state: next };
  if (next !== previous) {
    const notices = noticesBetween(previous, next, event);
    if (notices.length > 0) result = { ...result, notices };
  }
  return result;
}

/** When the server next needs a tick: deadlines, the leadership clocks and the idle end. */
export function nextWakeMs(state: RoomState, activityAtMs?: number | null): number | null {
  if (state.ended) return null;
  let wake = Math.max(state.lastActivityMs, activityAtMs ?? 0) + ROOM.IDLE_ROOM_MS;
  if (state.leaderTakeoverAtMs !== null) wake = Math.min(wake, state.leaderTakeoverAtMs);
  const pass = passLeaderAt(state);
  if (pass !== null) wake = Math.min(wake, pass);
  if (state.phase === "between" && state.nextRoundAtMs !== null && leaderOf(state)?.connected === true) {
    wake = Math.min(wake, state.nextRoundAtMs);
  }
  if (state.phase !== "round") return wake;
  const deadline = roundDeadlineMs(state);
  if (deadline !== null) wake = Math.min(wake, deadline);
  if (state.lossCheckAtMs !== null) wake = Math.min(wake, state.lossCheckAtMs);
  const computerAtMs = computerDueAtMs(state);
  if (computerAtMs !== null) wake = Math.min(wake, computerAtMs);
  for (const player of state.players) {
    if (player.holdUntilMs !== null && isParticipant(player, state.round) && jumpAt(player, state.round) === null) {
      wake = Math.min(wake, player.holdUntilMs);
    }
  }
  return wake;
}
