import { describe, expect, it } from "vitest";

import { createRoom, viewFor, type RoomState } from "./room";
import { ROOM } from "./room-rules";
import { HILL, T0, act, helloEvent, idOf, keyOf, roomWith, newRoom } from "./test-support/room-fixtures";

const noticeOf = (result: ReturnType<typeof act>) => result.notices ?? [];

const host = idOf(1);
const second = idOf(2);
const third = idOf(3);

describe("the leader's tools", () => {
  it("turns chat off and on, for the leader only, in any phase", () => {
    const state = roomWith(["Ala", "Ola"]);
    expect(viewFor(state, second, T0).chatOn).toBe(true);
    expect(act(state, { type: "chatOn", player: second, on: false }, T0 + 1).refused).toBe("notHost");
    expect(act(state, { type: "chatOn", player: host, on: true }, T0 + 1).state).toBe(state);
    const off = act(state, { type: "chatOn", player: host, on: false }, T0 + 1);
    expect(off.refused).toBeNull();
    expect(off.state.chatOn).toBe(false);
    expect(viewFor(off.state, second, T0 + 1).chatOn).toBe(false);
    const on = act(off.state, { type: "chatOn", player: host, on: true }, T0 + 2);
    expect(on.refused).toBeNull();
    expect(on.state.chatOn).toBe(true);
    const running = act(state, { type: "start", player: host }, T0 + 2, { newSeed: 1 }).state;
    expect(act(running, { type: "chatOn", player: host, on: false }, T0 + 3).refused).toBeNull();
    const gone = act(state, { type: "disconnect", player: host }, T0 + 3).state;
    expect(act(gone, { type: "chatOn", player: host, on: false }, T0 + 4).refused).toBe("notInRoom");
    expect(act(state, { type: "chatOn", player: "hash:nobody", on: false }, T0 + 4).refused).toBe("notInRoom");
  });

  it("silences a player and undoes it, shows it in the view and keeps it across a return", () => {
    let state = roomWith(["Ala", "Ola"]);
    expect(act(state, { type: "silence", player: second, id: "p2" }, T0 + 1).refused).toBe("notHost");
    expect(act(state, { type: "silence", player: host, id: "p1" }, T0 + 1).refused).toBe("notSelf");
    expect(act(state, { type: "silence", player: host, id: "p9" }, T0 + 1).refused).toBe("notInRoom");
    const silenced = act(state, { type: "silence", player: host, id: "p2" }, T0 + 1);
    expect(silenced.refused).toBeNull();
    expect(silenced.state.silenced).toEqual([second]);
    expect(viewFor(silenced.state, host, T0 + 1).players.map((p) => p.silenced)).toEqual([false, true]);
    expect(act(silenced.state, { type: "silence", player: host, id: "p2" }, T0 + 2).state).toBe(silenced.state);
    state = act(silenced.state, { type: "disconnect", player: second }, T0 + 2).state;
    state = act(state, helloEvent("key2", "Ola"), T0 + 3).state;
    expect(viewFor(state, host, T0 + 3).players[1]?.silenced).toBe(true);
    const unsilenced = act(state, { type: "unsilence", player: host, id: "p2" }, T0 + 4);
    expect(unsilenced.refused).toBeNull();
    expect(unsilenced.state.silenced).toEqual([]);
    expect(act(unsilenced.state, { type: "unsilence", player: host, id: "p2" }, T0 + 5).state).toBe(unsilenced.state);
    expect(act(state, { type: "unsilence", player: second, id: "p2" }, T0 + 5).refused).toBe("notHost");
    expect(act(state, { type: "silence", player: "hash:nobody", id: "p2" }, T0 + 5).refused).toBe("notInRoom");
    expect(act(state, { type: "unsilence", player: "hash:nobody", id: "p2" }, T0 + 5).refused).toBe("notInRoom");
  });

  it("bounds the silenced list by forgetting the oldest", () => {
    let state = newRoom();
    state = act(state, helloEvent("key1", "Ala"), T0).state;
    const first = state.players[0];
    if (first === undefined) throw new Error("no first player");
    const add = (i: number, at: number): RoomState => {
      if (i >= ROOM.MAX_SILENCED + 2) return state;
      state = {
        ...state,
        players: [...state.players, { ...first, id: `hash:k${i}`, shortId: `x${i}`, name: `N${i}` }],
      };
      state = act(state, { type: "silence", player: host, id: `x${i}` }, at + i).state;
      return add(i + 1, at);
    };
    state = add(0, T0);
    expect(state.silenced).toHaveLength(ROOM.MAX_SILENCED);
    expect(state.silenced).not.toContain("hash:k0");
    expect(state.silenced).toContain(`hash:k${ROOM.MAX_SILENCED + 1}`);
  });

  it("hands the lead to a connected player and refuses one who is disconnected", () => {
    let state = roomWith(["Ala", "Ola", "Ewa"]);
    expect(act(state, { type: "handOver", player: second, id: "p3" }, T0 + 1).refused).toBe("notHost");
    expect(act(state, { type: "handOver", player: host, id: "p1" }, T0 + 1).refused).toBe("notSelf");
    expect(act(state, { type: "handOver", player: host, id: "p9" }, T0 + 1).refused).toBe("notInRoom");
    state = act(state, { type: "disconnect", player: second }, T0 + 2).state;
    const disconnected = act(state, { type: "handOver", player: host, id: "p2" }, T0 + 3);
    expect(disconnected.refused).toBe("notInRoom");
    expect(disconnected.state).toBe(state);
    const handed = act(state, { type: "handOver", player: host, id: "p3" }, T0 + 4);
    expect(handed.refused).toBeNull();
    expect(handed.state.hostId).toBe(third);
    expect(handed.state.reclaims).toEqual([]);
    expect(viewFor(handed.state, third, T0 + 4).hostId).toBe("p3");
    expect(act(state, { type: "handOver", player: "hash:nobody", id: "p3" }, T0 + 4).refused).toBe("notInRoom");
  });

  it("lifts the silence of a player who becomes leader by takeover or hand over", () => {
    let taken = roomWith(["Ala", "Ola", "Ewa"]);
    taken = act(taken, { type: "silence", player: host, id: "p2" }, T0 + 1).state;
    taken = act(taken, { type: "disconnect", player: host }, T0 + 2).state;
    taken = act(taken, { type: "tick" }, T0 + 2 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(taken.hostId).toBe(second);
    expect(taken.silenced).not.toContain(second);
    expect(act(taken, { type: "chat", player: second, text: "now I lead" }).refused).toBeNull();
    expect(viewFor(taken, second, T0 + 2 + ROOM.LEADER_TAKEOVER_MS).players[1]?.silenced).toBe(false);

    let handed = roomWith(["Ala", "Ola", "Ewa"]);
    handed = act(handed, { type: "silence", player: host, id: "p3" }, T0 + 1).state;
    handed = act(handed, { type: "handOver", player: host, id: "p3" }, T0 + 2).state;
    expect(handed.hostId).toBe(third);
    expect(handed.silenced).not.toContain(third);
    expect(act(handed, { type: "chat", player: third, text: "now I lead" }).refused).toBeNull();
  });

  it("keeps the claims of others when a stand-in hands over, and gives none to the one who hands over", () => {
    let state = roomWith(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(state.hostId).toBe(second);
    expect(state.reclaims).toContainEqual({ player: host, lostAtMs: T0 + 1000 });
    const handed = act(state, { type: "handOver", player: second, id: "p3" }, T0 + 32_000);
    expect(handed.refused).toBeNull();
    expect(handed.state.hostId).toBe(third);
    expect(handed.state.reclaims).toContainEqual({ player: host, lostAtMs: T0 + 1000 });
    expect(handed.state.reclaims.some((claim) => claim.player === second)).toBe(false);
    const back = act(handed.state, helloEvent(keyOf(1), "Ala"), T0 + 40_000).state;
    expect(back.hostId).toBe(host);
  });

  it("changes places in the lobby from 2 to 16, never below the players in the room", () => {
    const state = roomWith(["Ala", "Ola", "Ewa"]);
    expect(act(state, { type: "places", player: second, places: 4 }, T0 + 1).refused).toBe("notHost");
    expect(act(state, { type: "places", player: host, places: 2 }, T0 + 1).refused).toBe("badPlaces");
    expect(act(state, { type: "places", player: host, places: 1 }, T0 + 1).refused).toBe("badPlaces");
    expect(act(state, { type: "places", player: host, places: 17 }, T0 + 1).refused).toBe("badPlaces");
    expect(act(state, { type: "places", player: host, places: 2.5 }, T0 + 1).refused).toBe("badPlaces");
    expect(act(state, { type: "places", player: host, places: ROOM.DEFAULT_PLACES }, T0 + 1).state).toBe(state);
    const changed = act(state, { type: "places", player: host, places: 4 }, T0 + 2);
    expect(changed.refused).toBeNull();
    expect(changed.state.places).toBe(4);
    expect(viewFor(changed.state, host, T0 + 2).places).toBe(4);
    const running = act(state, { type: "start", player: host }, T0 + 3, { newSeed: 1 }).state;
    expect(act(running, { type: "places", player: host, places: 5 }, T0 + 4).refused).toBe("wrongPhase");
    const gone = act(state, { type: "disconnect", player: host }, T0 + 5).state;
    expect(act(gone, { type: "places", player: host, places: 5 }, T0 + 6).refused).toBe("notInRoom");
    expect(act(state, { type: "places", player: "hash:nobody", places: 5 }, T0 + 6).refused).toBe("notInRoom");
  });

  it("makes a room with 2 to 16 places only", () => {
    const options = { id: "a".repeat(32), networkKey: "b".repeat(64) };
    expect(createRoom("ACDEFG", HILL, T0, { ...options, places: 2 }).places).toBe(2);
    expect(createRoom("ACDEFG", HILL, T0, { ...options, places: 16 }).places).toBe(16);
    expect(() => createRoom("ACDEFG", HILL, T0, { ...options, places: 1 })).toThrow("a room needs places");
    expect(() => createRoom("ACDEFG", HILL, T0, { ...options, places: 17 })).toThrow("a room needs places");
  });
});

describe("system events", () => {
  it("sends came, left, removed and banned as kind, short id and name", () => {
    let state = newRoom();
    const first = act(state, helloEvent("key1", "Ala"), T0);
    expect(noticeOf(first)).toEqual([{ kind: "joined", id: "p1", name: "Ala" }]);
    expect(Object.keys(noticeOf(first)[0] ?? {})).toEqual(["kind", "id", "name"]);
    state = first.state;
    const joined = act(state, helloEvent("key2", "Ola"), T0 + 1);
    expect(noticeOf(joined)).toEqual([{ kind: "joined", id: "p2", name: "Ola" }]);
    state = joined.state;
    const left = act(state, { type: "leave", player: second }, T0 + 2);
    expect(noticeOf(left)).toEqual([{ kind: "left", id: "p2", name: "Ola" }]);
    const removed = act(state, { type: "remove", player: host, id: "p2" }, T0 + 3);
    expect(noticeOf(removed)).toEqual([{ kind: "removed", id: "p2", name: "Ola" }]);
    const banned = act(state, { type: "ban", player: host, id: "p2" }, T0 + 4);
    expect(noticeOf(banned)).toEqual([{ kind: "banned", id: "p2", name: "Ola" }]);
  });

  it("sends leads now when the lead changes, and nothing when a lost player returns", () => {
    let state = roomWith(["Ala", "Ola"]);
    expect(noticeOf(act(state, { type: "handOver", player: host, id: "p2" }, T0 + 1))).toEqual([
      { kind: "host", id: "p2", name: "Ola" },
    ]);
    expect(noticeOf(act(state, { type: "disconnect", player: second }, T0 + 2))).toEqual([]);
    state = act(state, { type: "disconnect", player: second }, T0 + 2).state;
    const back = act(state, helloEvent("key2", "Ola"), T0 + 3);
    expect(noticeOf(back)).toEqual([]);
    state = back.state;
    const left = act(state, { type: "leave", player: host }, T0 + 4);
    expect(noticeOf(left)).toEqual([
      { kind: "left", id: "p1", name: "Ala" },
      { kind: "host", id: "p2", name: "Ola" },
    ]);
    state = act(state, { type: "disconnect", player: host }, T0 + 5).state;
    const takeover = act(state, { type: "tick" }, T0 + 5 + ROOM.LEADER_TAKEOVER_MS);
    expect(noticeOf(takeover)).toEqual([{ kind: "host", id: "p2", name: "Ola" }]);
  });

  it("keeps the cleaned name the room stores in a notice", () => {
    const state = newRoom();
    const joined = act(state, helloEvent("key1", "  Ala  "), T0);
    expect(noticeOf(joined)).toEqual([{ kind: "joined", id: "p1", name: "Ala" }]);
    expect(act(joined.state, helloEvent("key2", "kurwa"), T0 + 1).refused).toBe("badName");
    const named = act(joined.state, helloEvent("key2", "  Ola  "), T0 + 2);
    expect(named.refused).toBeNull();
    expect(named.state.players.map((player) => player.name)).toEqual(["Ala", "Ola"]);
    expect(noticeOf(named)).toEqual([{ kind: "joined", id: "p2", name: "Ola" }]);
  });
});
