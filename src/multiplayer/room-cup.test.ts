import { describe, expect, it } from "vitest";

import { OWN_HILLS } from "../game/hill-choice";
import { decide, viewFor, type RoomEvent, type RoomState } from "./room";
import { parseClientMessage, parseServerMessage } from "./room-protocol";
import { ROOM } from "./room-rules";
import { hillOfRound, roundOnHill, roundsInAll, scheduleOf } from "./room-schedule";
import { T0, act, deepFreeze, depsAt, helloEvent, idOf, join, keyOf, roomWith } from "./test-support/room-fixtures";

const host = idOf(1);
const LIST = OWN_HILLS.map((hill) => hill.id);
const [FIRST = "", SECOND = "", THIRD = ""] = LIST;

const ticked = (state: RoomState, hillIds: readonly string[], doubleCup = false): RoomState =>
  act(state, { type: "settings", player: host, hillIds, doubleCup }).state;

const cupRoom = (count: number, hillIds: readonly string[], doubleCup = false): RoomState =>
  ticked(roomWith(Array.from({ length: count }, (_value, i) => `Player ${i + 1}`)), hillIds, doubleCup);

/** Moves through the events, each of which the room must accept. */
const apply = (state: RoomState, events: readonly RoomEvent[], nowMs = T0): RoomState =>
  events.reduce((current, event) => {
    const result = act(current, event, nowMs);
    expect([event.type, result.refused]).toEqual([event.type, null]);
    return result.state;
  }, state);

const start = (state: RoomState, by = host): RoomState => apply(state, [{ type: "start", player: by }]);

const jump = (state: RoomState, n: number, inputs: string): RoomState =>
  apply(state, [{ type: "jump", player: idOf(n), round: state.round, inputs }]);

/** One whole round: the leader starts it, the named players jump, and its time runs out for anyone left. */
function round(state: RoomState, jumps: Readonly<Record<number, string>>, by = host): RoomState {
  const next = Object.entries(jumps).reduce(
    (current, [n, inputs]) => jump(current, Number(n), inputs),
    start(state, by),
  );
  return next.phase === "round" ? apply(next, [{ type: "tick" }], T0 + ROOM.ROUND_MS) : next;
}

const hill = (state: RoomState, jumps: Readonly<Record<number, string>>): RoomState =>
  round(round(state, jumps), jumps);

const rowsOf = (state: RoomState) => viewFor(state, host, T0).players;
const cupOf = (state: RoomState) => rowsOf(state).map((p) => [p.cupPoints, p.cupPlace, p.lastCupPoints]);
const placesOf = (state: RoomState) => state.players.map((player) => player.hillPlaces);

describe("the schedule of a room", () => {
  it("counts rounds on through the hills, twice over in a double cup", () => {
    const series = { hillIds: [FIRST, SECOND], doubleCup: true };
    expect(scheduleOf(series)).toEqual([FIRST, SECOND, FIRST, SECOND]);
    expect(roundsInAll(series)).toBe(8);
    expect([0, 1, 2, 3, 4, 5, 8].map((at) => hillOfRound(series, at))).toEqual([
      FIRST,
      FIRST,
      FIRST,
      SECOND,
      SECOND,
      FIRST,
      SECOND,
    ]);
    expect([0, 1, 2, 3, 4].map(roundOnHill)).toEqual([0, 1, 2, 1, 2]);
  });
});

describe("the leader's choice of hills", () => {
  it("keeps the ticked hills in the order of the hill list, each once", () => {
    const state = ticked(roomWith(["Ala"]), [THIRD, FIRST, THIRD], true);
    expect([state.hillIds, state.doubleCup]).toEqual([[FIRST, THIRD], true]);
    expect(viewFor(state, host, T0)).toMatchObject({ hillIds: [FIRST, THIRD], doubleCup: true, hillId: FIRST });
  });

  it.each([
    ["no hill", []],
    ["an unknown hill among known ones", [FIRST, "own-999"]],
  ])("refuses %s", (_what, hillIds) => {
    const state = roomWith(["Ala"]);
    const result = act(state, { type: "settings", player: host, hillIds, doubleCup: false });
    expect(result.refused).toBe("badHill");
    expect(result.state).toBe(state);
  });

  it("belongs to the leader in the lobby and changes nothing when it says the same", () => {
    const state = cupRoom(2, [FIRST, SECOND]);
    const other = { type: "settings", player: idOf(2), hillIds: [FIRST], doubleCup: false } as const;
    expect(act(state, other).refused).toBe("notHost");
    expect(act(state, { ...other, player: host, hillIds: [SECOND, FIRST] }, T0 + 120_000).state).toBe(state);
    expect(act(start(state), { ...other, player: host }).refused).toBe("wrongPhase");
  });

  it("is read from a message with the hills and the double cup, and nothing else", () => {
    const message = { type: "settings", hillIds: [FIRST, SECOND], doubleCup: true };
    expect(parseClientMessage(message)).toEqual(message);
    expect(parseClientMessage({ type: "settings", hillId: FIRST })).toBeNull();
    expect(parseClientMessage({ ...message, doubleCup: 1 })).toBeNull();
    expect(parseClientMessage({ ...message, hillIds: FIRST })).toBeNull();
    expect(parseClientMessage({ ...message, hillIds: [FIRST, 3] })).toBeNull();
  });

  it("is spoken in protocol 3, so an older game is told to update", () => {
    expect(ROOM.PROTOCOL).toBe(3);
    const old = act(roomWith(["Ala"]), helloEvent(keyOf(2), "Ola", 1, 2));
    expect(old.refused).toBe("otherRevision");
  });
});

const opened = () => cupRoom(3, [FIRST, SECOND]);

const firstHill = () => hill(opened(), { 1: "far", 2: "ok", 3: "short" });

describe("a room with two hills", () => {
  it("gives cup points by the places of the hill as its second round ends", () => {
    const after = round(opened(), { 1: "far", 2: "ok", 3: "short" });
    expect(placesOf(after)).toEqual([[], [], []]);
    expect(cupOf(after)).toEqual([
      [0, null, 0],
      [0, null, 0],
      [0, null, 0],
    ]);
    const state = firstHill();
    expect(state.phase).toBe("between");
    expect(state.nextRoundAtMs).not.toBeNull();
    expect(placesOf(state)).toEqual([[1], [2], [3]]);
    expect(cupOf(state)).toEqual([
      [100, 1, 100],
      [80, 2, 80],
      [60, 3, 60],
    ]);
    const view = viewFor(state, host, T0);
    expect([view.round, view.hillId]).toEqual([2, FIRST]);
    expect(view.players.map((p) => [p.totalPoints, p.place])).toEqual([
      [160, 1],
      [100, 2],
      [80, 3],
    ]);
  });

  it("opens the next hill with empty jumps and sums the cup to its end", () => {
    const opening = start(firstHill());
    const view = viewFor(opening, host, T0);
    expect([view.phase, view.round, view.hillId]).toEqual(["round", 3, SECOND]);
    expect(view.players.map((p) => [p.scores, p.totalPoints])).toEqual([
      [[null, null], 0],
      [[null, null], 0],
      [[null, null], 0],
    ]);
    const end = hill(firstHill(), { 1: "short", 2: "far", 3: "ok" });
    expect([end.phase, end.round, end.nextRoundAtMs]).toEqual(["finished", 4, null]);
    expect(placesOf(end)).toEqual([
      [1, 3],
      [2, 1],
      [3, 2],
    ]);
    expect(cupOf(end)).toEqual([
      [160, 2, 60],
      [180, 1, 100],
      [140, 3, 80],
    ]);
    expect(act(end, { type: "start", player: host }).refused).toBe("wrongPhase");
  });

  it("starts the next hill by itself with the seed drawn for it", () => {
    const between = firstHill();
    const dueMs = between.nextRoundAtMs ?? 0;
    const next = act(between, { type: "tick" }, dueMs, { newSeed: 5 }).state;
    expect([next.phase, next.round, next.roundSeed]).toEqual(["round", 3, 5]);
    expect(next.players.every((player) => player.jumps.every((one) => one === null))).toBe(true);
  });

  it("lets somebody who arrived in round 2 in from the next hill, without points for the first", () => {
    let state = round(opened(), { 1: "far", 2: "ok", 3: "short" });
    state = join(start(state), 4);
    state = jump(jump(jump(state, 1, "far"), 2, "ok"), 3, "short");
    const newcomer = rowsOf(state)[3];
    expect(newcomer).toMatchObject({ joinsFromRound: 3, place: null, cupPoints: 0, cupPlace: null });
    expect(state.players[3]?.hillPlaces).toEqual([null]);
    state = hill(state, { 1: "ok", 2: "short", 3: "fell", 4: "far" });
    expect(state.players[3]?.hillPlaces).toEqual([null, 1]);
    expect(rowsOf(state)[3]).toMatchObject({ cupPoints: 100, cupPlace: 4, lastCupPoints: 100 });
  });

  it("lets somebody who arrived on the second hill score with the round they jump", () => {
    let state = start(firstHill());
    state = join(state, 4);
    expect(state.players[3]).toMatchObject({ joinsFromRound: 4, hillPlaces: [null] });
    state = jump(jump(jump(state, 1, "far"), 2, "ok"), 3, "short");
    expect(state.phase).toBe("between");
    state = round(state, { 1: "far", 2: "ok", 3: "short", 4: "far" });
    expect(state.players[3]?.hillPlaces).toEqual([null, 3]);
    expect(rowsOf(state)[3]?.cupPoints).toBe(60);
  });

  it("keeps the places of a player whose connection was lost and came back", () => {
    let state = apply(firstHill(), [{ type: "disconnect", player: idOf(2) }]);
    state = join(state, 2);
    expect(state.players[1]?.hillPlaces).toEqual([2]);
    expect(rowsOf(state)[1]?.cupPoints).toBe(80);
  });

  it("never changes places already given when somebody leaves, and starts the one who returns afresh", () => {
    let state = apply(firstHill(), [{ type: "leave", player: host }]);
    expect(placesOf(state)).toEqual([[2], [3]]);
    expect(viewFor(state, null, T0).players.map((p) => [p.cupPoints, p.cupPlace])).toEqual([
      [80, 1],
      [60, 2],
    ]);
    state = join(state, 1);
    expect(state.players[2]).toMatchObject({ hillPlaces: [null], joinsFromRound: 3 });
  });

  it("opens the next hill by itself once the stand-in of a lost leader leads", () => {
    const lost = apply(firstHill(), [{ type: "disconnect", player: host }]);
    const taken = apply(lost, [{ type: "tick" }], T0 + ROOM.LEADER_TAKEOVER_MS);
    expect(taken.hostId).toBe(idOf(2));
    const dueMs = taken.nextRoundAtMs ?? 0;
    const next = apply(taken, [{ type: "tick" }], dueMs);
    expect([next.phase, next.round]).toEqual(["round", 3]);
    expect(placesOf(next)).toEqual([[1], [2], [3]]);
  });

  it("gives no place and no points to a player who made no jump on the hill", () => {
    const state = hill(opened(), { 1: "far", 2: "fell" });
    expect(placesOf(state)).toEqual([[1], [2], [null]]);
    expect(cupOf(state)[2]).toEqual([0, null, 0]);
    // The table of the hill promises no place the cup does not pay for.
    expect(rowsOf(state).map((p) => p.place)).toEqual([1, 2, null]);
  });

  it("starts over in the lobby with the same hills and an empty cup", () => {
    const end = hill(firstHill(), { 1: "short", 2: "far", 3: "ok" });
    const again = apply(end, [{ type: "rematch", player: host }]);
    expect([again.phase, again.round, again.hillIds]).toEqual(["lobby", 0, [FIRST, SECOND]]);
    expect(placesOf(again)).toEqual([[], [], []]);
    expect(cupOf(again)).toEqual([
      [0, null, 0],
      [0, null, 0],
      [0, null, 0],
    ]);
    expect(viewFor(again, host, T0).hillId).toBe(FIRST);
  });
});

describe("ties and a double series", () => {
  it("shares the place of equal jumps and of equal cup records to the end", () => {
    let state = cupRoom(2, [FIRST, SECOND]);
    state = hill(state, { 1: "far", 2: "far" });
    expect(placesOf(state)).toEqual([[1], [1]]);
    state = hill(state, { 1: "ok", 2: "ok" });
    expect(cupOf(state)).toEqual([
      [200, 1, 100],
      [200, 1, 100],
    ]);
    let crossed = hill(cupRoom(2, [FIRST, SECOND]), { 1: "far", 2: "ok" });
    crossed = hill(crossed, { 1: "ok", 2: "far" });
    expect(cupOf(crossed).map(([points, place]) => [points, place])).toEqual([
      [180, 1],
      [180, 1],
    ]);
  });

  it("puts more wins first among equal points", () => {
    let state = hill(cupRoom(5, [FIRST, SECOND]), { 1: "far", 2: "ok", 3: "short", 4: "fell" });
    state = hill(state, { 2: "far", 3: "ok", 4: "fell", 5: "short" });
    expect(rowsOf(state)[0]).toMatchObject({ cupPoints: 100, cupPlace: 3 });
    expect(rowsOf(state)[3]).toMatchObject({ cupPoints: 100, cupPlace: 4 });
  });

  it("jumps the whole series twice in a double cup of three hills", () => {
    let state = cupRoom(2, [FIRST, SECOND, THIRD], true);
    const hills: string[] = [];
    const playSeries = (current: RoomState): RoomState => {
      if (current.phase === "finished") return current;
      const next = hill(current, { 1: "far", 2: "ok" });
      hills.push(viewFor(next, host, T0).hillId);
      return playSeries(next);
    };
    state = playSeries(state);
    expect(hills).toEqual([FIRST, SECOND, THIRD, FIRST, SECOND, THIRD]);
    expect(state.round).toBe(12);
    expect(cupOf(state)).toEqual([
      [600, 1, 100],
      [480, 2, 80],
    ]);
  });

  it("keeps the view of sixteen players and forty-six rounds to a few kilobytes", () => {
    let state = cupRoom(2, LIST, true);
    state = Array.from({ length: 14 }, (_value, i) => i + 3).reduce<RoomState>(
      (current, n) => join(current, n, "Abcdefghijklmnop"),
      { ...state, places: ROOM.MAX_PLAYERS },
    );
    const all = Object.fromEntries(state.players.map((_player, i) => [i + 1, "far"]));
    const play = (current: RoomState): RoomState => (current.phase === "finished" ? current : play(hill(current, all)));
    state = play(state);
    expect(state.round).toBe(LIST.length * 4);
    const view = viewFor(state, host, T0);
    const text = JSON.stringify({ type: "room", view });
    expect(text.length).toBeLessThan(8_000);
    expect(parseServerMessage(JSON.parse(text))).toEqual({ type: "room", view });
  });
});

const onSecondHill = () => {
  const between = hill(cupRoom(2, [FIRST, SECOND]), { 1: "far", 2: "ok" });
  return jump(start(between), 1, "short");
};

describe("messages of a hill that is over", () => {
  it.each([1, 2])("refuses a jump and a phase of round %i as wrongRound and changes nothing", (old) => {
    const state = deepFreeze(onSecondHill());
    // The same input as the jump of round 3, which lies in the same place of the new hill.
    for (const player of [host, idOf(2)]) {
      const sent = decide(state, { type: "jump", player, round: old, inputs: "short" }, depsAt(T0));
      expect([sent.refused, sent.state]).toEqual(["wrongRound", state]);
      const flight = decide(state, { type: "phase", player, round: old, phase: "flying", from: "gate" }, depsAt(T0));
      expect([flight.refused, flight.state]).toEqual(["wrongRound", state]);
    }
  });

  it("refuses them as wrongRound between the hills after it as well", () => {
    const state = apply(onSecondHill(), [{ type: "jump", player: idOf(2), round: 3, inputs: "ok" }]);
    expect(state.phase).toBe("between");
    const late = act(state, { type: "jump", player: host, round: 2, inputs: "far" });
    expect([late.refused, late.state]).toEqual(["wrongRound", state]);
    expect(act(state, { type: "phase", player: host, round: 1, phase: "gate", from: "gate" }).refused).toBe(
      "wrongRound",
    );
  });

  it("accepts a repeated jump in silence, also the one that ended the hill", () => {
    const between = hill(cupRoom(2, [FIRST, SECOND]), { 1: "far", 2: "ok" });
    const again = act(between, { type: "jump", player: idOf(2), round: 2, inputs: "ok" });
    expect([again.refused, again.state]).toEqual([null, between]);
  });
});

const unjumped = (): RoomState => hill(cupRoom(3, [FIRST, SECOND]), {});
const waiting = (state: RoomState) => [state.phase, state.nextRoundAtMs];

describe("a hill nobody jumped", () => {
  const later = T0 + ROOM.ROUND_MS;

  it("waits for the leader's button instead of starting the next hill by itself", () => {
    const state = unjumped();
    expect(waiting(state)).toEqual(["between", null]);
    const passed = apply(state, [{ type: "tick" }], later + ROOM.NEXT_ROUND_MS);
    expect(waiting(passed)).toEqual(["between", null]);
    const next = start(passed);
    expect([next.phase, next.round]).toEqual(["round", 3]);
  });

  it("ends by its idle limit", () => {
    const state = unjumped();
    expect(apply(state, [{ type: "tick" }], state.lastActivityMs + ROOM.IDLE_ROOM_MS).ended).toBe(true);
  });

  it("keeps waiting through an act of the leader, a hand over, a return and a stand-in", () => {
    const state = unjumped();
    expect(waiting(apply(state, [{ type: "chatOn", player: host, on: false }], later))).toEqual(["between", null]);
    const handed = apply(state, [{ type: "handOver", player: host, id: state.players[1]?.shortId ?? "" }], later);
    expect([handed.hostId, ...waiting(handed)]).toEqual([idOf(2), "between", null]);
    const lost = apply(state, [{ type: "disconnect", player: host }], later);
    expect(waiting(join(lost, 1, undefined, later))).toEqual(["between", null]);
    const taken = apply(lost, [{ type: "tick" }], later + ROOM.LEADER_TAKEOVER_MS);
    expect([taken.hostId, ...waiting(taken)]).toEqual([idOf(2), "between", null]);
    const reclaimed = join(taken, 1, undefined, later + ROOM.LEADER_TAKEOVER_MS);
    expect([reclaimed.hostId, ...waiting(reclaimed)]).toEqual([host, "between", null]);
  });

  it("counts a jump in either round of the hill, and no other hill's", () => {
    const firstRound = round(cupRoom(3, [FIRST, SECOND, THIRD]), { 2: "ok" });
    const over = round(firstRound, {});
    expect(over.nextRoundAtMs).not.toBeNull();
    const second = hill(over, {});
    expect(waiting(second)).toEqual(["between", null]);
  });

  it("changes nothing between the two rounds of a hill", () => {
    const state = round(cupRoom(3, [FIRST, SECOND]), {});
    expect([state.round, state.nextRoundAtMs === null]).toEqual([1, false]);
  });
});
