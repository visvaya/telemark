import { describe, expect, it } from "vitest";

import { ROOM } from "./room-rules";
import { parseServerMessage } from "./room-protocol";
import { createRoom, decide, nextWakeMs, viewFor, type RoomEvent, type RoomState } from "./room";
import {
  HILL,
  SEED,
  T0,
  act,
  deepFreeze,
  depsAt,
  helloEvent,
  idOf,
  join,
  keyOf,
  newRoom,
  parseJson,
  roomWith,
} from "./test-support/room-fixtures";

const host = idOf(1);
const second = idOf(2);
const players = (state: RoomState) => viewFor(state, host, T0).players;

function startRound(state: RoomState, at = T0, seed = SEED): RoomState {
  return act(state, { type: "start", player: host }, at, { newSeed: seed }).state;
}

function jumped(state: RoomState, player: string, inputs: string, at = T0): RoomState {
  return act(state, { type: "jump", player, round: state.round, inputs }, at).state;
}

function roundOneOfTwo(): RoomState {
  let state = roomWith(["Ala", "Ola"]);
  state = startRound(state);
  state = jumped(state, host, "ok");
  return jumped(state, second, "far");
}

function finishedRoom(): RoomState {
  let state = roundOneOfTwo();
  state = act(state, { type: "start", player: host }, T0 + 1000, { newSeed: 99 }).state;
  state = jumped(state, host, "ok", T0 + 1000);
  return jumped(state, second, "far", T0 + 1000);
}

describe("joining and leaving a room", () => {
  it("makes the first to join the host and names players with short ids", () => {
    const state = roomWith(["  Ala  ", "Ola"]);
    const view = viewFor(state, host, T0);
    expect(view.hostId).toBe("p1");
    expect(view.players.map((p) => [p.id, p.name, p.host, p.own])).toEqual([
      ["p1", "Ala", true, true],
      ["p2", "Ola", false, false],
    ]);
    expect(viewFor(state, second, T0).players.map((p) => p.own)).toEqual([false, true]);
    expect([...JSON.stringify(view).matchAll(/hash:|key\d/g)]).toEqual([]);
  });

  it("numbers players of one name so they can be told apart", () => {
    const state = roomWith(["Jan", "Ola", "jan", "Jan"]);
    expect(players(state).map((p) => [p.name, p.number])).toEqual([
      ["Jan", 1],
      ["Ola", 1],
      ["jan", 2],
      ["Jan", 3],
    ]);
  });

  it.each([
    ["an empty name", ""],
    ["blanks", "   "],
    ["a blocked name", "kurwa"],
  ])("refuses %s and leaves the room as it was", (_what, name) => {
    const state = newRoom();
    const result = act(state, helloEvent("key9", name));
    expect(result.refused).toBe("badName");
    expect(result.state).toEqual(state);
  });

  it("refuses a game of another revision", () => {
    let state = roomWith(["Ala"]);
    const other = act(state, helloEvent("key2", "Ola", 2));
    expect(other.refused).toBe("otherRevision");
    expect(other.state).toBe(state);
    state = join(state, 2, "Ola", T0, 1);
    expect(players(state)).toHaveLength(2);
  });

  it("refuses a game of another protocol or a server of another revision", () => {
    let state = roomWith(["Ala"]);
    const oldProtocol = act(state, helloEvent("key2", "Ola", 1, ROOM.PROTOCOL + 1));
    expect(oldProtocol.refused).toBe("otherRevision");
    expect(oldProtocol.state).toBe(state);
    const otherServer = act(state, helloEvent("key2", "Ola"), T0, { revision: 2 });
    expect(otherServer.refused).toBe("otherRevision");
    expect(otherServer.state).toBe(state);
    state = join(state, 2, "Ola");
    expect(players(state)).toHaveLength(2);
  });

  it("refuses the 9th player without changing the room", () => {
    let state = roomWith(Array.from({ length: 8 }, (_v, i) => `Player ${i + 1}`));
    const before = state;
    const ninth = act(state, helloEvent("key9", "Ninth"));
    expect(ninth.refused).toBe("full");
    expect(ninth.state).toBe(before);
    state = act(state, helloEvent("key1", "Player 1")).state;
    expect(players(state)).toHaveLength(8);
  });

  it("removes a player lost in the lobby for over 60 s when another wants the last place", () => {
    let state = roomWith(Array.from({ length: 8 }, (_v, i) => `Player ${i + 1}`));
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    const ticked = act(state, { type: "tick" }, T0 + 100_000).state;
    expect(players(ticked)).toHaveLength(8);
    const exact = act(state, helloEvent("key9", "Ninth"), T0 + 61_000);
    expect(exact.refused).toBe("full");
    const later = act(state, helloEvent("key9", "Ninth"), T0 + 61_001);
    expect(later.refused).toBeNull();
    expect(players(later.state).map((p) => p.name)).not.toContain("Player 1");
    expect(players(later.state)).toHaveLength(8);
    expect(viewFor(later.state, null, T0).hostId).toBe("p2");
  });

  it("never refuses a returning player for a full room or a competition in progress", () => {
    let state = roomWith(Array.from({ length: 8 }, (_v, i) => `Player ${i + 1}`));
    state = startRound(state);
    state = act(state, { type: "disconnect", player: second }, T0 + 20_000).state;
    expect(act(state, helloEvent("key9", "Ninth"), T0 + 20_000).refused).toBe("full");
    const back = act(state, helloEvent(keyOf(2), "Player 2"), T0 + 21_000);
    expect(back.refused).toBeNull();
    const player = players(back.state).find((p) => !p.own && p.id === "p2");
    expect(player?.connected).toBe(true);
    expect(players(back.state)).toHaveLength(8);
  });

  it("lets a newcomer into a finished room, waiting for the rematch", () => {
    let state = finishedRoom();
    const before = players(state).map((p) => p.place);
    const newcomer = act(state, helloEvent("key9", "Late"), T0 + 5000);
    expect(newcomer.refused).toBeNull();
    state = newcomer.state;
    const row = players(state)[2];
    expect(row).toMatchObject({ name: "Late", joinsFromRound: 3, place: null, scores: [null, null] });
    expect(
      players(state)
        .slice(0, 2)
        .map((p) => p.place),
    ).toEqual(before);
    state = act(state, { type: "disconnect", player: host }, T0 + 6000).state;
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 7000);
    expect(back.refused).toBeNull();
    expect(players(back.state)[0]?.connected).toBe(true);
  });

  it("lets the newcomer of a finished room jump in the rematch", () => {
    let state = finishedRoom();
    state = join(state, 9, "Late", T0 + 1000);
    state = act(state, { type: "rematch", player: host }, T0 + 2000).state;
    expect(players(state).map((p) => [p.joinsFromRound, p.place])).toEqual([
      [1, null],
      [1, null],
      [1, null],
    ]);
    state = startRound(state, T0 + 2000);
    state = jumped(state, idOf(9), "ok", T0 + 2000);
    expect(players(state)[2]?.scores[0]).toEqual({ distanceM: 100, points: 50, fell: false });
    expect(players(state)[2]?.place).toBe(1);
  });

  it.each(["lobby", "round", "between", "finished"])(
    "when the only player leaves in the %s, the room ends at once",
    (phase) => {
      let state = roomWith(["Ala"]);
      if (phase === "round") state = startRound(state);
      if (phase === "between" || phase === "finished") {
        state = startRound(state);
        state = jumped(state, host, "ok");
      }
      if (phase === "finished") {
        state = startRound(state, T0 + 1000, 99);
        state = jumped(state, host, "ok", T0 + 1000);
      }
      expect(state.phase).toBe(phase);
      const left = act(state, { type: "leave", player: host }, T0 + 2000).state;
      expect(left.ended).toBe(true);
      expect(left.players).toEqual([]);
      expect(left.hostId).toBeNull();
      expect(left.phase).toBe("lobby");
      expect(left.round).toBe(0);
      expect(left.roundSeed).toBeNull();
      const rejoined = act(left, helloEvent("key9", "New"), T0 + 3000);
      expect(rejoined.refused).toBe("ended");
    },
  );

  it("refuses leaving for someone not in the room", () => {
    const state = roomWith(["Ala"]);
    const result = act(state, { type: "leave", player: second });
    expect(result.refused).toBe("notInRoom");
    expect(result.state).toBe(state);
  });
});

describe("the host and the phases", () => {
  it("lets only the host change settings in the lobby", () => {
    let state = roomWith(["Ala", "Ola"]);
    expect(act(state, { type: "settings", player: second, hillIds: ["own-16"], doubleCup: false }).refused).toBe(
      "notHost",
    );
    expect(act(state, { type: "settings", player: host, hillIds: [""], doubleCup: false }).refused).toBe("badHill");
    state = act(state, { type: "settings", player: host, hillIds: ["own-16"], doubleCup: false }).state;
    expect(viewFor(state, host, T0).hillId).toBe("own-16");
    state = startRound(state);
    expect(act(state, { type: "settings", player: host, hillIds: ["own-17"], doubleCup: false }).refused).toBe(
      "wrongPhase",
    );
  });

  it("refuses a hill the server cannot compute, whatever its length", () => {
    const state = roomWith(["Ala"]);
    const unknown = "x".repeat(64);
    const result = act(state, { type: "settings", player: host, hillIds: [unknown], doubleCup: false });
    expect(result.refused).toBe("badHill");
    expect(result.state).toBe(state);
    expect(act(state, { type: "settings", player: host, hillIds: ["own-16"], doubleCup: false }).refused).toBeNull();
  });

  it("returns the same state for an event that changes nothing", () => {
    const state = roomWith(["Ala"]);
    expect(act(state, { type: "ready", player: host, ready: false }, T0 + 1000).state).toBe(state);
    expect(act(state, { type: "settings", player: host, hillIds: [HILL], doubleCup: false }, T0 + 1000).state).toBe(
      state,
    );
    expect(act(state, { type: "ready", player: host, ready: false }, T0 + 61_000).state).toBe(state);
    const running = startRound(state);
    expect(act(running, { type: "phase", player: host, phase: "gate", round: 1, from: "gate" }).state).toBe(running);
  });

  it("renews the activity time when a real change comes due, and not more than once a minute", () => {
    const state = roomWith(["Ala"]);
    const early = act(state, { type: "ready", player: host, ready: true }, T0 + 1000).state;
    expect(early.lastActivityMs).toBe(T0);
    const due = act(early, { type: "ready", player: host, ready: false }, T0 + 60_000).state;
    expect(due.lastActivityMs).toBe(T0 + 60_000);
    const soon = act(due, { type: "ready", player: host, ready: true }, T0 + 60_001).state;
    expect(soon.lastActivityMs).toBe(T0 + 60_000);
  });

  it("takes ready only in the lobby", () => {
    let state = roomWith(["Ala"]);
    state = act(state, { type: "ready", player: host, ready: true }).state;
    expect(players(state)[0]?.ready).toBe(true);
    state = act(state, { type: "ready", player: host, ready: false }).state;
    expect(players(state)[0]?.ready).toBe(false);
    state = startRound(state);
    expect(act(state, { type: "ready", player: host, ready: true }).refused).toBe("wrongPhase");
  });

  it("starts the lobby with the host only, ready or not, and ignores a second start", () => {
    let state = roomWith(["Ala", "Ola"]);
    expect(act(state, { type: "start", player: second }).refused).toBe("notHost");
    const started = act(state, { type: "start", player: host }, T0, { newSeed: 123 });
    expect(started.refused).toBeNull();
    expect(started.state.phase).toBe("round");
    expect(started.state.round).toBe(1);
    state = started.state;
    const again = act(state, { type: "start", player: host }, T0, { newSeed: 456 });
    expect(again.refused).toBe("wrongPhase");
    expect(again.state).toEqual(started.state);
  });

  it("starts round 2 from between with the host only, and the same seed for everybody", () => {
    let state = roundOneOfTwo();
    expect(state.phase).toBe("between");
    expect(act(state, { type: "start", player: second }, T0 + 1000).refused).toBe("notHost");
    state = act(state, { type: "start", player: host }, T0 + 1000, { newSeed: 555 }).state;
    expect(state.phase).toBe("round");
    expect(state.round).toBe(2);
    expect(viewFor(state, host, T0).seed).toBe(555);
    expect(viewFor(state, second, T0).seed).toBe(555);
    expect(
      parseServerMessage({ type: "room", view: parseJson(JSON.stringify(viewFor(state, host, T0))) }),
    ).not.toBeNull();
  });

  it("shows the seed only while its round runs", () => {
    let state = roomWith(["Ala"]);
    expect(viewFor(state, host, T0).seed).toBeNull();
    state = startRound(state, T0, 123);
    expect(viewFor(state, host, T0).seed).toBe(123);
    expect(viewFor(state, host, T0).roundEndsAtMs).toBe(T0 + ROOM.ROUND_MS);
    expect(viewFor(state, host, T0).players[0]?.phase).toBe("gate");
    expect(viewFor(state, host, T0, () => "flying").players[0]?.phase).toBe("flying");
    state = jumped(state, host, "ok");
    expect(state.phase).toBe("between");
    expect(viewFor(state, host, T0).seed).toBeNull();
    state = startRound(state, T0 + 1000, 456);
    expect(viewFor(state, host, T0).seed).toBe(456);
    state = jumped(state, host, "ok", T0 + 1000);
    expect(state.phase).toBe("finished");
    expect(viewFor(state, host, T0).seed).toBeNull();
  });

  it("hands the host to the earliest connected player when the host leaves in each phase", () => {
    for (const phase of ["lobby", "round", "between", "finished"] as const) {
      let state = roomWith(["Ala", "Ola", "Ewa"]);
      if (phase === "round") state = startRound(state);
      if (phase === "between" || phase === "finished") {
        state = startRound(state);
        state = jumped(state, host, "ok");
        state = jumped(state, second, "ok");
        state = jumped(state, idOf(3), "ok");
      }
      if (phase === "finished") {
        state = startRound(state, T0 + 1000, 99);
        state = jumped(state, host, "ok", T0 + 1000);
        state = jumped(state, second, "ok", T0 + 1000);
        state = jumped(state, idOf(3), "ok", T0 + 1000);
      }
      expect(state.phase).toBe(phase);
      const left = act(state, { type: "leave", player: host }, T0 + 2000).state;
      expect(left.hostId).toBe(second);
      expect(left.players.map((p) => p.shortId)).toEqual(["p2", "p3"]);
    }
  });

  it("hands the host to the earliest remaining player when nobody is connected", () => {
    let state = roomWith(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: second }, T0 + 1000).state;
    state = act(state, { type: "disconnect", player: idOf(3) }, T0 + 1001).state;
    const left = act(state, { type: "leave", player: host }, T0 + 1002).state;
    expect(left.hostId).toBe(second);
  });

  it("keeps the host for 30 seconds after the connection is lost, then passes the lead", () => {
    let state = roomWith(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    expect(state.hostId).toBe(host);
    let view = viewFor(state, second, T0 + 1000);
    expect(view.hostId).toBe("p1");
    expect(view.leaderUntilMs).toBe(T0 + 1000 + ROOM.LEADER_TAKEOVER_MS);
    expect(
      act(state, { type: "settings", player: second, hillIds: ["own-16"], doubleCup: false }, T0 + 1000).refused,
    ).toBe("notHost");
    const taken = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS);
    state = taken.state;
    expect(state.hostId).toBe(second);
    view = viewFor(state, second, T0 + 1000);
    expect(view.hostId).toBe("p2");
    expect(view.players.map((p) => p.host)).toEqual([false, true, false]);
    expect(
      act(state, { type: "settings", player: second, hillIds: ["own-16"], doubleCup: false }, T0 + 31_000).refused,
    ).toBeNull();
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 32_000);
    expect(back.refused).toBeNull();
    expect(back.state.hostId).toBe(host);
    view = viewFor(back.state, host, T0 + 32_000);
    expect(view.hostId).toBe("p1");
    expect(view.players.map((p) => p.host)).toEqual([true, false, false]);
    expect(
      act(back.state, { type: "settings", player: second, hillIds: ["own-17"], doubleCup: false }, T0 + 32_000).refused,
    ).toBe("notHost");
    expect(act(back.state, { type: "start", player: host }, T0 + 32_000).refused).toBeNull();
  });

  it.each(["lobby", "between"] as const)("lets another player start with the host lost in the %s", (phase) => {
    let state = roomWith(["Ala", "Ola", "Ewa"]);
    if (phase === "between") {
      state = startRound(state);
      state = jumped(state, host, "ok");
      state = jumped(state, second, "ok");
      state = jumped(state, idOf(3), "ok");
    }
    expect(state.phase).toBe(phase);
    state = act(state, { type: "disconnect", player: host }, T0 + 500).state;
    state = act(state, { type: "tick" }, T0 + 500 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(viewFor(state, second, T0 + 500).hostId).toBe("p2");
    const started = act(state, { type: "start", player: second }, T0 + 500 + ROOM.LEADER_TAKEOVER_MS, { newSeed: 42 });
    expect(started.refused).toBeNull();
    expect(started.state.phase).toBe("round");
    expect(started.state.round).toBe(phase === "lobby" ? 1 : 2);
    expect(viewFor(started.state, second, T0 + 500).seed).toBe(42);
  });

  it("lets another player ask for a rematch with the host lost after the end", () => {
    let state = finishedRoom();
    state = act(state, { type: "disconnect", player: host }, T0 + 5000).state;
    state = act(state, { type: "tick" }, T0 + 5000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(viewFor(state, second, T0 + 5000).hostId).toBe("p2");
    const rematch = act(state, { type: "rematch", player: second }, T0 + 5000 + ROOM.LEADER_TAKEOVER_MS);
    expect(rematch.refused).toBeNull();
    expect(rematch.state.phase).toBe("lobby");
    expect(rematch.state.hostId).toBe(second);
    const back = act(rematch.state, helloEvent(keyOf(1), "Ala"), T0 + 36_000).state;
    expect(viewFor(back, second, T0 + 36_000).hostId).toBe("p1");
  });

  it("with the host and the next player lost, the one left leads", () => {
    let state = roomWith(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "disconnect", player: second }, T0 + 1001).state;
    state = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(viewFor(state, idOf(3), T0 + 1001).hostId).toBe("p3");
    expect(act(state, { type: "start", player: idOf(3) }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).refused).toBeNull();
    state = roomWith(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "disconnect", player: second }, T0 + 1001).state;
    state = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    state = act(state, { type: "leave", player: idOf(3) }, T0 + 32_000).state;
    expect(viewFor(state, null, T0 + 32_000).hostId).toBe("p1");
  });

  it("keeps place and scores through a lost connection", () => {
    let state = roundOneOfTwo();
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    const row = players(state)[0];
    expect(row?.connected).toBe(false);
    expect(row?.scores).toEqual([{ distanceM: 100, points: 50, fell: false }, null]);
    expect(row?.totalPoints).toBe(50);
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 2000).state;
    expect(players(back)[0]?.totalPoints).toBe(50);
  });

  it("refuses rematch before the end and to anyone but the host, and clears the room after finished", () => {
    expect(act(roundOneOfTwo(), { type: "rematch", player: host }).refused).toBe("wrongPhase");
    const state = finishedRoom();
    expect(act(state, { type: "rematch", player: second }).refused).toBe("notHost");
    const rematch = act(state, { type: "rematch", player: host }, T0 + 5000);
    expect(rematch.refused).toBeNull();
    const next = rematch.state;
    expect(next.phase).toBe("lobby");
    expect(next.round).toBe(0);
    expect(next.hillIds).toEqual([HILL]);
    expect(next.hostId).toBe(host);
    expect(viewFor(next, host, T0).seed).toBeNull();
    expect(players(next).map((p) => [p.ready, p.scores, p.totalPoints, p.place])).toEqual([
      [false, [null, null], 0, null],
      [false, [null, null], 0, null],
    ]);
  });
});

describe("joining after the start", () => {
  it("waits for the next round, cannot jump the first one and scores null in it", () => {
    let state = roomWith(["Ala"]);
    state = startRound(state);
    state = join(state, 2, "Ola", T0 + 5000);
    expect(players(state)[1]?.joinsFromRound).toBe(2);
    expect(act(state, { type: "jump", player: second, round: 1, inputs: "ok" }, T0 + 6000).refused).toBe(
      "notParticipant",
    );
    expect(
      act(state, { type: "phase", player: second, phase: "gate", round: 1, from: "gate" }, T0 + 6000).refused,
    ).toBe("notParticipant");
    state = jumped(state, host, "ok", T0 + 6000);
    expect(state.phase).toBe("between");
    expect(players(state)[1]?.scores).toEqual([null, null]);
    state = startRound(state, T0 + 7000, 321);
    expect(state.round).toBe(2);
    state = act(state, { type: "jump", player: host, round: 2, inputs: "ok" }, T0 + 7000).state;
    const done = jumped(state, second, "far", T0 + 7000);
    expect(done.phase).toBe("finished");
    expect(players(done)[1]?.scores[1]).toEqual({ distanceM: 110, points: 80, fell: false });
  });

  it("joins from the next round when coming in between the rounds", () => {
    let state = startRound(roomWith(["Ala"]));
    state = jumped(state, host, "ok");
    state = join(state, 2, "Ola", T0 + 1000);
    expect(players(state)[1]?.joinsFromRound).toBe(2);
    state = startRound(state, T0 + 2000, 321);
    expect(act(state, { type: "jump", player: second, round: 2, inputs: "ok" }, T0 + 2000).refused).toBeNull();
  });

  it("joins from a round after the last when coming in during round 2", () => {
    let state = startRound(roomWith(["Ala"]));
    state = jumped(state, host, "ok");
    state = startRound(state, T0 + 1000, 321);
    state = join(state, 2, "Ola", T0 + 2000);
    expect(players(state)[1]?.joinsFromRound).toBe(3);
    expect(act(state, { type: "jump", player: second, round: 2, inputs: "ok" }, T0 + 2000).refused).toBe(
      "notParticipant",
    );
  });
});

describe("jumps and the round", () => {
  it("accepts the jump that ended its round again, also in the next round", () => {
    const ended = jumped(startRound(roomWith(["Ala"])), host, "ok");
    expect(ended.phase).toBe("between");
    const again = { type: "jump", player: host, round: 1, inputs: "ok" } as const;
    expect(act(ended, again)).toEqual({ state: ended, refused: null });
    const next = startRound(ended, T0 + 1000, 321);
    expect(act(next, again, T0 + 1000)).toEqual({ state: next, refused: null });
  });

  it("ends the round when a hold has run out before the lost player is back", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = act(state, { type: "disconnect", player: second }, T0 + 1000).state;
    state = jumped(state, host, "ok");
    expect(state.phase).toBe("round");
    const back = act(state, helloEvent(keyOf(2), "Ola"), T0 + 1000 + ROOM.ROUND_DISCONNECT_MS);
    expect(back.refused).toBeNull();
    expect(back.state.phase).toBe("between");
    expect(players(back.state)[1]?.connected).toBe(true);
    const inTime = act(state, helloEvent(keyOf(2), "Ola"), T0 + 999 + ROOM.ROUND_DISCONNECT_MS);
    expect(inTime.state.phase).toBe("round");
  });

  it("accepts a jump once, ignores the same inputs again and refuses different ones", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = jumped(state, host, "ok");
    const same = act(state, { type: "jump", player: host, round: 1, inputs: "ok" });
    expect(same.refused).toBeNull();
    expect(same.state).toBe(state);
    const other = act(state, { type: "jump", player: host, round: 1, inputs: "far" });
    expect(other.refused).toBe("alreadyJumped");
    expect(other.state).toBe(state);
    state = jumped(state, second, "far");
    expect(state.phase).toBe("between");
  });

  it("refuses another jump for the previous round", () => {
    let state = startRound(roomWith(["Ala"]));
    state = jumped(state, host, "ok");
    state = startRound(state, T0 + 1000, 99);
    const result = act(state, { type: "jump", player: host, round: 1, inputs: "far" }, T0 + 1000);
    expect(result.refused).toBe("wrongRound");
    expect(result.state).toBe(state);
  });

  it("refuses a jump after the deadline but before the tick, and the tick ends the round", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = jumped(state, host, "ok");
    const deadline = T0 + ROOM.ROUND_MS;
    expect(nextWakeMs(state)).toBe(T0 + ROOM.LOSS_CHECK_MS);
    for (let at = T0 + ROOM.LOSS_CHECK_MS; at < deadline; at += ROOM.LOSS_CHECK_MS) {
      state = act(state, { type: "tick" }, at).state;
    }
    expect(nextWakeMs(state)).toBe(deadline);
    const late = act(state, { type: "jump", player: second, round: 1, inputs: "ok" }, deadline);
    expect(late.refused).toBe("late");
    expect(late.state).toBe(state);
    expect(late.state.phase).toBe("round");
    const ended = act(state, { type: "tick" }, deadline).state;
    expect(ended.phase).toBe("between");
    expect(players(ended)[1]?.scores).toEqual([null, null]);
    expect(players(ended)[1]?.totalPoints).toBe(0);
  });

  it("refuses a jump faster than real time with the daily allowance from the round start", () => {
    const state = startRound(roomWith(["Ala"]));
    const fast = act(state, { type: "jump", player: host, round: 1, inputs: "slow" }, T0);
    expect(fast.refused).toBe("tooFast");
    expect(fast.state).toBe(state);
    const onEdge = act(state, { type: "jump", player: host, round: 1, inputs: "slow" }, T0 + 15);
    expect(onEdge.refused).toBeNull();
  });

  it("refuses a jump too soon for its frames without computing it", () => {
    const state = startRound(roomWith(["Ala"]));
    let computed = 0;
    const result = act(state, { type: "jump", player: host, round: 1, inputs: "slow" }, T0, {
      framesOf: () => 141,
      checkJump: () => {
        computed += 1;
        return { ok: true, jump: { distanceM: 100, points: 50, fell: false, frames: 141 } };
      },
    });
    expect(result.refused).toBe("tooFast");
    expect(computed).toBe(0);
    expect(result.state).toBe(state);
  });

  it("refuses inputs no jump can have and leaves the state untouched", () => {
    const state = startRound(roomWith(["Ala"]));
    const result = act(state, { type: "jump", player: host, round: 1, inputs: "bad" });
    expect(result.refused).toBe("badInputs");
    expect(result.state).toBe(state);
  });

  it("refuses a jump outside a round and from someone not in the room", () => {
    let state = roomWith(["Ala"]);
    expect(act(state, { type: "jump", player: host, round: 1, inputs: "ok" }).refused).toBe("wrongPhase");
    state = startRound(state);
    expect(act(state, { type: "jump", player: second, round: 1, inputs: "ok" }).refused).toBe("notInRoom");
    state = act(state, { type: "disconnect", player: host }, T0 + 10).state;
    expect(act(state, { type: "jump", player: host, round: 1, inputs: "ok" }, T0 + 20).refused).toBe("notInRoom");
  });

  it("gives no place to somebody who has not taken part and leaves the others' places as they were", () => {
    let state = roundOneOfTwo();
    state = startRound(state, T0 + 1000, 321);
    state = join(state, 3, "Ewa", T0 + 2000);
    state = jumped(state, host, "short", T0 + 2000);
    state = jumped(state, second, "ok", T0 + 2000);
    expect(state.phase).toBe("finished");
    expect(players(state).map((p) => [p.name, p.place])).toEqual([
      ["Ala", 2],
      ["Ola", 1],
      ["Ewa", null],
    ]);
  });

  it("scores the jump and counts standings with the fis rule and shared places", () => {
    let state = startRound(roomWith(["Ala", "Ola", "Ewa"]));
    state = jumpAll(state, ["far", "short", "far"]);
    expect(state.phase).toBe("between");
    expect(players(state).map((p) => [p.place, p.totalPoints, p.scores[0]])).toEqual([
      [1, 80, { distanceM: 110, points: 80, fell: false }],
      [3, 40, { distanceM: 90, points: 40, fell: false }],
      [1, 80, { distanceM: 110, points: 80, fell: false }],
    ]);
  });

  it("counts a disqualified or negative jump as 0 under the fis rule", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = jumped(state, host, "negative");
    state = jumped(state, second, "zero");
    expect(players(state).map((p) => [p.totalPoints, p.place])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });

  it("ends the round when every connected participant has jumped", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = jumped(state, host, "ok");
    expect(state.phase).toBe("round");
    expect(players(state)[0]?.scores[0]).not.toBeNull();
    state = jumped(state, second, "ok");
    expect(state.phase).toBe("between");
  });

  it("lets a disconnected participant hold the round no longer than 15 s", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = act(state, { type: "disconnect", player: second }, T0 + 1000).state;
    state = jumped(state, host, "ok", T0 + 2000);
    expect(state.phase).toBe("round");
    expect(nextWakeMs(state)).toBe(T0 + ROOM.LOSS_CHECK_MS);
    state = act(state, { type: "tick" }, T0 + ROOM.LOSS_CHECK_MS).state;
    expect(nextWakeMs(state)).toBe(T0 + 16_000);
    expect(act(state, { type: "tick" }, T0 + 15_999).state.phase).toBe("round");
    const ended = act(state, { type: "tick" }, T0 + 16_000).state;
    expect(ended.phase).toBe("between");
    expect(players(ended)[1]?.scores).toEqual([null, null]);
  });

  it("lets a participant back before the 15 s are over, keeping the round open", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = act(state, { type: "disconnect", player: second }, T0 + 1000).state;
    state = jumped(state, host, "ok", T0 + 2000);
    state = act(state, helloEvent(keyOf(2), "Ola"), T0 + 15_000).state;
    expect(act(state, { type: "tick" }, T0 + 16_000).state.phase).toBe("round");
    state = jumped(state, second, "far", T0 + 16_000);
    expect(state.phase).toBe("between");
  });

  it("when the last connected participant disconnects during a round, the tick ends it after 15 s", () => {
    let state = startRound(roomWith(["Ala"]));
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    expect(state.phase).toBe("round");
    expect(nextWakeMs(state)).toBe(T0 + ROOM.LOSS_CHECK_MS);
    state = act(state, { type: "tick" }, T0 + ROOM.LOSS_CHECK_MS).state;
    expect(nextWakeMs(state)).toBe(T0 + 16_000);
    const ended = act(state, { type: "tick" }, T0 + 16_000).state;
    expect(ended.phase).toBe("between");
    expect(players(ended)[0]?.scores).toEqual([null, null]);
    expect(players(ended)[0]?.connected).toBe(false);
  });

  it("ends the round at the deadline even when someone never jumped", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = jumped(state, host, "ok");
    const ticked = act(state, { type: "tick" }, T0 + ROOM.ROUND_MS).state;
    expect(ticked.phase).toBe("between");
    expect(players(ticked)[1]?.scores[0]).toBeNull();
  });

  it("accepts gate and flying in order without writing them, and refuses going backwards", () => {
    const state = startRound(roomWith(["Ala"]));
    const gate = act(state, { type: "phase", player: host, phase: "gate", round: 1, from: "gate" }, T0 + 10);
    expect(gate.refused).toBeNull();
    expect(gate.state).toBe(state);
    const flying = act(state, { type: "phase", player: host, phase: "flying", round: 1, from: "gate" }, T0 + 20);
    expect(flying.refused).toBeNull();
    expect(flying.state).toBe(state);
    const back = act(state, { type: "phase", player: host, phase: "gate", round: 1, from: "flying" }, T0 + 30);
    expect(back.refused).toBe("phaseBackwards");
    expect(back.state).toBe(state);
  });

  it("refuses a phase outside a round, for another round, or after the deadline", () => {
    let state = roomWith(["Ala"]);
    expect(act(state, { type: "phase", player: host, phase: "gate", round: 1, from: "gate" }).refused).toBe(
      "wrongPhase",
    );
    state = startRound(state);
    expect(act(state, { type: "phase", player: host, phase: "gate", round: 2, from: "gate" }).refused).toBe(
      "wrongRound",
    );
    expect(
      act(state, { type: "phase", player: host, phase: "gate", round: 1, from: "gate" }, T0 + ROOM.ROUND_MS).refused,
    ).toBe("late");
  });

  it("ends a round when the last participant leaves it", () => {
    let state = startRound(roomWith(["Ala"]));
    state = join(state, 2, "Ola", T0 + 1000);
    state = act(state, { type: "leave", player: host }, T0 + 2000).state;
    expect(state.phase).toBe("between");
    expect(state.hostId).toBe(second);
    expect(state.players.map((p) => p.shortId)).toEqual(["p2"]);
  });
});

describe("time and stored state", () => {
  it("wakes next at the 15 s, the deadline or the end of an idle room, whichever comes first", () => {
    let state = startRound(roomWith(["Ala", "Ola"]));
    state = act(state, { type: "disconnect", player: second }, T0 + 80_000).state;
    state = act(state, { type: "tick" }, T0 + 80_000).state;
    expect(nextWakeMs(state)).toBe(T0 + ROOM.ROUND_MS);
    state = act(state, { type: "tick" }, T0 + ROOM.ROUND_MS).state;
    expect(state.phase).toBe("between");
    expect(nextWakeMs(state)).toBe(T0 + ROOM.ROUND_MS + ROOM.NEXT_ROUND_MS);
  });

  it("ends an idle room after 30 minutes and refuses everything but a tick after that", () => {
    let state = roomWith(["Ala"]);
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    expect(nextWakeMs(state)).toBe(idleEnd);
    expect(act(state, { type: "tick" }, idleEnd - 1).state.ended).toBe(false);
    state = act(state, { type: "tick" }, idleEnd).state;
    expect(state.ended).toBe(true);
    expect(nextWakeMs(state)).toBeNull();
    expect(viewFor(state, host, T0).ended).toBe(true);
    expect(act(state, { type: "tick" }, idleEnd + 1).state).toBe(state);
    const hello = act(state, helloEvent("key9", "Late"), idleEnd + 1);
    expect(hello.refused).toBe("ended");
    expect(hello.state.ended).toBe(true);
    expect(act(state, { type: "disconnect", player: host }, idleEnd + 1).refused).toBeNull();
  });

  it("ignores the loss of a connection already lost and of someone not in the room", () => {
    let state = roomWith(["Ala"]);
    const unknown = act(state, { type: "disconnect", player: second });
    expect(unknown.state).toBe(state);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    expect(act(state, { type: "disconnect", player: host }, T0 + 2000).state).toBe(state);
  });

  it("keeps the state plain JSON with a schema version", () => {
    const state = finishedRoom();
    expect(state.schemaVersion).toBe(ROOM.SCHEMA_VERSION);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });

  it("never changes frozen input state or events", () => {
    const state = deepFreeze(roomWith(["Ala", "Ola"]));
    const snapshot = JSON.stringify(state);
    const events: RoomEvent[] = [
      { type: "ready", player: host, ready: true },
      { type: "settings", player: host, hillIds: ["own-16"], doubleCup: false },
      { type: "start", player: host },
    ];
    let next = state;
    for (const event of events) {
      next = decide(next, deepFreeze(event), depsAt(T0 + 1, { newSeed: 5 })).state;
      expect(JSON.stringify(state)).toBe(snapshot);
    }
    const view = deepFreeze(viewFor(next, host, T0));
    expect(view.players).toHaveLength(2);
  });

  it("gives the lead to the next player with a fresh leader clock when a stale leader's place is taken", () => {
    let state = createRoom("ACDEFG", HILL, T0, {
      id: "a".repeat(32),
      networkKey: "b".repeat(64),
      places: 2,
    });
    state = act(state, helloEvent(keyOf(1), "Ala"), T0).state;
    state = act(state, helloEvent(keyOf(2), "Ola"), T0 + 1).state;
    state = act(state, { type: "disconnect", player: host }, T0 + 2).state;
    const newcomer = act(state, helloEvent(keyOf(3), "Ewa"), T0 + 100_000);
    expect(newcomer.refused).toBeNull();
    expect(newcomer.state.hostId).toBe(second);
    expect(newcomer.state.leaderLostAtMs).toBeNull();
    expect(newcomer.state.leaderTakeoverAtMs).toBeNull();
    expect(newcomer.state.leaderActAtMs).toBe(T0 + 100_000);
    expect(newcomer.state.players.map((p) => p.name)).toEqual(["Ola", "Ewa"]);
  });

  it("creates a room only from a code and a hill it can read", () => {
    const options = { id: "a".repeat(32), networkKey: "b".repeat(64), places: ROOM.DEFAULT_PLACES };
    expect(() => createRoom("ABCDE", HILL, T0, options)).toThrow("a room code has six characters of the room alphabet");
    expect(() => createRoom("ACDEFG", "", T0, options)).toThrow("a room needs a hill");
    expect(createRoom(" acdefg ", HILL, T0, options).code).toBe("ACDEFG");
  });
});

function jumpAll(state: RoomState, inputs: readonly string[]): RoomState {
  let next = state;
  inputs.forEach((input, i) => {
    next = jumped(next, idOf(i + 1), input);
  });
  return next;
}

describe("code replacement and a newcomer taking a lost leader's place", () => {
  it("applies a new code only when the room still has the code the claim was made for", () => {
    const state = roomWith(["Ala"]);
    const stale = act(state, { type: "newCode", player: host, code: "GHJKMN" }, T0, {
      expectedCode: "AAAAAA",
    });
    expect(stale.refused).toBe("failed");
    expect(stale.state.code).toBe(state.code);
    const applied = act(state, { type: "newCode", player: host, code: "GHJKMN" }, T0, {
      expectedCode: state.code,
    });
    expect(applied.refused).toBeNull();
    expect(applied.state.code).toBe("GHJKMN");
  });

  it("makes a newcomer lead with a claim for the lost host whose thirty seconds are over", () => {
    let state = roomWith(["Ala", "Ola"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "disconnect", player: second }, T0 + 1000).state;
    const newcomer = act(state, helloEvent(keyOf(3), "Ewa"), T0 + 1000 + ROOM.LEADER_TAKEOVER_MS);
    expect(newcomer.refused).toBeNull();
    expect(newcomer.state.hostId).toBe(idOf(3));
    expect(newcomer.state.reclaims).toContainEqual({ player: host, lostAtMs: T0 + 1000 });
  });
  it("makes the next disconnected player lead freshly when a stale dropped host's place is taken", () => {
    let state = createRoom("ACDEFG", HILL, T0, {
      id: "a".repeat(32),
      networkKey: "b".repeat(64),
      places: 2,
    });
    state = act(state, helloEvent(keyOf(1), "Ala"), T0).state;
    state = act(state, helloEvent(keyOf(2), "Ola"), T0 + 1).state;
    state = act(state, { type: "disconnect", player: host }, T0 + 2).state;
    state = act(state, { type: "disconnect", player: second }, T0 + 2).state;
    const at = T0 + 2 + ROOM.LOBBY_DISCONNECT_MS + 1;
    const newcomer = act(state, helloEvent(keyOf(3), "Ewa"), at);
    expect(newcomer.refused).toBeNull();
    expect(newcomer.state.hostId).toBe(second);
    expect(newcomer.state.leaderLostAtMs).toBe(at);
    expect(newcomer.state.leaderTakeoverAtMs).toBe(at + ROOM.LEADER_TAKEOVER_MS);
    expect(newcomer.state.players.map((p) => p.name)).toEqual(["Ola", "Ewa"]);
  });
});
