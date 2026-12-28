import { CHALLENGE_REVISION } from "../../challenge/challenge-rules";
import { challengeHill } from "../../challenge/jump-check";
import type { JumpCheck } from "../../challenge/jump-check";
import { ROOM_PHASES } from "../room-protocol";
import { ROOM } from "../room-rules";
import {
  createRoom,
  decide,
  type RoomDeps,
  type RoomEvent,
  type RoomJump,
  type RoomPlayer,
  type RoomState,
} from "../room";

export const T0 = 1_000_000;
export const HILL = "own-15";
export const SEED = 77;

export const keyOf = (n: number): string => `key${n}`;
const idForKey = (key: string): string => `hash:${key}`;
export const idOf = (n: number): string => idForKey(keyOf(n));

const JUMPS: Readonly<Record<string, { frames: number; distanceM: number; points: number; fell: boolean }>> = {
  ok: { frames: 70, distanceM: 100, points: 50, fell: false },
  far: { frames: 70, distanceM: 110, points: 80, fell: false },
  short: { frames: 70, distanceM: 90, points: 40, fell: false },
  fell: { frames: 70, distanceM: 80, points: -10, fell: true },
  zero: { frames: 70, distanceM: 0, points: 60, fell: false },
  negative: { frames: 70, distanceM: 50, points: -30, fell: false },
  slow: { frames: 141, distanceM: 100, points: 50, fell: false },
};

const fakeCheck = (_hillId: string, _seed: number, inputs: string): JumpCheck => {
  const jump = JUMPS[inputs];
  return jump === undefined ? { ok: false, error: "badInputs" } : { ok: true, jump: { ...jump } };
};

export function depsAt(nowMs: number, overrides: Partial<RoomDeps> = {}): RoomDeps {
  return {
    nowMs,
    newSeed: SEED,
    revision: CHALLENGE_REVISION,
    checkJump: fakeCheck,
    isHill: (hillId) => challengeHill(hillId) !== null,
    framesOf: (inputs) => JUMPS[inputs]?.frames ?? null,
    ...overrides,
  };
}

export function newRoom(nowMs = T0): RoomState {
  return createRoom("ACDEFG", HILL, nowMs);
}

export function helloEvent(
  key: string,
  name: string,
  revision: number = CHALLENGE_REVISION,
  protocol: number = ROOM.PROTOCOL,
): RoomEvent {
  return { type: "hello", player: idForKey(key), name, revision, protocol };
}

/** A room with the given players joined in order at T0. */
export function roomWith(names: readonly string[]): RoomState {
  let state = newRoom();
  names.forEach((name, i) => {
    state = decide(state, helloEvent(keyOf(i + 1), name), depsAt(T0)).state;
  });
  return state;
}

export function join(
  state: RoomState,
  n: number,
  name = `Player ${n}`,
  nowMs = T0,
  revision = CHALLENGE_REVISION,
): RoomState {
  return decide(state, helloEvent(keyOf(n), name, revision), depsAt(nowMs)).state;
}

export function act(
  state: RoomState,
  event: RoomEvent,
  nowMs = T0,
  overrides: Partial<RoomDeps> = {},
): { state: RoomState; refused: ReturnType<typeof decide>["refused"] } {
  return decide(state, event, depsAt(nowMs, overrides));
}

/** Freezes everything an event or a state holds, so a change to it throws in strict code. */
export function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) {
      if (typeof child === "object" && child !== null) deepFreeze(child);
    }
  }
  return value;
}

export const parseJson = (text: string): unknown => JSON.parse(text) as unknown;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function isRoomJump(v: unknown): v is RoomJump {
  return (
    isObject(v) &&
    isText(v["inputs"]) &&
    isNumber(v["distanceM"]) &&
    isNumber(v["points"]) &&
    typeof v["fell"] === "boolean"
  );
}

function isRoomPlayer(v: unknown): v is RoomPlayer {
  if (!isObject(v)) return false;
  const jumps = v["jumps"];
  return (
    isText(v["id"]) &&
    isText(v["shortId"]) &&
    isText(v["name"]) &&
    typeof v["connected"] === "boolean" &&
    (v["disconnectedAtMs"] === null || isNumber(v["disconnectedAtMs"])) &&
    (v["holdUntilMs"] === null || isNumber(v["holdUntilMs"])) &&
    typeof v["ready"] === "boolean" &&
    isNumber(v["joinedAtMs"]) &&
    isNumber(v["joinsFromRound"]) &&
    Array.isArray(jumps) &&
    jumps.every((jump) => jump === null || isRoomJump(jump))
  );
}

function isMeter(v: unknown): boolean {
  return isObject(v) && isNumber(v["granted"]) && isNumber(v["spent"]) && isNumber(v["day"]);
}

function isRoomState(v: unknown): v is RoomState {
  if (!isObject(v)) return false;
  const players = v["players"];
  return (
    v["schemaVersion"] === ROOM.SCHEMA_VERSION &&
    isText(v["code"]) &&
    ROOM_PHASES.some((phase) => phase === v["phase"]) &&
    typeof v["ended"] === "boolean" &&
    isText(v["hillId"]) &&
    (v["hostId"] === null || isText(v["hostId"])) &&
    isNumber(v["round"]) &&
    (v["roundStartedAtMs"] === null || isNumber(v["roundStartedAtMs"])) &&
    (v["roundSeed"] === null || isNumber(v["roundSeed"])) &&
    isNumber(v["lastActivityMs"]) &&
    isNumber(v["nextPlayerNumber"]) &&
    Array.isArray(players) &&
    players.every(isRoomPlayer) &&
    isMeter(v["meter"]) &&
    (v["alarmAtMs"] === null || isNumber(v["alarmAtMs"])) &&
    (v["lossCheckAtMs"] === null || isNumber(v["lossCheckAtMs"])) &&
    isNumber(v["deleteFailures"])
  );
}

/** A room state after the JSON round trip it takes between events. */
export function jsonState(state: RoomState): RoomState {
  const parsed = parseJson(JSON.stringify(state));
  if (!isRoomState(parsed)) throw new Error("the JSON of a room state is not a room state");
  return parsed;
}
