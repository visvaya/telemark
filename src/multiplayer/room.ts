import type { JumpCheck } from "../challenge/jump-check";
import { isTooFast } from "../challenge/jump-time";
import { isNameAllowed } from "../challenge/name-check";
import { countedPoints, isHillId } from "../game/competition";
import { cleanTeamName } from "../game/team-competition";
import {
  FLIGHT_PHASES,
  type FlightPhase,
  type RoomPhase,
  type RoomPlayerView,
  type RoomRefusal,
  type RoomScoreView,
  type RoomView,
} from "./room-protocol";
import { ROOM, readRoomCode } from "./room-rules";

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
  joinedAtMs: number;
  /** The first round the player takes part in; later than the running one for a late arrival. */
  joinsFromRound: number;
  /** One jump per round of the room, null for a round the player did not jump. */
  jumps: readonly (RoomJump | null)[];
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
  code: string;
  phase: RoomPhase;
  ended: boolean;
  hillId: string;
  hostId: string | null;
  /** The round running or last run; 0 in the lobby. */
  round: number;
  roundStartedAtMs: number | null;
  roundSeed: number | null;
  lastActivityMs: number;
  nextPlayerNumber: number;
  /** In join order. */
  players: readonly RoomPlayer[];
  meter: RoomMeter;
  /** When the host's alarm is set, as last written by the room; null before it is set. */
  alarmAtMs: number | null;
  /** When a running round next looks for lost connections; null outside a round. */
  lossCheckAtMs: number | null;
  /** Failed attempts to delete the ended room, for the wait before the next try. */
  deleteFailures: number;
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
}

/** What the game and the server's own clock say to the room. */
export type RoomEvent =
  | { type: "hello"; player: string; name: string; revision: number; protocol: number }
  | { type: "ready"; player: string; ready: boolean }
  | { type: "settings"; player: string; hillId: string }
  | { type: "start"; player: string }
  | { type: "phase"; player: string; phase: FlightPhase; round: number; from: FlightPhase }
  | { type: "jump"; player: string; round: number; inputs: string }
  | { type: "rematch"; player: string }
  | { type: "leave"; player: string }
  | { type: "disconnect"; player: string; lostAtMs?: number }
  | { type: "tick" };

export interface RoomDecision {
  state: RoomState;
  refused: RoomRefusal | null;
}

/** A new, empty room in its lobby, with its hill and the time its idle wait counts from. */
export function createRoom(code: string, hillId: string, nowMs: number): RoomState {
  const normal = readRoomCode(code);
  if (normal === null) throw new Error("a room code has six characters of the room alphabet");
  if (!isHillId(hillId)) throw new Error("a room needs a hill");
  return {
    schemaVersion: ROOM.SCHEMA_VERSION,
    code: normal,
    phase: "lobby",
    ended: false,
    hillId,
    hostId: null,
    round: 0,
    roundStartedAtMs: null,
    roundSeed: null,
    lastActivityMs: nowMs,
    nextPlayerNumber: 1,
    players: [],
    meter: { granted: 0, spent: 0, day: 0 },
    alarmAtMs: null,
    lossCheckAtMs: null,
    deleteFailures: 0,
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

/** The earliest joined connected player, or the earliest joined one left when nobody is connected. */
function hostAmong(players: readonly RoomPlayer[]): string | null {
  const host = players.filter((player) => player.connected).toSorted(byJoin)[0] ?? players.toSorted(byJoin)[0];
  return host?.id ?? null;
}

/** Who leads the room: the host while connected, otherwise the earliest joined connected player. */
function leaderOf(state: RoomState): RoomPlayer | null {
  const host = state.players.find((player) => player.id === state.hostId);
  if (host?.connected === true) return host;
  const leading = state.players.filter((player) => player.connected).toSorted(byJoin)[0];
  return leading ?? host ?? null;
}

function endRound(state: RoomState): RoomState {
  const phase: RoomPhase = state.round >= ROOM.ROUND_COUNT ? "finished" : "between";
  return {
    ...state,
    phase,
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
  if (deadline !== null && nowMs >= deadline) return endRound(state);
  const round = state.round;
  return state.players.some((player) => isPending(player, round, nowMs)) ? state : endRound(state);
}

function startRound(state: RoomState, round: number, nowMs: number, seed: number): RoomState {
  return {
    ...state,
    phase: "round",
    round,
    roundStartedAtMs: nowMs,
    roundSeed: seed,
    lossCheckAtMs: nowMs + ROOM.LOSS_CHECK_MS,
    players: state.players.map((player) => ({ ...player, holdUntilMs: null })),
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

function emptyLobby(state: RoomState): RoomState {
  return {
    ...state,
    phase: "lobby",
    ended: false,
    hostId: null,
    round: 0,
    roundStartedAtMs: null,
    roundSeed: null,
    lossCheckAtMs: null,
    players: [],
  };
}

function hello(state: RoomState, event: Extract<RoomEvent, { type: "hello" }>, deps: RoomDeps): RoomDecision {
  const { nowMs } = deps;
  const name = cleanTeamName(event.name);
  if (name === undefined || !isNameAllowed(name)) return refuse(state, "badName");
  if (event.revision !== deps.revision || event.protocol !== ROOM.PROTOCOL) return refuse(state, "otherRevision");
  const id = event.player;
  // A hold that has run out ends the round before the lost player is back in it.
  const settled = finishRoundIfDone(state, nowMs);
  const returning = settled.players.find((player) => player.id === id);
  if (returning !== undefined) {
    const unchanged =
      returning.name === name &&
      returning.connected &&
      returning.disconnectedAtMs === null &&
      returning.holdUntilMs === null;
    if (unchanged) return { state: settled, refused: null };
    const next = withPlayer(settled, id, (player) => ({
      ...player,
      name,
      connected: true,
      disconnectedAtMs: null,
      holdUntilMs: null,
    }));
    return { state: renewActivity(next, nowMs), refused: null };
  }
  let players = state.players;
  let hostId = state.hostId;
  if (players.length >= ROOM.MAX_PLAYERS) {
    if (state.phase !== "lobby") return refuse(state, "full");
    const stale = players
      .filter(
        (player) =>
          !player.connected &&
          player.disconnectedAtMs !== null &&
          nowMs - player.disconnectedAtMs > ROOM.LOBBY_DISCONNECT_MS,
      )
      .toSorted((a, b) => (a.disconnectedAtMs ?? 0) - (b.disconnectedAtMs ?? 0))[0];
    if (stale === undefined) return refuse(state, "full");
    players = players.filter((player) => player.id !== stale.id);
    if (hostId === stale.id) hostId = hostAmong(players);
  }
  const joinsFromRound = state.phase === "lobby" ? 1 : state.round + 1;
  const player: RoomPlayer = {
    id,
    shortId: `p${state.nextPlayerNumber}`,
    name,
    connected: true,
    disconnectedAtMs: null,
    holdUntilMs: null,
    ready: false,
    joinedAtMs: nowMs,
    joinsFromRound,
    jumps: noJumps(),
  };
  const next = {
    ...state,
    hostId: hostId ?? id,
    nextPlayerNumber: state.nextPlayerNumber + 1,
    players: [...players, player],
  };
  return { state: renewActivity(next, nowMs), refused: null };
}

function jumpOfPlayer(state: RoomState, event: Extract<RoomEvent, { type: "jump" }>, deps: RoomDeps): RoomDecision {
  const nowMs = deps.nowMs;
  const player = connectedPlayer(state, event.player);
  if (player === null) return refuse(state, "notInRoom");
  const roundIndex = event.round - 1;
  const known = player.jumps[roundIndex] ?? null;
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

function leave(state: RoomState, player: string, nowMs: number): RoomDecision {
  if (!state.players.some((one) => one.id === player)) return refuse(state, "notInRoom");
  const remaining = state.players.filter((one) => one.id !== player);
  if (remaining.length === 0) return { state: renewActivity(emptyLobby(state), nowMs), refused: null };
  const hostId = state.hostId === player ? hostAmong(remaining) : state.hostId;
  const next = { ...state, players: remaining, hostId };
  return { state: renewActivity(finishRoundIfDone(next, nowMs), nowMs), refused: null };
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
  if (state.phase !== "lobby") return refuse(state, "wrongPhase");
  if (player.ready === event.ready) return { state, refused: null };
  const next = withPlayer(state, event.player, (current) => ({ ...current, ready: event.ready }));
  return { state: renewActivity(next, nowMs), refused: null };
}

function settingsEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "settings" }>,
  deps: RoomDeps,
): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (leaderOf(state)?.id !== event.player) return refuse(state, "notHost");
  if (state.phase !== "lobby") return refuse(state, "wrongPhase");
  if (!deps.isHill(event.hillId)) return refuse(state, "badHill");
  if (state.hillId === event.hillId) return { state, refused: null };
  return { state: renewActivity({ ...state, hillId: event.hillId }, deps.nowMs), refused: null };
}

function startEvent(state: RoomState, event: Extract<RoomEvent, { type: "start" }>, deps: RoomDeps): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (leaderOf(state)?.id !== event.player) return refuse(state, "notHost");
  if (state.phase !== "lobby" && state.phase !== "between") return refuse(state, "wrongPhase");
  const round = state.phase === "lobby" ? 1 : state.round + 1;
  if (round > ROOM.ROUND_COUNT) return refuse(state, "wrongPhase");
  const started = startRound(state, round, deps.nowMs, deps.newSeed);
  return { state: renewActivity(started, deps.nowMs), refused: null };
}

function rematchEvent(state: RoomState, event: Extract<RoomEvent, { type: "rematch" }>, nowMs: number): RoomDecision {
  if (connectedPlayer(state, event.player) === null) return refuse(state, "notInRoom");
  if (leaderOf(state)?.id !== event.player) return refuse(state, "notHost");
  if (state.phase !== "finished") return refuse(state, "wrongPhase");
  const next = {
    ...state,
    phase: "lobby" as const,
    round: 0,
    roundStartedAtMs: null,
    roundSeed: null,
    lossCheckAtMs: null,
    players: state.players.map((player) => ({
      ...player,
      ready: false,
      joinsFromRound: 1,
      holdUntilMs: null,
      jumps: noJumps(),
    })),
  };
  return { state: renewActivity(next, nowMs), refused: null };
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
  const next = withPlayer(state, event.player, (current) => ({
    ...current,
    connected: false,
    disconnectedAtMs: nowMs,
    holdUntilMs: holdsRound ? holdFromMs + ROOM.ROUND_DISCONNECT_MS : null,
  }));
  return { state: renewActivity(finishRoundIfDone(next, nowMs), nowMs), refused: null };
}

function tickEvent(state: RoomState, nowMs: number): RoomDecision {
  if (state.phase !== "round") return { state, refused: null };
  let next = finishRoundIfDone(expiredHolds(state, nowMs), nowMs);
  if (next.phase === "round" && next.lossCheckAtMs !== null && nowMs >= next.lossCheckAtMs) {
    next = { ...next, lossCheckAtMs: nowMs + ROOM.LOSS_CHECK_MS };
  }
  return { state: next, refused: null };
}

/** The room after one event: a new state and the refusal, if any, with a refused event leaving the state as it was. */
export function decide(state: RoomState, event: RoomEvent, deps: RoomDeps): RoomDecision {
  const { nowMs } = deps;
  if (!state.ended && nowMs >= state.lastActivityMs + ROOM.IDLE_ROOM_MS) {
    const ended = { ...state, ended: true };
    return event.type === "tick" || event.type === "disconnect"
      ? { state: ended, refused: null }
      : refuse(ended, "ended");
  }
  if (state.ended) {
    return event.type === "tick" || event.type === "disconnect" ? { state, refused: null } : refuse(state, "ended");
  }
  switch (event.type) {
    case "hello":
      return hello(state, event, deps);
    case "ready":
      return readyEvent(state, event, nowMs);
    case "settings":
      return settingsEvent(state, event, deps);
    case "start":
      return startEvent(state, event, deps);
    case "phase":
      return phaseEvent(state, event, nowMs);
    case "jump":
      return jumpOfPlayer(state, event, deps);
    case "rematch":
      return rematchEvent(state, event, nowMs);
    case "leave":
      return leave(state, event.player, nowMs);
    case "disconnect":
      return disconnectEvent(state, event, nowMs);
    case "tick":
      return tickEvent(state, nowMs);
    default:
      return refuse(state, "ended");
  }
}

/** When the server next needs a tick: a round deadline, the end of a lost player's 15 s, or the idle room's end. */
export function nextWakeMs(state: RoomState): number | null {
  if (state.ended) return null;
  let wake = state.lastActivityMs + ROOM.IDLE_ROOM_MS;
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

const scoreViewOf = (jump: RoomJump | null): RoomScoreView | null =>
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
    const total = one.jumps.reduce(
      (sum, jump) =>
        sum +
        (jump === null
          ? 0
          : Math.round(countedPoints({ distanceM: jump.distanceM, points: jump.points }, "fis") * 100)),
      0,
    );
    return { one, number, total, tookPart: one.joinsFromRound <= state.round };
  });
  const totals = ranked
    .filter((row) => row.tookPart)
    .map((row) => row.total)
    .toSorted((a, b) => b - a);
  const leader = leaderOf(state);
  const players: RoomPlayerView[] = ranked.map(({ one, number, total, tookPart }) => ({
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
    place: tookPart ? totals.indexOf(total) + 1 : null,
    own: player !== null && one.id === player,
  }));
  const running = state.phase === "round";
  return {
    code: state.code,
    phase: state.phase,
    round: state.round,
    hillId: state.hillId,
    hostId: leader?.shortId ?? null,
    seed: running ? state.roundSeed : null,
    roundStartsAtMs: running ? state.roundStartedAtMs : null,
    roundEndsAtMs: running ? roundDeadlineMs(state) : null,
    nowMs,
    ended: state.ended,
    players,
  };
}
