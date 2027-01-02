import { describe, expect, it } from "vitest";

import { ROOM } from "./room-rules";
import { createRoom, decide, nextWakeMs, viewFor, type RoomEvent, type RoomState } from "./room";
import { computerDueAtMs } from "./room-computers";
import { passLeaderAt } from "./room-leader";
import { HILL, T0, act, depsAt, helloEvent, idOf, keyOf, roomWith } from "./test-support/room-fixtures";

const host = idOf(1);
const second = idOf(2);
const third = idOf(3);

function invited(names: string[]): RoomState {
  return roomWith(names);
}

function started(state: RoomState, player: string, at: number): RoomState {
  return act(state, { type: "start", player }, at, { newSeed: 11 }).state;
}

function didJump(state: RoomState, player: string, at: number): RoomState {
  return act(state, { type: "jump", player, round: state.round, inputs: "ok" }, at).state;
}

function between(names = ["Ala", "Ola"]): RoomState {
  let state = invited(names);
  state = started(state, host, T0);
  state = didJump(state, host, T0);
  return didJump(state, second, T0);
}

describe("who leads", () => {
  it("gives the lead to the longest present connected player when the leader leaves, for good", () => {
    const state = invited(["Ala", "Ola", "Ewa"]);
    const left = act(state, { type: "leave", player: host }, T0 + 100).state;
    expect(left.hostId).toBe(second);
    const back = act(left, helloEvent(keyOf(1), "Ala"), T0 + 200).state;
    expect(back.hostId).toBe(second);
    expect(back.players.find((p) => p.id === host)?.joinedAtMs).toBe(T0 + 200);
  });

  it("keeps the lead for 30 s after the connection is lost, then passes it with a reclaim for 5 minutes", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    expect(state.hostId).toBe(host);
    expect(viewFor(state, second, T0 + 1000).leaderUntilMs).toBe(T0 + 1000 + ROOM.LEADER_TAKEOVER_MS);
    let at = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS - 1).state;
    expect(at.hostId).toBe(host);
    at = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(at.hostId).toBe(second);
    expect(viewFor(at, second, T0 + 31_000).leaderUntilMs).toBeNull();
    const reclaim = act(at, helloEvent(keyOf(1), "Ala"), T0 + 32_000).state;
    expect(reclaim.hostId).toBe(host);
    expect(reclaim.reclaims).toEqual([]);
  });

  it("lets a leader who returns after 29 s keep the lead with no reclaim", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 1000 + 29_000).state;
    expect(back.hostId).toBe(host);
    expect(back.reclaims).toEqual([]);
    expect(back.leaderTakeoverAtMs).toBeNull();
  });

  it("lets a leader who returns after 31 s take the lead back within five minutes", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 31_000).state;
    expect(state.hostId).toBe(second);
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 32_000).state;
    expect(back.hostId).toBe(host);
  });

  it("keeps the stand-in leading when the old leader returns after 6 minutes", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 31_000).state;
    expect(state.hostId).toBe(second);
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 1000 + 6 * 60_000).state;
    expect(back.hostId).toBe(second);
    expect(back.reclaims).toEqual([]);
  });

  it("handles a leader who drops again and again", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    for (let round = 0; round < 6; round++) {
      const at = T0 + 10_000 + round * 100_000;
      state = act(state, { type: "disconnect", player: host }, at).state;
      state = act(state, helloEvent(keyOf(1), "Ala"), at + 29_000).state;
      expect(state.hostId).toBe(host);
      expect(
        act(state, { type: "settings", player: second, hillIds: ["own-16"], doubleCup: false }, at + 29_001).refused,
      ).toBe("notHost");
    }
    state = act(state, { type: "disconnect", player: host }, T0 + 700_000).state;
    state = act(state, { type: "tick" }, T0 + 700_000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(state.hostId).toBe(second);
    const back = act(state, helloEvent(keyOf(1), "Ala"), T0 + 700_000 + 31_000).state;
    expect(back.hostId).toBe(host);
    expect(back.reclaims).toEqual([]);
  });

  it("takes the next player when the stand-in is lost too", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 31_000).state;
    expect(state.hostId).toBe(second);
    state = act(state, { type: "disconnect", player: second }, T0 + 40_000).state;
    expect(state.hostId).toBe(second);
    state = act(state, { type: "tick" }, T0 + 70_000).state;
    expect(state.hostId).toBe(third);
  });

  it("keeps the lead when nobody is connected, and the first back leads once 30 s are over", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    for (const player of [host, second, third]) {
      state = act(state, { type: "disconnect", player }, T0 + 1000).state;
    }
    state = act(state, { type: "tick" }, T0 + 31_000).state;
    expect(state.hostId).toBe(host);
    expect(state.leaderTakeoverAtMs).toBeNull();
    const firstBack = act(state, helloEvent(keyOf(2), "Ola"), T0 + 40_000).state;
    expect(firstBack.hostId).toBe(second);
    const oldBack = act(firstBack, helloEvent(keyOf(1), "Ala"), T0 + 10_000 + 6 * 60_000).state;
    expect(oldBack.hostId).toBe(second);
  });

  it("starts the next round by itself after 60 s between rounds, reset by an act of the leader", () => {
    const state = between();
    expect(state.phase).toBe("between");
    expect(viewFor(state, host, T0).nextRoundAtMs).toBe(T0 + ROOM.NEXT_ROUND_MS);
    expect(act(state, { type: "tick" }, T0 + ROOM.NEXT_ROUND_MS - 1).state.phase).toBe("between");
    let late = act(state, { type: "access", player: host, access: "open" }, T0 + 30_000).state;
    expect(late.nextRoundAtMs).toBe(T0 + 30_000 + ROOM.NEXT_ROUND_MS);
    late = act(late, { type: "tick" }, T0 + ROOM.NEXT_ROUND_MS).state;
    expect(late.phase).toBe("between");
    const startedNext = act(late, { type: "tick" }, T0 + 30_000 + ROOM.NEXT_ROUND_MS, { newSeed: 42 }).state;
    expect(startedNext.phase).toBe("round");
    expect(startedNext.round).toBe(2);
    expect(viewFor(startedNext, host, T0).seed).toBe(42);
  });

  it("passes the lead after 60 s of ready others in the lobby and after the end, for good", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "ready", player: second, ready: true }, T0 + 1000).state;
    expect(act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_PASS_MS - 1).state.hostId).toBe(host);
    const passed = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_PASS_MS).state;
    expect(passed.hostId).toBe(second);
    // The old leader is ordinary and cannot reclaim.
    const again = act(passed, { type: "tick" }, T0 + 1000 + ROOM.LEADER_PASS_MS + 10).state;
    expect(again.hostId).toBe(second);
  });

  it("resets the 60 s leader pass when the leader acts", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "ready", player: second, ready: true }, T0 + 1000).state;
    state = act(state, { type: "access", player: host, access: "open" }, T0 + 30_000).state;
    expect(act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_PASS_MS).state.hostId).toBe(host);
    const passed = act(state, { type: "tick" }, T0 + 30_000 + ROOM.LEADER_PASS_MS).state;
    expect(passed.hostId).toBe(second);
  });

  it("counts the room's own choice sent again by the leader as an act, which keeps the lead", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "ready", player: second, ready: true }, T0 + 1000).state;
    const { hillIds, doubleCup } = state;
    state = act(state, { type: "settings", player: host, hillIds, doubleCup }, T0 + 30_000).state;
    expect([state.hillIds, state.doubleCup]).toEqual([hillIds, doubleCup]);
    expect(act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_PASS_MS).state.hostId).toBe(host);
  });

  it("lets ready work after the end and passes an idle leader's lead then", () => {
    let state = between(["Ala", "Ola"]);
    state = started(state, host, T0 + 1000);
    state = didJump(state, host, T0 + 1000);
    state = didJump(state, second, T0 + 1000);
    expect(state.phase).toBe("finished");
    state = act(state, { type: "ready", player: second, ready: true }, T0 + 2000).state;
    const passed = act(state, { type: "tick" }, T0 + 2000 + ROOM.LEADER_PASS_MS).state;
    expect(passed.hostId).toBe(second);
  });

  it("lets a new leader use the code and bans, and keeps them when the old leader returns", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    const jail = act(state, { type: "ban", player: host, id: "p3", network: true }, T0 + 100).state;
    expect(jail.bans).toHaveLength(1);
    state = act(jail, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 31_000).state;
    expect(state.hostId).toBe(second);
    const changed = act(state, { type: "newCode", player: second, code: "GHJKMN" }, T0 + 32_000);
    expect(changed.refused).toBeNull();
    expect(changed.state.code).toBe("GHJKMN");
    expect(act(changed.state, { type: "unban", player: second, id: "p3" }, T0 + 32_001).state.bans).toEqual([]);
    const back = act(changed.state, helloEvent(keyOf(1), "Ala"), T0 + 33_000).state;
    expect(back.hostId).toBe(host);
    expect(back.code).toBe("GHJKMN");
  });
});

/** When the hill of `unjumped` ends: long after its last round began. */
const ENDED = T0 + 20 * 60_000;

const apply = (state: RoomState, event: RoomEvent, nowMs: number): RoomState => act(state, event, nowMs).state;

/** The break after the first of two hills, with no jump of any player; the leader has done nothing since. */
function unjumped(names = ["Ala", "Ola", "Ewa"], level: 2 | null = null): RoomState {
  let state = apply(
    invited(names),
    { type: "settings", player: host, hillIds: [HILL, "own-16"], doubleCup: false },
    T0,
  );
  state = apply(state, { type: "computers", player: host, level }, T0);
  state = started(state, host, T0);
  state = apply(state, { type: "tick" }, T0 + 9 * 60_000);
  state = apply(state, { type: "tick" }, T0 + 10 * 60_000);
  expect([state.phase, state.round]).toEqual(["round", 2]);
  for (let due = computerDueAtMs(state); due !== null; due = computerDueAtMs(state)) {
    state = apply(state, { type: "tick" }, due);
  }
  state = apply(state, { type: "tick" }, ENDED);
  expect([state.phase, state.round, state.nextRoundAtMs]).toEqual(["between", 2, null]);
  return state;
}

describe("an idle leader after a hill nobody jumped", () => {
  const due = ENDED + ROOM.LEADER_IDLE_BREAK_MS;

  it("passes the lead after 5 minutes to the player there longest, ready or not, for good", () => {
    const state = unjumped();
    expect(apply(state, { type: "tick" }, due - 1).hostId).toBe(host);
    const passed = apply(state, { type: "tick" }, due);
    expect(passed.hostId).toBe(second);
    expect([passed.phase, passed.nextRoundAtMs, passed.reclaims]).toEqual(["between", null, []]);
  });

  it("leaves out a player who is not connected", () => {
    const state = apply(unjumped(), { type: "disconnect", player: second }, ENDED + 1000);
    expect(apply(state, { type: "tick" }, due).hostId).toBe(third);
  });

  it("passes nothing with nobody else connected", () => {
    let state = unjumped(["Ala", "Ola"]);
    state = apply(state, { type: "disconnect", player: second }, ENDED + 1000);
    expect(passLeaderAt(state)).toBeNull();
    expect(apply(state, { type: "tick" }, due).hostId).toBe(host);
  });

  it("starts the 5 minutes again at any act of the leader", () => {
    const state = apply(unjumped(), { type: "access", player: host, access: "open" }, ENDED + 4 * 60_000);
    expect(apply(state, { type: "tick" }, due).hostId).toBe(host);
    expect(apply(state, { type: "tick" }, due + 4 * 60_000).hostId).toBe(second);
  });

  it("counts a hill on which only computer jumpers jumped as one nobody jumped", () => {
    const state = unjumped(["Ala", "Ola"], 2);
    expect(state.computers.some((one) => one.jumps[1] !== null)).toBe(true);
    expect(apply(state, { type: "tick" }, due).hostId).toBe(second);
  });

  it("never passes the lead while the next round counts down", () => {
    const counting = between(["Ala", "Ola"]);
    expect(counting.nextRoundAtMs).not.toBeNull();
    expect(passLeaderAt(counting)).toBeNull();
  });

  it("wakes the room when the pass is due", () => {
    expect(nextWakeMs(unjumped())).toBe(due);
  });

  it("does not count as activity, so a room left by everybody still ends", () => {
    const state = unjumped();
    const passed = apply(state, { type: "tick" }, due);
    expect(passed.lastActivityMs).toBe(state.lastActivityMs);
    const ends = state.lastActivityMs + ROOM.IDLE_ROOM_MS;
    let idle = passed;
    for (let wake = nextWakeMs(idle); wake !== null && wake < ends; wake = nextWakeMs(idle)) {
      idle = apply(idle, { type: "tick" }, wake);
    }
    expect(nextWakeMs(idle)).toBe(ends);
    expect(apply(idle, { type: "tick" }, ends).ended).toBe(true);
  });

  it("goes round the room, so that every connected player gets the lead", () => {
    let state = unjumped(["Ala", "Ola", "Ewa", "Iza"]);
    const leaders = [state.hostId];
    for (let pass = 0; pass < 4; pass++) {
      const wake = nextWakeMs(state);
      if (wake === null) throw new Error("nothing wakes the room");
      state = apply(state, { type: "tick" }, wake);
      leaders.push(state.hostId);
    }
    expect(leaders).toEqual([host, second, third, idOf(4), host]);
  });

  it.each([
    ["a player who returns", helloEvent(keyOf(2), "Ola")],
    ["a new player", helloEvent(keyOf(3), "Ewa")],
  ])("starts the 5 minutes anew when %s comes to a leader who was alone", (_who, arrival) => {
    const away = apply(unjumped(["Ala", "Ola"]), { type: "disconnect", player: second }, ENDED + 1000);
    const at = ENDED + 10 * 60_000;
    const back = apply(away, arrival, at);
    expect(apply(back, { type: "tick" }, at + 1).hostId).toBe(host);
    expect(nextWakeMs(back)).toBe(at + ROOM.LEADER_IDLE_BREAK_MS);
  });

  it("starts the 5 minutes anew when the leader returns with the others away", () => {
    let state = apply(unjumped(["Ala", "Ola"]), { type: "disconnect", player: second }, ENDED + 1000);
    state = apply(state, { type: "disconnect", player: host }, ENDED + 2000);
    const at = ENDED + 10 * 60_000;
    state = apply(state, helloEvent(keyOf(1), "Ala"), at);
    expect([state.hostId, state.leaderActAtMs]).toEqual([host, at]);
  });

  it("keeps the 30 seconds of a lost leader", () => {
    const state = apply(unjumped(), { type: "disconnect", player: host }, ENDED + 1000);
    const passed = apply(state, { type: "tick" }, ENDED + 1000 + ROOM.LEADER_TAKEOVER_MS);
    expect(passed.hostId).toBe(second);
  });
});

describe("removing and banning", () => {
  it("refuses removal by somebody who does not lead and leaves the player", () => {
    const state = invited(["Ala", "Ola", "Ewa"]);
    const refusal = act(state, { type: "remove", player: second, id: "p3" }, T0 + 100);
    expect(refusal.refused).toBe("notHost");
    expect(refusal.state.players.map((p) => p.shortId)).toEqual(["p1", "p2", "p3"]);
    const self = act(state, { type: "remove", player: host, id: "p1" }, T0 + 100);
    expect(self.refused).toBe("notSelf");
  });

  it("removes while the leader is lost only once another leads", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    expect(act(state, { type: "remove", player: second, id: "p3" }, T0 + 2000).refused).toBe("notHost");
    state = act(state, { type: "tick" }, T0 + 31_000).state;
    expect(state.hostId).toBe(second);
    const removed = act(state, { type: "remove", player: second, id: "p3" }, T0 + 31_001);
    expect(removed.refused).toBeNull();
    expect(removed.state.players.map((p) => p.shortId)).toEqual(["p1", "p2"]);
  });

  it("bans with and without the network, lifts a ban, and bounds the list", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "ban", player: host, id: "p2", network: true }, T0 + 100).state;
    expect(state.bans).toMatchObject([{ id: "p2", name: "Ola", player: second }]);
    state = act(state, { type: "ban", player: host, id: "p3", network: false }, T0 + 101).state;
    expect(state.bans[1]?.network).toBeNull();
    expect(viewFor(state, host, T0 + 102).banned).toEqual([
      { id: "p2", name: "Ola" },
      { id: "p3", name: "Ewa" },
    ]);
    expect(viewFor(state, second, T0 + 102).banned).toEqual([]);
    const unbanned = act(state, { type: "unban", player: host, id: "p2" }, T0 + 103).state;
    expect(unbanned.bans.map((ban) => ban.id)).toEqual(["p3"]);
    let many = invited(["Ala"]);
    for (let i = 0; i < ROOM.MAX_BANS + 5; i++) {
      const key = `k${i}`;
      const player = `hash:${key}`;
      many = act(many, helloEvent(key, `N${i}`), T0 + 200 + i).state;
      const short = many.players.find((p) => p.id === player)?.shortId;
      if (short !== undefined) {
        many = act(many, { type: "ban", player: host, id: short, network: true }, T0 + 300 + i).state;
      }
    }
    expect(many.bans).toHaveLength(ROOM.MAX_BANS);
  });

  it("refuses a banned key and a new key of a banned network, but lets known keys of that network in", () => {
    let state = withNetworks();
    state = act(state, { type: "ban", player: host, id: "p2", network: true }, T0 + 100).state;
    expect(state.bans[0]?.network).toBe("net:1");
    const newKey = act(
      state,
      { type: "hello", player: "hash:new", name: "New", revision: 1, protocol: ROOM.PROTOCOL, network: "net:1" },
      T0 + 200,
    );
    expect(newKey.refused).toBe("banned");
    const old = act(
      state,
      { type: "hello", player: idOf(3), name: "Ewa", revision: 1, protocol: ROOM.PROTOCOL, network: "net:1" },
      T0 + 201,
    );
    expect(old.refused).toBeNull();
  });
});

function withNetworks(): RoomState {
  let state = roomWith([]);
  for (let i = 1; i <= 3; i++) {
    const event = helloEvent(keyOf(i), `P${i}`, undefined, undefined, "net:1");
    state = decide(state, event, depsAt(T0 + i * 10)).state;
  }
  return state;
}

describe("places, access and codes", () => {
  it("has eight places by default and up to 16 when the maker chooses", () => {
    let state = roomWith(Array.from({ length: 8 }, (_v, i) => `P${i + 1}`));
    expect(act(state, helloEvent("extra", "Extra"), T0 + 10).refused).toBe("full");
    state = createRoom("ACDEFG", HILL, T0, {
      id: "a".repeat(32),
      networkKey: "b".repeat(64),
      places: 16,
    });
    for (let i = 1; i <= 16; i++) {
      state = act(state, helloEvent(`k${i}`, `P${i}`), T0 + i).state;
    }
    expect(state.players).toHaveLength(16);
    expect(act(state, helloEvent("k17", "P17"), T0 + 20).refused).toBe("full");
  });

  it("lets the leader change access at any time and keeps the players", () => {
    let state = roomWith(["Ala", "Ola"]);
    state = act(state, { type: "start", player: host }, T0 + 100, { newSeed: 1 }).state;
    const changed = act(state, { type: "access", player: host, access: "open" }, T0 + 200);
    expect(changed.refused).toBeNull();
    expect(changed.state.access).toBe("open");
    expect(changed.state.players).toEqual(state.players);
    expect(changed.state.phase).toBe("round");
    expect(act(state, { type: "access", player: second, access: "open" }, T0 + 200).refused).toBe("notHost");
    const hidden = act(changed.state, { type: "access", player: host, access: "hidden" }, T0 + 300).state;
    expect(hidden.access).toBe("hidden");
    expect(hidden.listedReportedAtMs).toBeNull();
  });

  it("refuses a new code from someone who does not lead", () => {
    const state = roomWith(["Ala", "Ola"]);
    expect(act(state, { type: "newCode", player: second, code: "GHJKMN" }, T0 + 100).refused).toBe("notHost");
    expect(act(state, { type: "newCode", player: host, code: "GHJKMN" }, T0 + 100).state.code).toBe("GHJKMN");
  });
});

describe("claims of former leaders", () => {
  it("ends the claims of later leaders when an earlier leader takes the lead back", () => {
    let state = invited(["Ala", "Ola", "Ewa"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(state.hostId).toBe(second);
    state = act(state, { type: "disconnect", player: second }, T0 + 32_000).state;
    state = act(state, { type: "tick" }, T0 + 32_000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(state.hostId).toBe(third);
    expect(state.reclaims.map((claim) => claim.player)).toContain(second);
    state = act(state, helloEvent(keyOf(1), "Ala"), T0 + 70_000).state;
    expect(state.hostId).toBe(host);
    expect(state.reclaims.some((claim) => claim.player === second)).toBe(false);
  });

  it("gives the lead back to a leader whose place was taken before anyone could take over", () => {
    let state: RoomState = { ...invited(["Ala", "Ola"]), places: 2 };
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "disconnect", player: second }, T0 + 2000).state;
    state = act(state, helloEvent(keyOf(3), "Ewa"), T0 + 1001 + ROOM.LOBBY_DISCONNECT_MS).state;
    expect(state.players.map((player) => player.id)).toEqual([second, third]);
    state = act(state, helloEvent(keyOf(1), "Ala"), T0 + 2001 + ROOM.LOBBY_DISCONNECT_MS).state;
    expect(state.hostId).toBe(host);
  });

  it("does not give the lead back to a former leader who was removed or left", () => {
    let state = invited(["Ala", "Ola"]);
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    expect(state.reclaims.map((claim) => claim.player)).toEqual([host]);
    const id = state.players.find((player) => player.id === host)?.shortId ?? "";
    const removed = act(state, { type: "remove", player: second, id }, T0 + 32_000).state;
    const left = act(state, { type: "leave", player: host }, T0 + 32_000).state;
    for (const gone of [removed, left]) {
      expect(gone.players.map((player) => player.id)).toEqual([second]);
      expect(act(gone, helloEvent(keyOf(1), "Ala"), T0 + 33_000).state.hostId).toBe(second);
    }
  });

  it("gives the lead back to a former leader whose place was taken in the lobby meanwhile", () => {
    let state: RoomState = { ...invited(["Ala", "Ola"]), places: 2 };
    state = act(state, { type: "disconnect", player: host }, T0 + 1000).state;
    state = act(state, { type: "tick" }, T0 + 1000 + ROOM.LEADER_TAKEOVER_MS).state;
    state = act(state, helloEvent(keyOf(3), "Ewa"), T0 + 1001 + ROOM.LOBBY_DISCONNECT_MS).state;
    expect(state.players.map((player) => player.id)).toEqual([second, third]);
    state = act(state, { type: "disconnect", player: third }, T0 + 70_000).state;
    state = act(state, helloEvent(keyOf(1), "Ala"), T0 + 70_001 + ROOM.LOBBY_DISCONNECT_MS).state;
    expect(state.players.map((player) => player.id)).toEqual([second, host]);
    expect(state.hostId).toBe(host);
  });
});
