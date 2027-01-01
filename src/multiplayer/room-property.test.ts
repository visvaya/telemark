import { describe, expect, it } from "vitest";

import { CPU_LEVEL_SETTINGS } from "../game/competition-common";
import { computerDueAtMs } from "./room-computers";
import { parseServerMessage } from "./room-protocol";
import { ROOM } from "./room-rules";
import { decide, nextWakeMs, viewFor, type RoomEvent, type RoomState } from "./room";
import { finishedHills, roundsInAll } from "./room-schedule";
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
  roomWith,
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
const HILLS = [HILL, "own-16", "own-3", ""];
/** More rounds than three hills jumped twice have. */
const ROUNDS_TRIED = 14;
const ACCESS = ["hidden", "closed", "open"] as const;
const CODES = ["GHJKMN", "ACDEFG", "PQRSTU"];
const TEXTS = ["Hello", "kurwa example.com", "\u200B", "Привет 世界", "\u{1F600}".repeat(80), "k\u200Bu rwa"];

function randomEvent(rand: (below: number) => number): RoomEvent {
  const kind = rand(27);
  const player = idOf(1 + rand(10));
  const shortId = `p${1 + rand(10)}`;
  switch (kind) {
    case 0:
      return { type: "ready", player, ready: rand(2) === 0 };
    case 1:
      return {
        type: "settings",
        player,
        hillIds: Array.from({ length: rand(4) }, () => HILLS[rand(HILLS.length)] ?? HILL),
        doubleCup: rand(2) === 0,
      };
    case 2:
      return { type: "start", player };
    case 3:
      return {
        type: "phase",
        player,
        phase: rand(2) === 0 ? "gate" : "flying",
        round: 1 + rand(ROUNDS_TRIED),
        from: "gate",
      };
    case 4:
      return { type: "jump", player, round: 1 + rand(ROUNDS_TRIED), inputs: INPUTS[rand(INPUTS.length)] ?? "ok" };
    case 5:
      return { type: "rematch", player };
    case 6:
      return { type: "leave", player };
    case 7:
      return { type: "disconnect", player };
    case 8:
      return { type: "tick" };
    case 9:
      return { type: "access", player, access: ACCESS[rand(ACCESS.length)] ?? "hidden" };
    case 10:
      return { type: "newCode", player, code: CODES[rand(CODES.length)] ?? "GHJKMN" };
    case 11:
      return { type: "remove", player, id: shortId };
    case 12:
      return { type: "ban", player, id: shortId, network: rand(2) === 0 };
    case 13:
      return { type: "unban", player, id: shortId };
    case 14:
      return { type: "chat", player, text: TEXTS[rand(TEXTS.length)] ?? "Hi" };
    case 15:
      return { type: "chatOn", player, on: rand(2) === 0 };
    case 16:
      return { type: "silence", player, id: shortId };
    case 17:
      return { type: "unsilence", player, id: shortId };
    case 18:
      return { type: "handOver", player, id: shortId };
    case 19:
      return { type: "places", player, places: 1 + rand(17) };
    case 20:
    case 21:
      return { type: "computers", player, level: rand(4) === 0 ? null : (CPU_LEVEL_SETTINGS[rand(6)] ?? 0) };
    default:
      return randomHello(rand);
  }
}

function randomHello(rand: (below: number) => number): RoomEvent {
  return helloEvent(
    keyOf(1 + rand(10)),
    NAMES[rand(NAMES.length)] ?? "Ala",
    rand(10) === 0 ? 2 : 1,
    ROOM.PROTOCOL,
    rand(2) === 0 ? "net:a" : "net:b",
  );
}

function checkComputers(state: RoomState): void {
  // Those who take part and the computer jumpers never exceed the places; after the end somebody may come to watch.
  const taking = state.players.filter((player) => player.joinsFromRound <= roundsInAll(state)).length;
  const present = state.phase === "finished" ? taking : state.players.length;
  expect(state.computers.length === 0 || present + state.computers.length <= state.places).toBe(true);
  expect(new Set(state.computers.map((one) => one.person)).size).toBe(state.computers.length);
  if (state.phase === "lobby") expect(state.computers).toEqual([]);
  for (const computer of state.computers) {
    expect(computer.jumps).toHaveLength(ROOM.ROUND_COUNT);
    expect(computer.hillPlaces).toHaveLength(finishedHills(state));
  }
  // A room wakes while a computer jump is due.
  const dueAtMs = computerDueAtMs(state);
  if (dueAtMs !== null) expect(nextWakeMs(state)).toBeLessThanOrEqual(dueAtMs);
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
  expect(state.hillIds.length).toBeGreaterThan(0);
  expect(new Set(state.hillIds).size).toBe(state.hillIds.length);
  expect(state.round).toBeLessThanOrEqual(roundsInAll(state));
  expect(state.phase === "finished").toBe(state.round === roundsInAll(state) && state.phase !== "round");
  checkComputers(state);
  for (const player of state.players) {
    expect(player.jumps).toHaveLength(ROOM.ROUND_COUNT);
    expect(player.hillPlaces).toHaveLength(finishedHills(state));
  }
  expect(state.bans.length).toBeLessThanOrEqual(ROOM.MAX_BANS);
  expect(state.seen.length).toBeLessThanOrEqual(ROOM.MAX_SEEN_KEYS);
  expect(state.places).toBeGreaterThanOrEqual(ROOM.MIN_PLACES);
  expect(state.places).toBeLessThanOrEqual(ROOM.MAX_PLAYERS);
  expect(typeof state.chatOn).toBe("boolean");
  expect(new Set(state.silenced).size).toBe(state.silenced.length);
  expect(state.silenced.length).toBeLessThanOrEqual(ROOM.MAX_SILENCED);
  const view = viewFor(state, idOf(1), T0);
  const json = JSON.stringify(view);
  expect(json).not.toContain("hash:");
  expect(json).not.toContain("inputs");
  expect(json).not.toContain("net:");
  const secrets = state.bans.flatMap((ban) => (ban.network === null ? [ban.player] : [ban.player, ban.network]));
  for (const secret of secrets) expect(json).not.toContain(secret);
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

/** What a room under way mostly hears: its leader starting, its players jumping the running round, and time. */
function playingEvent(state: RoomState, rand: (below: number) => number): RoomEvent {
  const player = state.players[rand(Math.max(1, state.players.length))]?.id ?? idOf(1);
  const kind = rand(10);
  if (kind === 0) return { type: "tick" };
  if (kind < 4) return { type: "start", player: state.hostId ?? player };
  return { type: "jump", player, round: state.round, inputs: rand(2) === 0 ? "ok" : "far" };
}

describe("a room with several hills", () => {
  it("keeps a valid shape and wakes through any order of events, up to the later hills", () => {
    let furthest = 0;
    let waited = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const rand = generator(seed);
      let state = roomWith(["Ala", "Ola", "Ewa"]);
      // Every other room plays with computer jumpers on its free places, from two to sixteen of them.
      if (seed % 4 < 2) {
        state = decide(state, { type: "places", player: idOf(1), places: 3 + rand(14) }, depsAt(T0)).state;
        state = decide(state, { type: "computers", player: idOf(1), level: 5 }, depsAt(T0)).state;
      }
      const hillIds = ["own-3", HILL, "own-16"];
      state = decide(
        state,
        { type: "settings", player: idOf(1), hillIds, doubleCup: seed % 2 === 0 },
        depsAt(T0),
      ).state;
      let nowMs = T0;
      for (let step = 0; step < 150; step++) {
        nowMs += rand(20) === 0 ? ROOM.ROUND_MS : rand(2_000);
        // Mostly play, so that histories reach the later hills; the rest is anything at all.
        const played = rand(5) === 0 ? randomEvent(rand) : playingEvent(state, rand);
        // Some rooms hold no jumper, so their breaks wait for the leader.
        const event: RoomEvent = seed % 4 === 0 && played.type === "jump" ? { type: "tick" } : played;
        const first = decide(deepFreeze(state), deepFreeze(event), depsAt(nowMs, { newSeed: rand(0x7fffffff) }));
        expect(jsonState(first.state)).toEqual(first.state);
        checkInvariants(first.state);
        state = first.state;
        furthest = Math.max(furthest, state.round);
        if (state.phase === "between" && state.nextRoundAtMs === null && !state.ended) waited += 1;
      }
    }
    expect(furthest).toBeGreaterThan(ROOM.ROUND_COUNT * 3);
    expect(waited).toBeGreaterThan(0);
  });
});
