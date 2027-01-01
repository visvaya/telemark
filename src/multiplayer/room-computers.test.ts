import { describe, expect, it } from "vitest";

import { ROOM_RIVALS } from "../game/competition-rivals";
import type { CpuLevelSetting } from "../game/competition-common";
import { OWN_HILLS } from "../game/hill-choice";
import { listedFieldsOf, nextWakeMs, viewFor, type RoomEvent, type RoomState } from "./room";
import { parseClientMessage, parseServerMessage, type RoomView } from "./room-protocol";
import { ROOM } from "./room-rules";
import { T0, act, idOf, join, jsonState, parseJson, roomWith } from "./test-support/room-fixtures";

const host = idOf(1);
const [FIRST = "", SECOND = ""] = OWN_HILLS.map((hill) => hill.id);
const FIRST_MS = 10_000;
const GAP_MS = 2000;

const apply = (state: RoomState, event: RoomEvent, nowMs = T0, overrides = {}): RoomState => {
  const result = act(state, event, nowMs, overrides);
  expect([event.type, result.refused]).toEqual([event.type, null]);
  return result.state;
};

/** A room of the named players with computer jumpers of this level, and this many places. */
function room(names: readonly string[], places: number = ROOM.DEFAULT_PLACES, level: CpuLevelSetting = 2): RoomState {
  const made = apply(roomWith(names), { type: "places", player: host, places });
  return apply(made, { type: "computers", player: host, level });
}

const start = (state: RoomState, nowMs = T0): RoomState => apply(state, { type: "start", player: host }, nowMs);

const jump = (state: RoomState, n: number, inputs = "ok", nowMs = T0): RoomState =>
  apply(state, { type: "jump", player: idOf(n), round: state.round, inputs }, nowMs);

const tick = (state: RoomState, nowMs: number, overrides = {}): RoomState =>
  apply(state, { type: "tick" }, nowMs, overrides);

/** Ticks until the round is over, as the alarm of the room rings for each computer jumper. */
function finishComputers(state: RoomState, nowMs = T0, overrides = {}): RoomState {
  if (state.phase !== "round") return state;
  const next = tick(state, nowMs, overrides);
  expect(next).not.toBe(state);
  return finishComputers(next, nowMs, overrides);
}

/** A whole round: started, jumped by the named players and then by the computer jumpers. */
function round(state: RoomState, people: readonly number[], nowMs = T0): RoomState {
  const jumped = people.reduce((now, n) => jump(now, n, "ok", nowMs), start(state, nowMs));
  return finishComputers(jumped, nowMs);
}

const hill = (state: RoomState, people: readonly number[]): RoomState => round(round(state, people), people);

const jumped = (state: RoomState): number =>
  state.computers.filter((one) => one.jumps[(state.round - 1) % ROOM.ROUND_COUNT] !== null).length;

const persons = (state: RoomState): number[] => state.computers.map((one) => one.person);

const draw = (secret: number, newSeed: number) =>
  apply(room(["Ala"]), { type: "start", player: host }, T0, { newSeed, secretSeed: () => secret }).computers;

/** Computer jumpers whose jumps score these points in turn, in the order of the field. */
const scoring = (points: readonly number[]) => {
  let calls = 0;
  return { computerJump: () => ({ distanceM: 100, points: points[calls++ % points.length] ?? 0, fell: false }) };
};
const scoredRound = (state: RoomState, points: readonly number[]) =>
  finishComputers(jump(start(state), 1), T0, scoring(points));
const twoHills = () =>
  apply(room(["Ala"], 4), { type: "settings", player: host, hillIds: [FIRST, SECOND], doubleCup: false });

/** A round the person lets pass: its three computer jumpers jump while the room waits, then its deadline comes. */
function computersAlone(state: RoomState): RoomState {
  const after = [1, 2, 3].reduce((now) => tick(now, T0 + ROOM.ROUND_MS - 1), start(state));
  expect(jumped(after)).toBe(3);
  return tick(after, T0 + ROOM.ROUND_MS);
}

describe("the computer jumpers of a room", () => {
  it("are off in a new room, which then starts with its people only", () => {
    const state = roomWith(["Ala", "Ola"]);
    expect(state.computerLevel).toBeNull();
    expect(start(state).computers).toEqual([]);
  });

  it("are switched on and off by the leader, in the lobby only", () => {
    const state = roomWith(["Ala", "Ola"]);
    const on = apply(state, { type: "computers", player: host, level: 5 });
    expect(on.computerLevel).toBe(5);
    expect(apply(on, { type: "computers", player: host, level: 5 })).toBe(on);
    expect(apply(on, { type: "computers", player: host, level: null }).computerLevel).toBeNull();
    expect(act(state, { type: "computers", player: idOf(2), level: 1 }).refused).toBe("notHost");
    expect(act(start(state), { type: "computers", player: host, level: 1 }).refused).toBe("wrongPhase");
  });

  it.each([
    ["two people of eight places", ["Ala", "Ola"], 8, 6],
    ["a room of two places that is full", ["Ala", "Ola"], 2, 0],
    ["one person of two places", ["Ala"], 2, 1],
    ["one person of sixteen places", ["Ala"], 16, 15],
    ["two people of sixteen places", ["Ala", "Ola"], 16, 14],
  ] as const)("take the free places as the competition starts: %s", (_what, names, places, count) => {
    const state = start(room(names, places));
    expect(state.computers).toHaveLength(count);
    expect(new Set(persons(state)).size).toBe(count);
    for (const one of state.computers) {
      expect(ROOM_RIVALS[one.person]).toBeDefined();
      expect(one.jumps).toEqual([null, null]);
      expect(one.record.level).toBe(2);
    }
  });

  it("are as many as the places lowered in the lobby leave", () => {
    const lowered = apply(room(["Ala", "Ola"], 16), { type: "places", player: host, places: 3 });
    expect(start(lowered).computers).toHaveLength(1);
  });

  it("are drawn from the secret seed, never from the seed of the round that players are sent", () => {
    expect(draw(1, 100)).toEqual(draw(1, 200));
    expect(draw(1, 100)).not.toEqual(draw(2, 100));
  });

  it("jump one a call: the first 10 s after the start, then one every 2 s, while a person still has to", () => {
    let state = start(room(["Ala", "Ola"], 5));
    expect(nextWakeMs(state)).toBe(T0 + FIRST_MS);
    expect(jumped(tick(state, T0 + FIRST_MS - 1))).toBe(0);
    state = tick(state, T0 + FIRST_MS);
    expect(jumped(state)).toBe(1);
    expect(nextWakeMs(state)).toBe(T0 + FIRST_MS + GAP_MS);
    expect(jumped(tick(state, T0 + FIRST_MS + GAP_MS - 1))).toBe(1);
    // Late: still one a call.
    state = tick(state, T0 + FIRST_MS + 10 * GAP_MS);
    expect(jumped(state)).toBe(2);
  });

  it("jump at once, still one a call, when no person holds the round up, and the last one ends it", () => {
    let state = jump(jump(start(room(["Ala", "Ola"], 5)), 1), 2);
    expect(state.phase).toBe("round");
    expect(nextWakeMs(state)).toBeLessThanOrEqual(T0);
    for (const count of [1, 2]) {
      state = tick(state, T0 + 1);
      expect([state.phase, jumped(state)]).toEqual(["round", count]);
    }
    state = tick(state, T0 + 1);
    expect([state.phase, jumped(state)]).toEqual(["between", 3]);
  });

  it("are computed on the hill of the round with their own record and a secret seed each", () => {
    const calls: unknown[][] = [];
    let seed = 0;
    const overrides = {
      secretSeed: () => ++seed,
      computerJump: (...args: unknown[]) => {
        calls.push(args);
        return { distanceM: 90, points: 40, fell: false };
      },
    };
    let state = apply(room(["Ala"], 3), { type: "start", player: host }, T0, overrides);
    state = jump(state, 1);
    state = finishComputers(state, T0, overrides);
    expect(calls).toEqual(state.computers.map((one, at) => [state.hillIds[0], one.record, at + 2]));
  });

  it("leave a jump out, like a person who did not jump, when the deadline of the round comes", () => {
    const state = tick(start(room(["Ala"], 4)), T0 + ROOM.ROUND_MS);
    expect(state.phase).toBe("between");
    expect(jumped({ ...state, round: 1 })).toBe(0);
  });

  it("keep no room alive: their jumps do not renew its activity", () => {
    const state = jump(start(room(["Ala"], 3)), 1);
    expect(tick(state, T0 + 80_000).lastActivityMs).toBe(state.lastActivityMs);
  });

  it("jump the second round with the same field and every next hill with new forms", () => {
    const series = apply(room(["Ala"], 4), {
      type: "settings",
      player: host,
      hillIds: [FIRST, SECOND],
      doubleCup: false,
    });
    const first = round(series, [1]);
    const secondRound = start(first);
    expect(secondRound.computers.map((one) => one.record)).toEqual(first.computers.map((one) => one.record));
    const next = apply(finishComputers(jump(secondRound, 1)), { type: "start", player: host }, T0, {
      secretSeed: () => 9,
    });
    expect(persons(next)).toEqual(persons(first));
    for (const [at, one] of next.computers.entries()) {
      const before = first.computers[at]?.record;
      expect([one.record.talent1, one.record.talent2, one.record.level]).toEqual([
        before?.talent1,
        before?.talent2,
        before?.level,
      ]);
      expect([one.record.form1, one.record.form2]).not.toEqual([before?.form1, before?.form2]);
      expect(one.jumps).toEqual([null, null]);
      expect(one.hillPlaces).toHaveLength(1);
    }
  });

  it("stand on the hill and in the cup with the people, equal totals sharing a place", () => {
    const series = apply(room(["Ala"], 3), {
      type: "settings",
      player: host,
      hillIds: [FIRST, SECOND],
      doubleCup: false,
    });
    // The person jumps 50 points a round, and so does the first computer jumper; the other 45.
    let calls = 0;
    const overrides = { computerJump: () => ({ distanceM: 100, points: calls++ % 2 === 0 ? 50 : 45, fell: false }) };
    const oneRound = (state: RoomState) => finishComputers(jump(start(state), 1), T0, overrides);
    const state = oneRound(oneRound(series));
    const view = viewFor(state, host, T0);
    expect(view.players.map((one) => [one.totalPoints, one.place, one.cupPoints, one.cupPlace])).toEqual([
      [100, 1, 100, 1],
    ]);
    expect(view.computers.map((one) => [one.totalPoints, one.place, one.cupPoints, one.cupPlace])).toEqual([
      [100, 1, 100, 1],
      [90, 3, 60, 3],
    ]);
    expect(parseServerMessage({ type: "room", view: parseJson(JSON.stringify(view)) })).toEqual({ type: "room", view });
    expect(jsonState(state)).toEqual(state);
  });

  it("send nobody their record", () => {
    const view = viewFor(start(room(["Ala"], 4)), host, T0);
    expect(view.computerLevel).toBe(2);
    expect(view.computers).toHaveLength(3);
    expect(view.players).toHaveLength(1);
    expect(JSON.stringify(view)).not.toMatch(/talent|form1|record/u);
  });

  it("are not counted in the list of rooms", () => {
    const state = start(room(["Ala", "Ola"], 8));
    expect(listedFieldsOf(state)).toMatchObject({ players: 2, connected: 2, places: 8 });
  });

  it("give their place to somebody who comes in: the last of the running hill while the cup has no places", () => {
    const before = scoredRound(twoHills(), [60, 40, 50]);
    const joined = join(before, 2);
    expect(persons(joined)).toEqual(persons(before).filter((_person, at) => at !== 1));
    expect(joined.players.at(-1)?.joinsFromRound).toBe(2);
  });

  it("give the place of the last in the cup first, whatever the running hill says", () => {
    const first = scoredRound(scoredRound(twoHills(), [40, 60, 50]), [40, 60, 50]);
    const before = scoredRound(first, [70, 30, 50]);
    const joined = join(before, 2);
    expect(persons(joined)).toEqual(persons(before).slice(1));
    // The places already given stay as they were.
    expect(joined.computers.map((one) => one.hillPlaces)).toEqual(
      before.computers.slice(1).map((one) => one.hillPlaces),
    );
    expect(joined.players.map((one) => one.hillPlaces)).toEqual([before.players[0]?.hillPlaces, [null]]);
  });

  it("end the round when the one taken over was all it still waited for", () => {
    const state = jump(start(room(["Ala"], 2)), 1);
    const joined = join(state, 2);
    expect([joined.phase, joined.computers]).toEqual(["between", []]);
  });

  it("stay when somebody comes in to a place that is free", () => {
    const state = apply(start(room(["Ala", "Ola"], 4)), { type: "leave", player: idOf(2) });
    expect(state.computers).toHaveLength(2);
    expect(join(state, 3).computers).toHaveLength(2);
  });

  it("keep the final table when somebody comes in after the end", () => {
    const state = hill(room(["Ala"], 2), [1]);
    expect(state.phase).toBe("finished");
    expect(join(state, 2).computers).toEqual(state.computers);
  });

  it("take the place of somebody who left only from the next hill on", () => {
    const series = apply(room(["Ala", "Ola"], 4), {
      type: "settings",
      player: host,
      hillIds: [FIRST, SECOND],
      doubleCup: false,
    });
    const gone = apply(start(series), { type: "leave", player: idOf(2) });
    const secondRound = start(finishComputers(jump(gone, 1)));
    expect(secondRound.computers).toHaveLength(2);
    const next = start(finishComputers(jump(secondRound, 1)));
    expect(next.computers).toHaveLength(3);
    expect(next.computers.map((one) => one.hillPlaces.length)).toEqual([1, 1, 1]);
    expect(next.computers[2]?.hillPlaces).toEqual([null]);
    expect(new Set(persons(next)).size).toBe(3);
  });

  it("do not carry a series on by themselves: after a hill no person jumped, the next waits for the leader", () => {
    const series = apply(room(["Ala"], 4), {
      type: "settings",
      player: host,
      hillIds: [FIRST, SECOND],
      doubleCup: false,
    });
    const over = computersAlone(computersAlone(series));
    expect(over.computers.flatMap((one) => one.hillPlaces)).not.toContain(null);
    expect([over.phase, over.round, over.nextRoundAtMs]).toEqual(["between", 2, null]);
  });

  it("go with the room when the last person leaves", () => {
    const state = apply(start(room(["Ala"], 8)), { type: "leave", player: host });
    expect([state.ended, state.computers, nextWakeMs(state)]).toEqual([true, [], null]);
  });

  it("are cleared by the rematch, which keeps their level", () => {
    const again = apply(hill(room(["Ala"], 4), [1]), { type: "rematch", player: host });
    expect([again.computers, again.computerLevel]).toEqual([[], 2]);
    expect(start(again).computers).toHaveLength(3);
  });
});

describe("the message that sets the computer jumpers", () => {
  it.each([null, 0, 5])("reads the level %s", (level) => {
    expect(parseClientMessage({ type: "computers", level })).toEqual({ type: "computers", level });
  });

  it.each([{}, { level: 6 }, { level: "1" }, { level: 1.5 }, { level: 1, more: true }])("refuses %o", (rest) => {
    expect(parseClientMessage({ type: "computers", ...rest })).toBeNull();
  });
});

const started = () => viewFor(start(room(["Ala"], 3)), host, T0);

describe("a view with computer jumpers", () => {
  it.each([
    ["two of the same person", (all: RoomView["computers"]) => [all[0], all[0]]],
    ["a person there is none of", (all: RoomView["computers"]) => [{ ...all[0], person: ROOM_RIVALS.length }, all[1]]],
    ["a record in it", (all: RoomView["computers"]) => [{ ...all[0], record: {} }, all[1]]],
    [
      "more than fit a room",
      (all: RoomView["computers"]) => Array.from({ length: 16 }, (_value, person) => ({ ...all[0], person })),
    ],
  ])("is refused with %s", (_what, change) => {
    const view = started();
    expect(parseServerMessage({ type: "room", view })).not.toBeNull();
    expect(parseServerMessage({ type: "room", view: { ...view, computers: change(view.computers) } })).toBeNull();
  });
});
