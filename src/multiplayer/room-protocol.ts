import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { isPlayerKey } from "../challenge/protocol";
import { isHillId } from "../game/competition";
import { field } from "../game/field";
import { ROOM, readRoomCode } from "./room-rules";

/**
 * Why the server did not do what the game asked.
 * @internal Exported for the game's room side and tests; the room server does not import it yet.
 */
export const ROOM_REFUSALS = [
  "ended",
  "badName",
  "otherRevision",
  "badHill",
  "full",
  "notInRoom",
  "notHost",
  "wrongPhase",
  "wrongRound",
  "phaseBackwards",
  "notParticipant",
  "alreadyJumped",
  "tooFast",
  "late",
  "badInputs",
] as const;
export type RoomRefusal = (typeof ROOM_REFUSALS)[number] | "unknown";

export const ROOM_PHASES = ["lobby", "round", "between", "finished"] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];

export const FLIGHT_PHASES = ["gate", "flying"] as const;
export type FlightPhase = (typeof FLIGHT_PHASES)[number];

export interface HelloMessage {
  type: "hello";
  key: string;
  name: string;
  revision: number;
  protocol: number;
}

export interface ReadyMessage {
  type: "ready";
  ready: boolean;
}

export interface SettingsMessage {
  type: "settings";
  hillId: string;
}

export interface StartMessage {
  type: "start";
}

export interface PhaseMessage {
  type: "phase";
  phase: FlightPhase;
  round: number;
}

export interface JumpMessage {
  type: "jump";
  round: number;
  inputs: string;
}

export interface RematchMessage {
  type: "rematch";
}

export interface LeaveMessage {
  type: "leave";
}

/** What the game says to the server. */
export type ClientMessage =
  | HelloMessage
  | ReadyMessage
  | SettingsMessage
  | StartMessage
  | PhaseMessage
  | JumpMessage
  | RematchMessage
  | LeaveMessage;

export interface RoomScoreView {
  distanceM: number;
  points: number;
  fell: boolean;
}

export interface RoomPlayerView {
  /** A short id made by the room, not from the player's hash. */
  id: string;
  name: string;
  /** The number of this player among players of the same name, in join order. */
  number: number;
  host: boolean;
  ready: boolean;
  connected: boolean;
  /** The first round the player takes part in. */
  joinsFromRound: number;
  phase: FlightPhase | null;
  scores: readonly (RoomScoreView | null)[];
  totalPoints: number;
  /** The shared place among those who took part; null for somebody who took part in no round. */
  place: number | null;
  own: boolean;
}

/** The whole room as one player sees it: no key, no hash and no other player's inputs. */
export interface RoomView {
  code: string;
  phase: RoomPhase;
  round: number;
  hillId: string;
  hostId: string | null;
  /** The seed of the running round only; null outside a round. */
  seed: number | null;
  roundStartsAtMs: number | null;
  roundEndsAtMs: number | null;
  /** The server's time at which this view was made, for a device clock that may be off. */
  nowMs: number;
  ended: boolean;
  players: readonly RoomPlayerView[];
}

export interface RoomMessage {
  type: "room";
  view: RoomView;
}

export interface RefusedMessage {
  type: "refused";
  reason: RoomRefusal;
}

/** What the server says to the game. */
export type ServerMessage = RoomMessage | RefusedMessage;

const isString = (v: unknown): v is string => typeof v === "string";
const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";
const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isInteger = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isRound = (v: unknown): v is number => isInteger(v) && v >= 1 && v <= ROOM.ROUND_COUNT;
const isTime = (v: unknown): v is number => isFiniteNumber(v);
const isOneOf = <T extends string>(items: readonly T[], v: unknown): v is T =>
  typeof v === "string" && items.some((item) => item === v);
const isVersion = (v: unknown): v is number => isInteger(v) && v >= 0;

const hasKeys = (v: object, keys: readonly string[]): boolean => keys.every((key) => Object.hasOwn(v, key));

/** Whether an object has just these fields, so that a message carrying anything else is not read. */
function onlyKeys(v: object, keys: readonly string[]): boolean {
  return Object.keys(v).length === keys.length && hasKeys(v, keys);
}

function objectOf(v: unknown): object | null {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? v : null;
}

/** Reads a message from the game; null for anything that is not exactly one of its messages. */
export function parseClientMessage(v: unknown): ClientMessage | null {
  const message = objectOf(v);
  if (message === null) return null;
  const type = field(message, "type");
  switch (type) {
    case "hello": {
      if (!onlyKeys(message, ["type", "key", "name", "revision", "protocol"])) return null;
      const key = field(message, "key");
      const name = field(message, "name");
      const revision = field(message, "revision");
      const protocol = field(message, "protocol");
      if (!isPlayerKey(key) || !isString(name) || !isVersion(revision) || !isVersion(protocol)) return null;
      return { type, key, name, revision, protocol };
    }
    case "ready": {
      if (!onlyKeys(message, ["type", "ready"])) return null;
      const ready = field(message, "ready");
      return isBoolean(ready) ? { type, ready } : null;
    }
    case "settings": {
      if (!onlyKeys(message, ["type", "hillId"])) return null;
      const hillId = field(message, "hillId");
      return isHillId(hillId) ? { type, hillId } : null;
    }
    case "start":
      return onlyKeys(message, ["type"]) ? { type } : null;
    case "phase": {
      if (!onlyKeys(message, ["type", "phase", "round"])) return null;
      const [phase, round] = [field(message, "phase"), field(message, "round")];
      return isOneOf(FLIGHT_PHASES, phase) && isRound(round) ? { type, phase, round } : null;
    }
    case "jump": {
      if (!onlyKeys(message, ["type", "round", "inputs"])) return null;
      const [round, inputs] = [field(message, "round"), field(message, "inputs")];
      if (!isRound(round) || !isString(inputs) || inputs.length > MAX_INPUTS_CHARS) return null;
      return { type, round, inputs };
    }
    case "rematch":
      return onlyKeys(message, ["type"]) ? { type } : null;
    case "leave":
      return onlyKeys(message, ["type"]) ? { type } : null;
    default:
      return null;
  }
}

const SCORE_KEYS = ["distanceM", "points", "fell"] as const;
const PLAYER_VIEW_KEYS = [
  "id",
  "name",
  "number",
  "host",
  "ready",
  "connected",
  "joinsFromRound",
  "phase",
  "scores",
  "totalPoints",
  "place",
  "own",
] as const;
const VIEW_KEYS = [
  "code",
  "phase",
  "round",
  "hillId",
  "hostId",
  "seed",
  "roundStartsAtMs",
  "roundEndsAtMs",
  "nowMs",
  "ended",
  "players",
] as const;

function scoreOf(v: unknown): RoomScoreView | null {
  const score = objectOf(v);
  if (score === null || !hasKeys(score, SCORE_KEYS)) return null;
  const distanceM = field(score, "distanceM");
  const points = field(score, "points");
  const fell = field(score, "fell");
  if (!isFiniteNumber(distanceM) || !isFiniteNumber(points) || !isBoolean(fell)) return null;
  return { distanceM, points, fell };
}

function playerViewOf(v: unknown): RoomPlayerView | null {
  const player = objectOf(v);
  if (player === null || !hasKeys(player, PLAYER_VIEW_KEYS)) return null;
  const id = field(player, "id");
  const name = field(player, "name");
  const number = field(player, "number");
  const host = field(player, "host");
  const ready = field(player, "ready");
  const connected = field(player, "connected");
  const joinsFromRound = field(player, "joinsFromRound");
  const phase = field(player, "phase");
  const scores = field(player, "scores");
  const totalPoints = field(player, "totalPoints");
  const place = field(player, "place");
  const own = field(player, "own");
  if (!isString(id) || id === "" || !isString(name) || !isInteger(number) || number < 1) return null;
  if (!isBoolean(host) || !isBoolean(ready) || !isBoolean(connected) || !isBoolean(own)) return null;
  if (!isInteger(joinsFromRound) || joinsFromRound < 1 || joinsFromRound > ROOM.ROUND_COUNT + 1) return null;
  if (phase !== null && !isOneOf(FLIGHT_PHASES, phase)) return null;
  if (!Array.isArray(scores) || scores.length !== ROOM.ROUND_COUNT) return null;
  const parsedScores: (RoomScoreView | null)[] = [];
  for (const item of scores) {
    if (item === null) {
      parsedScores.push(null);
      continue;
    }
    const score = scoreOf(item);
    if (score === null) return null;
    parsedScores.push(score);
  }
  if (!isFiniteNumber(totalPoints) || (place !== null && (!isInteger(place) || place < 1))) return null;
  return {
    id,
    name,
    number,
    host,
    ready,
    connected,
    joinsFromRound,
    phase,
    scores: parsedScores,
    totalPoints,
    place,
    own,
  };
}

function viewOf(v: unknown): RoomView | null {
  const view = objectOf(v);
  if (view === null || !hasKeys(view, VIEW_KEYS)) return null;
  const code = field(view, "code");
  const phase = field(view, "phase");
  const round = field(view, "round");
  const hillId = field(view, "hillId");
  const hostId = field(view, "hostId");
  const seed = field(view, "seed");
  const starts = field(view, "roundStartsAtMs");
  const ends = field(view, "roundEndsAtMs");
  const nowMs = field(view, "nowMs");
  const ended = field(view, "ended");
  const players = field(view, "players");
  if (!isString(code) || readRoomCode(code) !== code) return null;
  if (!isOneOf(ROOM_PHASES, phase) || !isInteger(round) || round < 0 || round > ROOM.ROUND_COUNT) return null;
  if (!isHillId(hillId)) return null;
  if (hostId !== null && !(isString(hostId) && hostId !== "")) return null;
  if (seed !== null && !isInteger(seed)) return null;
  if ((starts !== null && !isTime(starts)) || (ends !== null && !isTime(ends))) return null;
  if (!isTime(nowMs) || !isBoolean(ended) || !Array.isArray(players)) return null;
  const parsed: RoomPlayerView[] = [];
  for (const item of players) {
    const player = playerViewOf(item);
    if (player === null) return null;
    parsed.push(player);
  }
  return {
    code,
    phase,
    round,
    hillId,
    hostId,
    seed,
    roundStartsAtMs: starts,
    roundEndsAtMs: ends,
    nowMs,
    ended,
    players: parsed,
  };
}

/**
 * Reads a message from the server, ignoring fields it does not know; null when a known field is missing or wrong.
 * @internal Exported for the game's room side and tests; the room server does not parse its own messages.
 */
export function parseServerMessage(v: unknown): ServerMessage | null {
  const message = objectOf(v);
  if (message === null) return null;
  const type = field(message, "type");
  if (type === "refused") {
    if (!hasKeys(message, ["type", "reason"])) return null;
    const reason = field(message, "reason");
    if (!isString(reason)) return null;
    return { type, reason: isOneOf(ROOM_REFUSALS, reason) ? reason : "unknown" };
  }
  if (type === "room") {
    if (!hasKeys(message, ["type", "view"])) return null;
    const view = viewOf(field(message, "view"));
    return view === null ? null : { type, view };
  }
  return null;
}
