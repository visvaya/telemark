import { describe, expect, it } from "vitest";

import { parseServerMessage } from "./room-protocol";
import { ROOM } from "./room-rules";
import { decide, nextWakeMs, viewFor, type RoomEvent, type RoomState } from "./room";
import {
  HILL,
  T0,
  depsAt,
  deepFreeze,
  helloEvent,
  idOf,
  jsonState,
  keyOf,
  newRoom,
  parseJson,
} from "./test-support/room-fixtures";

/** A small seeded generator, so a failure can be replayed from its seed. */
function generator(seed: number) {
  let state = seed >>> 0;
  return (below: number): number => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

const NAMES = ["Ala", "Ola", "Ala", "Ewa", "", "kurwa"];
const INPUTS = ["ok", "far", "slow", "bad"];
const HILLS = [HILL, "own-16", ""];

function randomEvent(rand: (below: number) => number): RoomEvent {
  const kind = rand(11);
  const player = idOf(1 + rand(10));
  switch (kind) {
    case 0:
      return { type: "ready", player, ready: rand(2) === 0 };
    case 1:
      return { type: "settings", player, hillId: HILLS[rand(HILLS.length)] ?? HILL };
    case 2:
      return { type: "start", player };
    case 3:
      return {
        type: "phase",
        player,
        phase: rand(2) === 0 ? "gate" : "flying",
        round: 1 + rand(ROOM.ROUND_COUNT),
        from: "gate",
      };
    case 4:
      return { type: "jump", player, round: 1 + rand(ROOM.ROUND_COUNT), inputs: INPUTS[rand(INPUTS.length)] ?? "ok" };
    case 5:
      return { type: "rematch", player };
    case 6:
      return { type: "leave", player };
    case 7:
      return { type: "disconnect", player };
    case 8:
      return { type: "tick" };
    default:
      return helloEvent(keyOf(1 + rand(10)), NAMES[rand(NAMES.length)] ?? "Ala", rand(10) === 0 ? 2 : 1);
  }
}

function checkInvariants(state: RoomState): void {
  expect(state.schemaVersion).toBe(ROOM.SCHEMA_VERSION);
  expect(state.players.length).toBeLessThanOrEqual(ROOM.MAX_PLAYERS);
  const ids = state.players.map((player) => player.id);
  const shorts = state.players.map((player) => player.shortId);
  expect(new Set(ids).size).toBe(ids.length);
  expect(new Set(shorts).size).toBe(shorts.length);
  expect(state.hostId === null).toBe(state.players.length === 0);
  expect(state.hostId === null || ids.includes(state.hostId)).toBe(true);
  expect(state.roundSeed === null).toBe(state.phase !== "round");
  expect(nextWakeMs(state) === null).toBe(state.ended);
  const view = viewFor(state, idOf(1), T0);
  const json = JSON.stringify(view);
  expect(json).not.toContain("hash:");
  expect(json).not.toContain("inputs");
  expect(parseServerMessage({ type: "room", view: parseJson(json) })).toEqual({ type: "room", view });
}

describe("a room stored as JSON between any two events", () => {
  it("behaves the same over random event sequences, with each state plain JSON", () => {
    for (let seed = 1; seed <= 25; seed++) {
      const rand = generator(seed);
      const deps = depsAt(T0);
      let state = newRoom();
      let nowMs = T0;
      for (let step = 0; step < 60; step++) {
        const roll = rand(20);
        nowMs += roll === 0 ? ROOM.IDLE_ROOM_MS : roll === 1 ? ROOM.ROUND_MS : rand(20_000);
        const event = randomEvent(rand);
        const call = { ...deps, nowMs, newSeed: rand(0x7fffffff) };
        const copy = jsonState(state);
        const first = decide(deepFreeze(state), deepFreeze(event), call);
        const second = decide(copy, deepFreeze(structuredClone(event)), call);
        expect(copy).toEqual(state);
        expect(second).toEqual(first);
        expect(jsonState(first.state)).toEqual(first.state);
        checkInvariants(first.state);
        state = first.state;
      }
    }
  });
});
