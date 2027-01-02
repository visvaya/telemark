import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { isPlayerKey } from "../challenge/protocol";
import { isHillId } from "../game/competition";
import { levelOf, type CpuLevelSetting } from "../game/competition-common";
import { ROOM_RIVALS } from "../game/competition-rivals";
import { field } from "../game/field";
import { ROOM, ROOM_ACCESS, readRoomCode, type RoomAccess } from "./room-rules";
import { roundsInAll } from "./room-schedule";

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
  "removed",
  "banned",
  "listFull",
  "notSelf",
  "failed",
  "notFound",
  "tooOften",
  "chatTooFast",
  "silenced",
  "chatOff",
  "badText",
  "badPlaces",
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
  hillIds: readonly string[];
  doubleCup: boolean;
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

export interface AccessMessage {
  type: "access";
  access: RoomAccess;
}

export interface NewCodeMessage {
  type: "newCode";
}

export interface RemoveMessage {
  type: "remove";
  id: string;
}

export interface BanMessage {
  type: "ban";
  id: string;
  /** Whether the ban also covers the network the player came from; true when left out. */
  network: boolean;
}

export interface UnbanMessage {
  type: "unban";
  id: string;
}

export interface ChatMessage {
  type: "chat";
  text: string;
}

export interface ChatOnMessage {
  type: "chatOn";
  on: boolean;
}

export interface SilenceMessage {
  type: "silence";
  id: string;
}

export interface UnsilenceMessage {
  type: "unsilence";
  id: string;
}

export interface HandOverMessage {
  type: "handOver";
  id: string;
}

export interface PlacesMessage {
  type: "places";
  places: number;
}

export interface ComputersMessage {
  type: "computers";
  /** The level of the computer jumpers who take the free places, or null for none. */
  level: CpuLevelSetting | null;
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
  | LeaveMessage
  | AccessMessage
  | NewCodeMessage
  | RemoveMessage
  | BanMessage
  | UnbanMessage
  | ChatMessage
  | ChatOnMessage
  | SilenceMessage
  | UnsilenceMessage
  | HandOverMessage
  | PlacesMessage
  | ComputersMessage;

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
  /** The jumps of the hill being jumped or just over, one for each of its rounds. */
  scores: readonly (RoomScoreView | null)[];
  /** The sum of those jumps. */
  totalPoints: number;
  /** The shared place on that hill among those who took part; null for somebody who took part in no round. */
  place: number | null;
  /** The cup points of all finished hills. */
  cupPoints: number;
  /** The shared place in the cup; null before a player has a place on a finished hill. */
  cupPlace: number | null;
  /** The cup points of the last finished hill. */
  lastCupPoints: number;
  own: boolean;
  /** Whether the leader has silenced this player. */
  silenced: boolean;
}

/** A computer jumper as every player sees it; the game takes name, flag and colours from the person's number. */
export interface RoomComputerView {
  person: number;
  /** As a player's `scores`, `totalPoints`, `place` and cup values. */
  scores: readonly (RoomScoreView | null)[];
  totalPoints: number;
  place: number | null;
  cupPoints: number;
  cupPlace: number | null;
  lastCupPoints: number;
}

/** The whole room as one player sees it: no key, no hash and no other player's inputs. */
export interface RoomView {
  code: string;
  access: RoomAccess;
  /** The room's own name; null when it has none and goes by its leader's name. */
  name: string | null;
  places: number;
  /** Whether chat is on; the leader may turn it off and on. */
  chatOn: boolean;
  /** The random id under which the room is listed; null while it is hidden. */
  listId: string | null;
  phase: RoomPhase;
  /** The round running or last run, counted through all hills; 0 in the lobby. */
  round: number;
  /** The ticked hills, in the order of the hill list. */
  hillIds: readonly string[];
  doubleCup: boolean;
  /** The hill of that round; the first in the lobby. */
  hillId: string;
  hostId: string | null;
  /** While the leader's connection is lost and not yet taken over: when the next player leads. */
  leaderUntilMs: number | null;
  /** Between the rounds: when the next round starts by itself. */
  nextRoundAtMs: number | null;
  /** The banned players as the leader sees them; empty for everyone else. */
  banned: readonly { id: string; name: string }[];
  /** The seed of the running round only; null outside a round. */
  seed: number | null;
  roundStartsAtMs: number | null;
  roundEndsAtMs: number | null;
  /** The server's time at which this view was made, for a device clock that may be off. */
  nowMs: number;
  ended: boolean;
  players: readonly RoomPlayerView[];
  /** The level of the computer jumpers who take the free places as a competition starts, or null for none. */
  computerLevel: CpuLevelSetting | null;
  /** The computer jumpers of the competition under way or just over; none in the lobby. */
  computers: readonly RoomComputerView[];
}

interface RoomMessage {
  type: "room";
  view: RoomView;
}

interface RefusedMessage {
  type: "refused";
  reason: RoomRefusal;
}

/** @internal Exported for tests; the room server uses it in this module. */
export const ROOM_EVENT_KINDS = ["joined", "left", "removed", "banned", "host"] as const;
type RoomEventKind = (typeof ROOM_EVENT_KINDS)[number];

/** A system line as an event: the game words it in the player's language. */
export interface RoomNotice {
  kind: RoomEventKind;
  /** The short id of the player the line is about. */
  id: string;
  name: string;
}

export interface NoticeMessage extends RoomNotice {
  type: "event";
}

export interface ChatContent {
  /** The sender's short id. */
  id: string;
  name: string;
  text: string;
}

export interface ChatLineMessage extends ChatContent {
  type: "chat";
  /** Grows by one with each line in the room object's memory. */
  number: number;
  /** The server's time when the line was accepted. */
  nowMs: number;
}

/** What the server says to the game. */
export type ServerMessage = RoomMessage | RefusedMessage | NoticeMessage | ChatLineMessage;

const isString = (v: unknown): v is string => typeof v === "string";
const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";
const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isInteger = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isRound = (v: unknown): v is number => isInteger(v) && v >= 1;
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

function parseHelloMessage(message: object): HelloMessage | null {
  if (!onlyKeys(message, ["type", "key", "name", "revision", "protocol"])) return null;
  const key = field(message, "key");
  const name = field(message, "name");
  const revision = field(message, "revision");
  const protocol = field(message, "protocol");
  if (!isPlayerKey(key) || !isString(name) || !isVersion(revision) || !isVersion(protocol)) return null;
  return { type: "hello", key, name, revision, protocol };
}

function parseReadyMessage(message: object): ReadyMessage | null {
  if (!onlyKeys(message, ["type", "ready"])) return null;
  const ready = field(message, "ready");
  return isBoolean(ready) ? { type: "ready", ready } : null;
}

const hillIdOf = (v: unknown): string | null => (isHillId(v) ? v : null);

function parseSettingsMessage(message: object): SettingsMessage | null {
  if (!onlyKeys(message, ["type", "hillIds", "doubleCup"])) return null;
  const hillIds = parseAll(field(message, "hillIds"), hillIdOf);
  const doubleCup = field(message, "doubleCup");
  return hillIds !== null && isBoolean(doubleCup) ? { type: "settings", hillIds, doubleCup } : null;
}

function parsePhaseMessage(message: object): PhaseMessage | null {
  if (!onlyKeys(message, ["type", "phase", "round"])) return null;
  const [phase, round] = [field(message, "phase"), field(message, "round")];
  return isOneOf(FLIGHT_PHASES, phase) && isRound(round) ? { type: "phase", phase, round } : null;
}

function parseJumpMessage(message: object): JumpMessage | null {
  if (!onlyKeys(message, ["type", "round", "inputs"])) return null;
  const [round, inputs] = [field(message, "round"), field(message, "inputs")];
  if (!isRound(round) || !isString(inputs) || inputs.length > MAX_INPUTS_CHARS) return null;
  return { type: "jump", round, inputs };
}

function parseAccessMessage(message: object): AccessMessage | null {
  if (!onlyKeys(message, ["type", "access"])) return null;
  const access = field(message, "access");
  return isOneOf(ROOM_ACCESS, access) ? { type: "access", access } : null;
}

function parseIdMessage(message: object): { id: string } | null {
  if (!onlyKeys(message, ["type", "id"])) return null;
  const id = field(message, "id");
  return isString(id) && id !== "" ? { id } : null;
}

function parseChatMessage(message: object): ChatMessage | null {
  if (!onlyKeys(message, ["type", "text"])) return null;
  const text = field(message, "text");
  return isString(text) ? { type: "chat", text } : null;
}

function parseChatOnMessage(message: object): ChatOnMessage | null {
  if (!onlyKeys(message, ["type", "on"])) return null;
  const on = field(message, "on");
  return isBoolean(on) ? { type: "chatOn", on } : null;
}

function parsePlacesMessage(message: object): PlacesMessage | null {
  if (!onlyKeys(message, ["type", "places"])) return null;
  const places = field(message, "places");
  return isInteger(places) ? { type: "places", places } : null;
}

/** A level of computer jumpers or none; undefined for anything else. */
export const computerLevelOf = (v: unknown): CpuLevelSetting | null | undefined => (v === null ? null : levelOf(v));

function parseComputersMessage(message: object): ComputersMessage | null {
  if (!onlyKeys(message, ["type", "level"])) return null;
  const level = computerLevelOf(field(message, "level"));
  return level === undefined ? null : { type: "computers", level };
}

function parseBanMessage(message: object): BanMessage | null {
  const hasNetwork = Object.hasOwn(message, "network");
  if (Object.keys(message).length !== (hasNetwork ? 3 : 2)) return null;
  if (!Object.hasOwn(message, "id")) return null;
  const id = field(message, "id");
  const network = hasNetwork ? field(message, "network") : true;
  if (!isString(id) || id === "" || !isBoolean(network)) return null;
  return { type: "ban", id, network };
}

function parseSimpleMessage(type: string): { type: "start" | "rematch" | "leave" | "newCode" } | null {
  const known = type === "start" || type === "rematch" || type === "leave" || type === "newCode";
  return known ? { type } : null;
}

/** Reads a message from the game; null for anything that is not exactly one of its messages. */
export function parseClientMessage(v: unknown): ClientMessage | null {
  const message = objectOf(v);
  if (message === null) return null;
  const type = field(message, "type");
  switch (type) {
    case "hello":
      return parseHelloMessage(message);
    case "ready":
      return parseReadyMessage(message);
    case "settings":
      return parseSettingsMessage(message);
    case "phase":
      return parsePhaseMessage(message);
    case "jump":
      return parseJumpMessage(message);
    case "access":
      return parseAccessMessage(message);
    case "ban":
      return parseBanMessage(message);
    case "chat":
      return parseChatMessage(message);
    case "chatOn":
      return parseChatOnMessage(message);
    case "places":
      return parsePlacesMessage(message);
    case "computers":
      return parseComputersMessage(message);
    case "remove":
    case "unban":
    case "silence":
    case "unsilence":
    case "handOver": {
      const parsed = parseIdMessage(message);
      return parsed === null ? null : { type, ...parsed };
    }
    case "start":
    case "rematch":
    case "leave":
    case "newCode": {
      if (!onlyKeys(message, ["type"])) return null;
      return parseSimpleMessage(type);
    }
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
  "cupPoints",
  "cupPlace",
  "lastCupPoints",
  "own",
  "silenced",
] as const;
const VIEW_KEYS = [
  "code",
  "access",
  "name",
  "places",
  "chatOn",
  "listId",
  "phase",
  "round",
  "hillIds",
  "doubleCup",
  "hillId",
  "hostId",
  "leaderUntilMs",
  "nextRoundAtMs",
  "banned",
  "seed",
  "roundStartsAtMs",
  "roundEndsAtMs",
  "nowMs",
  "ended",
  "players",
  "computerLevel",
  "computers",
] as const;

const COMPUTER_VIEW_KEYS = [
  "person",
  "scores",
  "totalPoints",
  "place",
  "cupPoints",
  "cupPlace",
  "lastCupPoints",
] as const;

const BAN_VIEW_KEYS = ["id", "name"] as const;

function scoreOf(v: unknown): RoomScoreView | null {
  const score = objectOf(v);
  if (score === null || !hasKeys(score, SCORE_KEYS)) return null;
  const distanceM = field(score, "distanceM");
  const points = field(score, "points");
  const fell = field(score, "fell");
  if (!isFiniteNumber(distanceM) || !isFiniteNumber(points) || !isBoolean(fell)) return null;
  return { distanceM, points, fell };
}

interface ViewCup {
  cupPoints: number;
  cupPlace: number | null;
  lastCupPoints: number;
}

const isPlace = (v: unknown): v is number | null => v === null || (isInteger(v) && v >= 1);

function viewCupOf(player: object): ViewCup | null {
  const cupPoints = field(player, "cupPoints");
  const cupPlace = field(player, "cupPlace");
  const lastCupPoints = field(player, "lastCupPoints");
  if (!isVersion(cupPoints) || !isPlace(cupPlace) || !isVersion(lastCupPoints)) return null;
  return { cupPoints, cupPlace, lastCupPoints };
}

/** The jumps of a hill, one for each of its rounds. */
function scoresOf(v: unknown): (RoomScoreView | null)[] | null {
  if (!Array.isArray(v) || v.length !== ROOM.ROUND_COUNT) return null;
  const scores: (RoomScoreView | null)[] = [];
  for (const item of v) {
    if (item === null) {
      scores.push(null);
      continue;
    }
    const score = scoreOf(item);
    if (score === null) return null;
    scores.push(score);
  }
  return scores;
}

function playerViewOf(v: unknown, rounds: number): RoomPlayerView | null {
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
  const scores = scoresOf(field(player, "scores"));
  const totalPoints = field(player, "totalPoints");
  const place = field(player, "place");
  const own = field(player, "own");
  const silenced = field(player, "silenced");
  if (!isString(id) || id === "" || !isString(name) || !isInteger(number) || number < 1) return null;
  if (!isBoolean(host) || !isBoolean(ready) || !isBoolean(connected) || !isBoolean(own)) return null;
  if (!isBoolean(silenced)) return null;
  if (!isInteger(joinsFromRound) || joinsFromRound < 1 || joinsFromRound > rounds + 1) return null;
  if (phase !== null && !isOneOf(FLIGHT_PHASES, phase)) return null;
  if (scores === null) return null;
  const cup = viewCupOf(player);
  if (!isFiniteNumber(totalPoints) || !isPlace(place) || cup === null) return null;
  return {
    id,
    name,
    number,
    host,
    ready,
    connected,
    joinsFromRound,
    phase,
    scores,
    totalPoints,
    place,
    ...cup,
    own,
    silenced,
  };
}

const isPerson = (v: unknown): v is number => isInteger(v) && v >= 0 && v < ROOM_RIVALS.length;

function computerViewOf(v: unknown): RoomComputerView | null {
  const computer = objectOf(v);
  if (computer === null || !onlyKeys(computer, COMPUTER_VIEW_KEYS)) return null;
  const person = field(computer, "person");
  const scores = scoresOf(field(computer, "scores"));
  const totalPoints = field(computer, "totalPoints");
  const place = field(computer, "place");
  const cup = viewCupOf(computer);
  if (!isPerson(person) || scores === null || !isFiniteNumber(totalPoints) || !isPlace(place) || cup === null) {
    return null;
  }
  return { person, scores, totalPoints, place, ...cup };
}

/** The computer jumpers of a view: different people, at most as many as a room has places for. */
function computerViewsOf(v: unknown): RoomComputerView[] | null {
  const computers = parseAll(v, computerViewOf);
  if (computers === null || computers.length >= ROOM.MAX_PLAYERS) return null;
  return new Set(computers.map((one) => one.person)).size === computers.length ? computers : null;
}

function bannedViewOf(v: unknown): { id: string; name: string } | null {
  const ban = objectOf(v);
  if (ban === null || !onlyKeys(ban, BAN_VIEW_KEYS)) return null;
  const id = field(ban, "id");
  const name = field(ban, "name");
  return isString(id) && id !== "" && isString(name) ? { id, name } : null;
}

/** Every item of a list parsed, or null when it is no list or one item is wrong. */
export function parseAll<T>(value: unknown, parse: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: T[] = [];
  for (const item of value) {
    const one = parse(item);
    if (one === null) return null;
    parsed.push(one);
  }
  return parsed;
}

interface ViewIdentity {
  code: string;
  access: RoomView["access"];
  name: string | null;
  places: number;
  chatOn: boolean;
  listId: string | null;
}

function viewIdentityOf(view: object): ViewIdentity | null {
  const code = field(view, "code");
  const access = field(view, "access");
  const name = field(view, "name");
  const places = field(view, "places");
  const chatOn = field(view, "chatOn");
  const listId = field(view, "listId");
  if (!isString(code) || readRoomCode(code) !== code || !isOneOf(ROOM_ACCESS, access)) return null;
  if (name !== null && !isString(name)) return null;
  if (!isInteger(places) || places < ROOM.MIN_PLACES || places > ROOM.MAX_PLAYERS) return null;
  if (!isBoolean(chatOn)) return null;
  if (listId !== null && !isString(listId)) return null;
  return { code, access, name, places, chatOn, listId };
}

interface ViewProgress {
  phase: RoomPhase;
  round: number;
  hillIds: readonly string[];
  doubleCup: boolean;
  hillId: string;
  seed: number | null;
  starts: number | null;
  ends: number | null;
  nowMs: number;
  ended: boolean;
}

function viewProgressOf(view: object): ViewProgress | null {
  const phase = field(view, "phase");
  const round = field(view, "round");
  const hillIds = parseAll(field(view, "hillIds"), hillIdOf);
  const doubleCup = field(view, "doubleCup");
  const hillId = field(view, "hillId");
  const seed = field(view, "seed");
  const starts = field(view, "roundStartsAtMs");
  const ends = field(view, "roundEndsAtMs");
  const nowMs = field(view, "nowMs");
  const ended = field(view, "ended");
  if (hillIds === null || hillIds.length === 0 || !isBoolean(doubleCup)) return null;
  const rounds = roundsInAll({ hillIds, doubleCup });
  if (!isOneOf(ROOM_PHASES, phase) || !isInteger(round) || round < 0 || round > rounds) return null;
  if (!isHillId(hillId) || (seed !== null && !isInteger(seed))) return null;
  if ((starts !== null && !isTime(starts)) || (ends !== null && !isTime(ends))) return null;
  if (!isTime(nowMs) || !isBoolean(ended)) return null;
  return { phase, round, hillIds, doubleCup, hillId, seed, starts, ends, nowMs, ended };
}

interface ViewLeadership {
  hostId: string | null;
  leaderUntilMs: number | null;
  nextRoundAtMs: number | null;
}

function viewLeadershipOf(view: object): ViewLeadership | null {
  const hostId = field(view, "hostId");
  const leaderUntilMs = field(view, "leaderUntilMs");
  const nextRoundAtMs = field(view, "nextRoundAtMs");
  if (hostId !== null && !(isString(hostId) && hostId !== "")) return null;
  if (leaderUntilMs !== null && !isTime(leaderUntilMs)) return null;
  if (nextRoundAtMs !== null && !isTime(nextRoundAtMs)) return null;
  return { hostId, leaderUntilMs, nextRoundAtMs };
}

function viewOf(v: unknown): RoomView | null {
  const view = objectOf(v);
  if (view === null || !hasKeys(view, VIEW_KEYS)) return null;
  const identity = viewIdentityOf(view);
  if (identity === null) return null;
  const progress = viewProgressOf(view);
  if (progress === null) return null;
  const leadership = viewLeadershipOf(view);
  if (leadership === null) return null;
  const banned = parseAll(field(view, "banned"), bannedViewOf);
  if (banned === null) return null;
  const rounds = roundsInAll(progress);
  const players = parseAll(field(view, "players"), (player) => playerViewOf(player, rounds));
  if (players === null) return null;
  const computerLevel = computerLevelOf(field(view, "computerLevel"));
  const computers = computerViewsOf(field(view, "computers"));
  if (computerLevel === undefined || computers === null) return null;
  return {
    code: identity.code,
    access: identity.access,
    name: identity.name,
    places: identity.places,
    chatOn: identity.chatOn,
    listId: identity.listId,
    phase: progress.phase,
    round: progress.round,
    hillIds: progress.hillIds,
    doubleCup: progress.doubleCup,
    hillId: progress.hillId,
    hostId: leadership.hostId,
    leaderUntilMs: leadership.leaderUntilMs,
    nextRoundAtMs: leadership.nextRoundAtMs,
    banned,
    seed: progress.seed,
    roundStartsAtMs: progress.starts,
    roundEndsAtMs: progress.ends,
    nowMs: progress.nowMs,
    ended: progress.ended,
    players,
    computerLevel,
    computers,
  };
}

/**
 * Reads a message from the server, ignoring fields it does not know; null when a known field is missing or wrong.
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
  if (type === "chat") {
    if (!hasKeys(message, ["type", "id", "name", "number", "nowMs", "text"])) return null;
    const id = field(message, "id");
    const name = field(message, "name");
    const number = field(message, "number");
    const nowMs = field(message, "nowMs");
    const text = field(message, "text");
    if (!isString(id) || id === "" || !isString(name) || !isInteger(number) || number < 1) return null;
    if (!isTime(nowMs) || !isString(text) || text === "" || Array.from(text).length > ROOM.CHAT_MAX_CHARS) return null;
    return { type, id, name, number, nowMs, text };
  }
  if (type === "event") {
    if (!hasKeys(message, ["type", "kind", "id", "name"])) return null;
    const kind = field(message, "kind");
    const id = field(message, "id");
    const name = field(message, "name");
    if (!isOneOf(ROOM_EVENT_KINDS, kind) || !isString(id) || id === "" || !isString(name)) return null;
    return { type, kind, id, name };
  }
  return null;
}
