import { CHALLENGE_REVISION } from "../../challenge/challenge-rules";
import type { JumpCheck } from "../../challenge/jump-check";
import { OWN_HILLS } from "../../game/hill-choice";
import { ROOM } from "../room-rules";
import { isRoomStateShape } from "../room-shape";
import { createRoom, decide, type RoomDecision, type RoomDeps, type RoomEvent, type RoomState } from "../room";

export const T0 = 1_000_000;
export const HILL = "own-15";
export const SEED = 77;
/** The draw of what no message carries, unlike the round's seed. */
const SECRET_SEED = 4242;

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
    secretSeed: () => SECRET_SEED,
    revision: CHALLENGE_REVISION,
    checkJump: fakeCheck,
    computerJump: () => ({ distanceM: 95, points: 45, fell: false }),
    hillIds: OWN_HILLS.map((hill) => hill.id),
    framesOf: (inputs) => JUMPS[inputs]?.frames ?? null,
    ...overrides,
  };
}

export function newRoom(nowMs = T0): RoomState {
  return createRoom("ACDEFG", HILL, nowMs, {
    id: "a".repeat(32),
    networkKey: "b".repeat(64),
    places: ROOM.DEFAULT_PLACES,
  });
}

export function helloEvent(
  key: string,
  name: string,
  revision: number = CHALLENGE_REVISION,
  protocol: number = ROOM.PROTOCOL,
  network: string | null = null,
): RoomEvent {
  return { type: "hello", player: idForKey(key), name, revision, protocol, network };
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

export function act(state: RoomState, event: RoomEvent, nowMs = T0, overrides: Partial<RoomDeps> = {}): RoomDecision {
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

/** A room state after the JSON round trip it takes between events. */
export function jsonState(state: RoomState): RoomState {
  const parsed = parseJson(JSON.stringify(state));
  if (!isRoomStateShape(parsed)) throw new Error("the JSON of a room state is not a room state");
  return parsed;
}
