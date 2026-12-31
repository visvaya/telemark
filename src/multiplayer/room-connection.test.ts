import { describe, expect, it } from "vitest";
import {
  CHAT_KEEP,
  CLOSE,
  DEAD_TIMEOUT_MS,
  MAX_RECONNECT_MS,
  OPEN_TIMEOUT_MS,
  PING_INTERVAL_MS,
  PING_TEXT,
  reduceRoomConnection,
  serverNowMs,
  startRoomConnection,
  type RoomCommand,
  type RoomConnectionEvent,
  type RoomConnectionState,
  type RoomEffect,
  type RoomStep,
} from "./room-connection";
import type { RoomPlayerView, RoomView } from "./room-protocol";
import { viewOf } from "./test-support/room-views";
import { ROOM } from "./room-rules";
import { PING_TEXT as SERVER_PING_TEXT, ROOM_CLOSE_CODES } from "../server/room-session";

const KEY = "A".repeat(43);
const CODE = "ACDEFG";

const event = (type: "socketOpen" | "timer" | "retry" | "close", nowMs: number, random = 0): RoomConnectionEvent => {
  if (type === "socketOpen") return { type, nowMs, random };
  if (type === "timer") return { type, nowMs, random };
  if (type === "retry") return { type, nowMs, random };
  return { type: "close", nowMs, random };
};

const roundView = (seed = 7, overrides: Partial<RoomView> = {}, own: Partial<RoomPlayerView> = {}): RoomView =>
  viewOf({ phase: "round", round: 1, seed, roundStartsAtMs: 0, roundEndsAtMs: ROOM.ROUND_MS, ...overrides }, own);

const openState = (atMs = 0, target = CODE): RoomStep => {
  const started = startRoomConnection({ target, key: KEY, name: "Ala", revision: 1 }, 0);
  return reduceRoomConnection(started.state, event("socketOpen", atMs));
};

function messageEvent(data: unknown, nowMs: number, random = 0): RoomConnectionEvent {
  return { type: "socketMessage", data, nowMs, random };
}

const viewMessage = (view: RoomView, nowMs: number, random = 0): RoomConnectionEvent =>
  messageEvent(JSON.stringify({ type: "room", view }), nowMs, random);

const refusedMessage = (reason: unknown, nowMs: number): RoomConnectionEvent =>
  messageEvent(JSON.stringify({ type: "refused", reason }), nowMs);

function withView(view: RoomView = viewOf(), openAt = 0, viewAt = 0): RoomConnectionState {
  const opened = openState(openAt);
  return reduceRoomConnection(opened.state, viewMessage({ ...view, nowMs: view.nowMs || viewAt }, viewAt)).state;
}

const commandEvent = (message: RoomCommand, nowMs: number): RoomConnectionEvent => ({
  type: "command",
  message,
  nowMs,
  random: 0,
});

const sendsOf = (effects: readonly RoomEffect[]): string[] =>
  effects.flatMap((effect) => (effect.type === "send" ? [effect.text] : []));
const messagesOf = (effects: readonly RoomEffect[]): unknown[] =>
  sendsOf(effects)
    .filter((text) => text !== "ping")
    .map((text) => JSON.parse(text) as unknown);
const openPaths = (effects: readonly RoomEffect[]): string[] =>
  effects.flatMap((effect) => (effect.type === "open" ? [effect.path] : []));
const timerOf = (effects: readonly RoomEffect[]): number | null | undefined =>
  effects.findLast((effect) => effect.type === "timer")?.afterMs;
const hasType = (effects: readonly RoomEffect[], type: RoomEffect["type"]): boolean =>
  effects.some((effect) => effect.type === type);

describe("opening a connection and its heartbeats", () => {
  it("opens the room's path and sends hello first, with no command before the first view", () => {
    const started = startRoomConnection(
      {
        target: CODE,
        key: KEY,
        name: "Ala",
        revision: 1,
      },
      0,
    );
    expect(started.state.phase).toBe("connecting");
    expect(started.effects).toEqual([
      { type: "timer", afterMs: OPEN_TIMEOUT_MS },
      { type: "open", path: `/api/rooms/${CODE}` },
    ]);

    const opened = reduceRoomConnection(started.state, event("socketOpen", 100));
    expect(messagesOf(opened.effects)).toEqual([
      { type: "hello", key: KEY, name: "Ala", revision: 1, protocol: ROOM.PROTOCOL },
    ]);
    expect(timerOf(opened.effects)).toBe(PING_INTERVAL_MS);
    expect(opened.state.phase).toBe("connecting");

    const beforeView = reduceRoomConnection(opened.state, event("timer", 100 + PING_INTERVAL_MS));
    expect(sendsOf(beforeView.effects)).toEqual([]);
    expect(beforeView.state.phase).toBe("connecting");

    const command = reduceRoomConnection(opened.state, {
      type: "command",
      message: { type: "ready", ready: true },
      nowMs: 200,
      random: 0,
    });
    expect(command.state).toBe(opened.state);
    expect(command.effects).toEqual([]);
  });

  it("sends no ping before the first room view, and pings every 10 s after it", () => {
    const opened = openState(0);
    const skipped = reduceRoomConnection(opened.state, event("timer", PING_INTERVAL_MS));
    expect(sendsOf(skipped.effects)).toEqual([]);
    expect(timerOf(skipped.effects)).toBe(PING_INTERVAL_MS);

    const state = withView(viewOf(), 0, 1000);
    const ping = reduceRoomConnection(state, event("timer", PING_INTERVAL_MS));
    expect(sendsOf(ping.effects)).toEqual(["ping"]);
    expect(ping.state.pingAtMs).toBe(2 * PING_INTERVAL_MS);
    expect(timerOf(ping.effects)).toBe(PING_INTERVAL_MS);
  });

  it("counts the connection dead after 25 s with no message, also no pong, and closes it to reconnect", () => {
    const state = withView(viewOf(), 0, 0);
    const first = reduceRoomConnection(state, event("timer", PING_INTERVAL_MS));
    expect(sendsOf(first.effects)).toEqual(["ping"]);
    const second = reduceRoomConnection(first.state, event("timer", 2 * PING_INTERVAL_MS));
    expect(sendsOf(second.effects)).toEqual(["ping"]);
    const dead = reduceRoomConnection(second.state, event("timer", DEAD_TIMEOUT_MS));
    expect(dead.state.phase).toBe("reconnecting");
    expect(dead.state.tryNumber).toBe(1);
    expect(hasType(dead.effects, "close")).toBe(true);
    expect(timerOf(dead.effects)).toBe(500);
    expect(dead.state.reconnectAtMs).toBe(DEAD_TIMEOUT_MS + 500);
  });

  it("keeps the connection alive when any message, also a pong, arrives in time", () => {
    const state = withView(viewOf(), 0, 2000);
    const pong = reduceRoomConnection(state, messageEvent("pong", 20_000));
    expect(pong.state.phase).toBe("inRoom");
    expect(pong.state.deadAtMs).toBe(45_000);
    const early = reduceRoomConnection(state, event("timer", 100));
    expect(early.state).toBe(state);
    expect(timerOf(early.effects)).toBe(PING_INTERVAL_MS - 100);
    const later = reduceRoomConnection(pong.state, event("timer", 25_000));
    expect(later.state.phase).toBe("inRoom");
    expect(hasType(later.effects, "close")).toBe(false);
    expect(sendsOf(later.effects)).toEqual(["ping"]);
    expect(later.state.pingAtMs).toBe(35_000);
    expect(timerOf(later.effects)).toBe(10_000);
  });
});

describe("closing and reconnecting", () => {
  it.each([
    ["replaced", 4001],
    ["tooLarge", 4003],
    ["tooMany", 4004],
    ["badMessage", 4005],
    ["refused", 4006],
    ["ended", 4008],
    ["lobby", 4009],
    ["removed", 4011],
    ["banned", 4012],
  ] as const)("ends with %s for close code %d without reconnecting", (reason, code) => {
    const state = withView(viewOf(), 0, 0);
    const closed = reduceRoomConnection(state, { type: "socketClosed", code, nowMs: 1000, random: 0 });
    expect(closed.state.phase).toBe("ended");
    expect(closed.state.reason).toBe(reason);
    expect(openPaths(closed.effects)).toEqual([]);
    expect(timerOf(closed.effects)).toBe(null);
  });

  it.each([4002, 4007, 1000, 1001, 1006, 1011, null] as const)(
    "reconnects after close code %s with the first wait",
    (code) => {
      const state = withView(viewOf(), 0, 0);
      const closed = reduceRoomConnection(state, { type: "socketClosed", code, nowMs: 1000, random: 0 });
      expect(closed.state.phase).toBe("reconnecting");
      expect(closed.state.tryNumber).toBe(1);
      expect(closed.state.socket).toBe("none");
      expect(openPaths(closed.effects)).toEqual([]);
      expect(timerOf(closed.effects)).toBe(500);
      expect(closed.state.reconnectAtMs).toBe(1500);
    },
  );

  it("reconnects at once after renew while in the room, but waits when renew repeats without a view", () => {
    const state = withView(viewOf(), 0, 0);
    const renewed = reduceRoomConnection(state, {
      type: "socketClosed",
      code: 4010,
      nowMs: 1000,
      random: 0,
    });
    expect(renewed.state.phase).toBe("reconnecting");
    expect(renewed.state.tryNumber).toBe(1);
    expect(renewed.state.socket).toBe("opening");
    expect(openPaths(renewed.effects)).toEqual([`/api/rooms/${CODE}`]);
    expect(timerOf(renewed.effects)).toBe(OPEN_TIMEOUT_MS);

    const again = reduceRoomConnection(renewed.state, {
      type: "socketClosed",
      code: 4010,
      nowMs: 2000,
      random: 0,
    });
    expect(again.state.tryNumber).toBe(2);
    expect(again.state.socket).toBe("none");
    expect(openPaths(again.effects)).toEqual([]);
    expect(again.state.reconnectAtMs).toBe(3000);
    expect(timerOf(again.effects)).toBe(1000);
  });

  it("waits 0.5, 1, 2, 4, 8 and then 15 s, with a random part", () => {
    let state = withView(viewOf(), 0, 0);
    let now = 0;
    let step = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: now, random: 0 });
    const waits = [500, 1000, 2000, 4000, 8000, 15_000, 15_000];
    for (const expected of waits) {
      expect(timerOf(step.effects)).toBe(expected);
      const wait = timerOf(step.effects) ?? 0;
      now += wait;
      state = reduceRoomConnection(step.state, event("timer", now)).state;
      const opened = reduceRoomConnection(state, event("socketOpen", now));
      state = opened.state;
      step = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: now, random: 0 });
    }

    const fixed = withView(viewOf(), 0, 0);
    expect(
      timerOf(reduceRoomConnection(fixed, { type: "socketClosed", code: 4007, nowMs: 0, random: 0.5 }).effects),
    ).toBe(563);
    expect(
      timerOf(reduceRoomConnection(fixed, { type: "socketClosed", code: 4007, nowMs: 0, random: 1 }).effects),
    ).toBe(625);
    expect(
      timerOf(reduceRoomConnection(fixed, { type: "socketClosed", code: 4007, nowMs: 0, random: 2 }).effects),
    ).toBe(625);
    expect(
      timerOf(reduceRoomConnection(fixed, { type: "socketClosed", code: 4007, nowMs: 0, random: -1 }).effects),
    ).toBe(500);
  });

  it("gives up after five minutes and lets the player try again by hand", () => {
    let state = withView(viewOf(), 0, 0);
    let now = 0;
    let step = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: now, random: 0 });
    for (let tries = 0; tries < 40 && step.state.phase !== "ended"; tries++) {
      const wait = timerOf(step.effects) ?? 0;
      now += wait;
      state = reduceRoomConnection(step.state, event("timer", now)).state;
      if (openPaths(step.effects).length > 0) {
        step = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: now, random: 0 });
        continue;
      }
      step = reduceRoomConnection(state, event("timer", now));
    }
    const ended =
      step.state.phase === "ended" ? step.state : reduceRoomConnection(step.state, event("timer", now)).state;
    expect(ended.phase).toBe("ended");
    expect(ended.reason).toBe("lost");
    expect(now).toBe(MAX_RECONNECT_MS);
    expect(ended.reconnectAtMs).toBeNull();

    let lateState = withView(viewOf(), 0, 0);
    lateState = reduceRoomConnection(lateState, { type: "socketClosed", code: 4007, nowMs: 0, random: 0 }).state;
    lateState = reduceRoomConnection(lateState, event("timer", 500)).state;
    lateState = reduceRoomConnection(lateState, event("socketOpen", 500)).state;
    const lateClose = reduceRoomConnection(lateState, {
      type: "socketClosed",
      code: 4007,
      nowMs: MAX_RECONNECT_MS,
      random: 0,
    });
    expect(lateClose.state.phase).toBe("ended");
    expect(lateClose.state.reason).toBe("lost");

    const retried = reduceRoomConnection(ended, event("retry", now + 1000));
    expect(retried.state.phase).toBe("reconnecting");
    expect(retried.state.tryNumber).toBe(1);
    expect(retried.state.socket).toBe("opening");
    expect(openPaths(retried.effects)).toEqual([`/api/rooms/${CODE}`]);
    expect(retried.state.outageStartMs).toBe(now + 1000);
    expect(timerOf(retried.effects)).toBe(OPEN_TIMEOUT_MS);
  });

  it("skips the wait on retryNow and does nothing when there is no wait to skip", () => {
    const state = withView(viewOf(), 0, 0);
    const closed = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 0, random: 0 });
    const retried = reduceRoomConnection(closed.state, event("retry", 100));
    expect(retried.state.socket).toBe("opening");
    expect(retried.state.reconnectAtMs).toBeNull();
    expect(retried.state.outageStartMs).toBe(0);
    expect(openPaths(retried.effects)).toEqual([`/api/rooms/${CODE}`]);
    expect(timerOf(retried.effects)).toBe(OPEN_TIMEOUT_MS);

    const idle = reduceRoomConnection(state, event("retry", 100));
    expect(idle.state).toBe(state);
    expect(idle.effects).toEqual([]);

    const expired = reduceRoomConnection({ ...closed.state, outageStartMs: 0 }, event("retry", MAX_RECONNECT_MS));
    expect(expired.state.phase).toBe("ended");
    expect(expired.state.reason).toBe("lost");
  });

  it("gives up a socket that never opens and tries again, at the first try too", () => {
    const started = startRoomConnection({ target: CODE, key: KEY, name: "Ala", revision: 1 }, 0);
    const early = reduceRoomConnection(started.state, event("timer", OPEN_TIMEOUT_MS - 1));
    expect(early.state.socket).toBe("opening");
    const first = reduceRoomConnection(started.state, event("timer", OPEN_TIMEOUT_MS));
    expect(first.effects[0]).toEqual({ type: "close" });
    expect(first.state).toMatchObject({ phase: "reconnecting", socket: "none", tryNumber: 1, unreachable: false });
    const secondAt = first.state.reconnectAtMs ?? 0;
    const second = reduceRoomConnection(first.state, event("timer", secondAt));
    expect(openPaths(second.effects)).toEqual([`/api/rooms/${CODE}`]);
    const failed = reduceRoomConnection(second.state, event("timer", secondAt + OPEN_TIMEOUT_MS));
    expect(failed.state).toMatchObject({ socket: "none", tryNumber: 2, unreachable: true });
  });

  it("asks first when the timer rang late, and drops the socket only when that ping stays unanswered", () => {
    const state = withView(viewOf(), 0, 0);
    const late = reduceRoomConnection(state, event("timer", 60_000));
    expect(late.state.socket).toBe("open");
    expect(sendsOf(late.effects)).toEqual(["ping"]);
    const answered = reduceRoomConnection(late.state, messageEvent("pong", 60_050));
    const lateAgain = reduceRoomConnection(answered.state, event("timer", 120_000));
    expect(lateAgain.state.socket).toBe("open");
    expect(sendsOf(lateAgain.effects)).toEqual(["ping"]);
    const silent = reduceRoomConnection(late.state, event("timer", 60_000 + DEAD_TIMEOUT_MS - PING_INTERVAL_MS));
    expect(silent.state).toMatchObject({ phase: "reconnecting", socket: "none" });
  });

  it("uses the close codes and the ping of the server", () => {
    const { noHello: _noHello, lost: _lost, ...ending } = ROOM_CLOSE_CODES;
    expect(ending).toMatchObject(CLOSE);
    expect(PING_TEXT).toBe(SERVER_PING_TEXT);
  });

  it("says unreachable after two tries in a row that never opened, and clears it on an open socket", () => {
    const started = startRoomConnection(
      {
        target: CODE,
        key: KEY,
        name: "Ala",
        revision: 1,
      },
      0,
    );
    const firstClose = reduceRoomConnection(started.state, { type: "socketClosed", code: 1006, nowMs: 0, random: 0 });
    expect(firstClose.state.unreachable).toBe(false);
    expect(firstClose.state.tryNumber).toBe(1);

    const openedAttempt = reduceRoomConnection(firstClose.state, event("timer", 500));
    expect(openPaths(openedAttempt.effects)).toEqual([`/api/rooms/${CODE}`]);
    const secondClose = reduceRoomConnection(openedAttempt.state, {
      type: "socketClosed",
      code: 1006,
      nowMs: 500,
      random: 0,
    });
    expect(secondClose.state.unreachable).toBe(true);
    expect(secondClose.state.tryNumber).toBe(2);

    const thirdAttempt = reduceRoomConnection(secondClose.state, event("timer", 1500));
    const opened = reduceRoomConnection(thirdAttempt.state, event("socketOpen", 1500));
    expect(opened.state.unreachable).toBe(false);
    expect(opened.state.unopenedFailures).toBe(0);
    const laterClose = reduceRoomConnection(opened.state, { type: "socketClosed", code: 4007, nowMs: 2000, random: 0 });
    expect(laterClose.state.unreachable).toBe(false);
  });

  it("ignores closes before any socket and after the end", () => {
    const state = withView(viewOf(), 0, 0);
    const ended = reduceRoomConnection(state, { type: "socketClosed", code: 4008, nowMs: 10, random: 0 }).state;
    const again = reduceRoomConnection(ended, { type: "socketClosed", code: 1006, nowMs: 20, random: 0 });
    expect(again.state).toBe(ended);
    expect(again.effects).toEqual([]);
  });
});

describe("a refused hello and a refused command", () => {
  it.each(["notFound", "full", "banned", "badName", "otherRevision"])(
    "ends the wait for the first view with %s and closes the socket",
    (reason) => {
      const opened = openState(0);
      const refused = reduceRoomConnection(opened.state, refusedMessage(reason, 100));
      expect(refused.state.phase).toBe("ended");
      expect(refused.state.reason).toBe(reason);
      expect(hasType(refused.effects, "close")).toBe(true);
      expect(timerOf(refused.effects)).toBe(null);
    },
  );

  it("keeps an unknown refusal word as unknown", () => {
    const opened = openState(0);
    const refused = reduceRoomConnection(opened.state, refusedMessage("teapot", 100));
    expect(refused.state.phase).toBe("ended");
    expect(refused.state.reason).toBe("unknown");
  });

  it.each(["chatTooFast", "silenced", "chatOff", "badText"] as const)(
    "keeps the last chat refusal %s in the room without closing",
    (reason) => {
      const state = withView(viewOf(), 0, 0);
      const refused = reduceRoomConnection(state, refusedMessage(reason, 100));
      expect(refused.state.phase).toBe("inRoom");
      expect(refused.state.chatRefusal).toBe(reason);
      expect(hasType(refused.effects, "close")).toBe(false);
    },
  );

  it("keeps a refusal that is not of chat apart, until the player asks for something else", () => {
    const state = withView(viewOf(), 0, 0);
    const withRefusal = reduceRoomConnection(state, refusedMessage("chatOff", 100)).state;
    const refused = reduceRoomConnection(withRefusal, refusedMessage("tooOften", 200));
    expect(refused.state.phase).toBe("inRoom");
    expect(refused.state.chatRefusal).toBe("chatOff");
    expect(refused.state.refusal).toEqual({ reason: "tooOften" });
    expect(refused.effects).toEqual([]);

    const viewed = reduceRoomConnection(refused.state, viewMessage(viewOf(), 300)).state;
    const chatted = reduceRoomConnection(viewed, commandEvent({ type: "chat", text: "Hi" }, 400)).state;
    expect(chatted.refusal).toEqual({ reason: "tooOften" });
    expect(chatted.chatRefusal).toBeNull();
    const refusedAgain = reduceRoomConnection(chatted, refusedMessage("silenced", 450)).state;
    const asked = reduceRoomConnection(refusedAgain, commandEvent({ type: "places", places: 4 }, 500)).state;
    expect(asked.refusal).toBeNull();
    expect(asked.chatRefusal).toBe("silenced");
  });

  it("clears the chat refusal when a chat line is sent, so the same refusal is new again", () => {
    const state = withView(viewOf(), 0, 0);
    const refused = reduceRoomConnection(state, refusedMessage("chatTooFast", 100)).state;
    expect(refused.chatRefusal).toBe("chatTooFast");
    const sent = reduceRoomConnection(refused, commandEvent({ type: "chat", text: "Hi" }, 200));
    expect(sent.state.chatRefusal).toBeNull();
    expect(messagesOf(sent.effects)).toEqual([{ type: "chat", text: "Hi" }]);
    const again = reduceRoomConnection(sent.state, refusedMessage("chatTooFast", 300)).state;
    expect(again.chatRefusal).toBe("chatTooFast");
    expect(again).not.toBe(sent.state);
  });

  it("tells the same refusal twice as two refusals", () => {
    const first = reduceRoomConnection(withView(), refusedMessage("tooOften", 100)).state;
    const second = reduceRoomConnection(first, refusedMessage("tooOften", 200)).state;
    expect(second.refusal).not.toBe(first.refusal);
  });
});

describe("commands, the jump and the flight phase", () => {
  it("sends a command only in the room and does not resend commands after a reconnect", () => {
    const connecting = openState(0);
    const command: RoomConnectionEvent = {
      type: "command",
      message: { type: "ready", ready: true },
      nowMs: 100,
      random: 0,
    };
    const refused = reduceRoomConnection(connecting.state, command);
    expect(refused.state).toBe(connecting.state);
    expect(refused.effects).toEqual([]);

    const state = withView(viewOf(), 0, 0);
    const ready = reduceRoomConnection(state, command);
    expect(ready.state).toBe(state);
    expect(messagesOf(ready.effects)).toEqual([{ type: "ready", ready: true }]);

    const chat = reduceRoomConnection(state, {
      type: "command",
      message: { type: "chat", text: "Hi" },
      nowMs: 100,
      random: 0,
    });
    expect(messagesOf(chat.effects)).toEqual([{ type: "chat", text: "Hi" }]);

    const closed = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 100, random: 0 });
    const reopened = reduceRoomConnection(closed.state, event("timer", 600));
    const hello = reduceRoomConnection(reopened.state, event("socketOpen", 600));
    expect(messagesOf(hello.effects)).toEqual([
      { type: "hello", key: KEY, name: "Ala", revision: 1, protocol: ROOM.PROTOCOL },
    ]);
    const view = reduceRoomConnection(hello.state, viewMessage(viewOf({ nowMs: 600 }), 600));
    expect(messagesOf(view.effects)).toEqual([]);
  });

  it("ends the connection on leave after sending it and forgets the chat", () => {
    let state = withView(viewOf(), 0, 0);
    state = reduceRoomConnection(
      state,
      messageEvent(JSON.stringify({ type: "chat", id: "p2", name: "Ola", number: 1, nowMs: 10, text: "Hi" }), 10),
    ).state;
    const left = reduceRoomConnection(state, {
      type: "command",
      message: { type: "leave" },
      nowMs: 100,
      random: 0,
    });
    expect(left.state.phase).toBe("ended");
    expect(left.state.reason).toBe("left");
    expect(left.state.chat).toEqual([]);
    expect(messagesOf(left.effects)).toEqual([{ type: "leave" }]);
    expect(hasType(left.effects, "close")).toBe(true);
    expect(timerOf(left.effects)).toBe(null);
  });

  it("sends a jump again after the next view when the round and seed are the same and no jump of ours is shown", () => {
    let state = withView(roundView(7), 0, 0);
    const sent = reduceRoomConnection(state, {
      type: "command",
      message: { type: "jump", round: 1, inputs: "2:one" },
      nowMs: 100,
      random: 0,
    });
    expect(messagesOf(sent.effects)).toEqual([{ type: "jump", round: 1, inputs: "2:one" }]);
    expect(sent.state.pendingJump).toMatchObject({ round: 1, seed: 7, inputs: "2:one" });
    const repeated = reduceRoomConnection(sent.state, {
      type: "command",
      message: { type: "jump", round: 1, inputs: "2:one" },
      nowMs: 100,
      random: 0,
    });
    expect(repeated.state).toBe(sent.state);
    expect(messagesOf(repeated.effects)).toEqual([{ type: "jump", round: 1, inputs: "2:one" }]);
    state = sent.state;

    const sameSocket = reduceRoomConnection(state, viewMessage(roundView(7, { nowMs: 200 }), 200));
    expect(messagesOf(sameSocket.effects)).toEqual([]);
    state = sameSocket.state;

    const closed = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 200, random: 0 });
    const waiting = reduceRoomConnection(closed.state, event("timer", 700));
    expect(openPaths(waiting.effects)).toEqual([`/api/rooms/${CODE}`]);
    const opened = reduceRoomConnection(waiting.state, event("socketOpen", 700));
    const returned = reduceRoomConnection(opened.state, viewMessage(roundView(7, { nowMs: 710 }), 710));
    expect(messagesOf(returned.effects)).toEqual([{ type: "jump", round: 1, inputs: "2:one" }]);
    state = returned.state;

    const shown = reduceRoomConnection(
      state,
      viewMessage(roundView(7, { nowMs: 720 }, { scores: [{ distanceM: 100, points: 50, fell: false }, null] }), 720),
    );
    expect(messagesOf(shown.effects)).toEqual([]);
    expect(shown.state.pendingJump).toBeNull();
    state = shown.state;

    const closedAgain = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 720, random: 0 });
    const waitingAgain = reduceRoomConnection(closedAgain.state, event("timer", 1220));
    const openedAgain = reduceRoomConnection(waitingAgain.state, event("socketOpen", 1220));
    const returnedAgain = reduceRoomConnection(
      openedAgain.state,
      viewMessage(roundView(7, { nowMs: 1230 }, { scores: [{ distanceM: 100, points: 50, fell: false }, null] }), 1230),
    );
    expect(messagesOf(returnedAgain.effects)).toEqual([]);
    expect(returnedAgain.state.pendingJump).toBeNull();
  });

  it("drops a jump after a view with another round, another seed or a jump of ours", () => {
    const setup = (): { state: RoomConnectionState; sent: RoomStep } => {
      const state = withView(roundView(7), 0, 0);
      const sent = reduceRoomConnection(state, {
        type: "command",
        message: { type: "jump", round: 1, inputs: "2:one" },
        nowMs: 0,
        random: 0,
      });
      const closed = reduceRoomConnection(sent.state, { type: "socketClosed", code: 4007, nowMs: 0, random: 0 });
      const waiting = reduceRoomConnection(closed.state, event("timer", 500));
      const opened = reduceRoomConnection(waiting.state, event("socketOpen", 500));
      return { state: opened.state, sent };
    };
    const otherSeed = reduceRoomConnection(setup().state, viewMessage(roundView(8, { nowMs: 500 }), 500));
    expect(messagesOf(otherSeed.effects)).toEqual([]);
    expect(otherSeed.state.pendingJump).toBeNull();

    const otherRound = reduceRoomConnection(setup().state, viewMessage(roundView(7, { round: 2, nowMs: 500 }), 500));
    expect(messagesOf(otherRound.effects)).toEqual([]);
    expect(otherRound.state.pendingJump).toBeNull();

    const between = reduceRoomConnection(
      setup().state,
      viewMessage(viewOf({ phase: "between", round: 1, nowMs: 500 }), 500),
    );
    expect(messagesOf(between.effects)).toEqual([]);
    expect(between.state.pendingJump).toBeNull();
  });

  it("sends the flight phase again after a reconnect in the same round, and clears it for another round", () => {
    let state = withView(roundView(7), 0, 0);
    const phase = reduceRoomConnection(state, {
      type: "command",
      message: { type: "phase", phase: "flying", round: 1 },
      nowMs: 100,
      random: 0,
    });
    expect(messagesOf(phase.effects)).toEqual([{ type: "phase", phase: "flying", round: 1 }]);
    expect(phase.state.lastPhase).toMatchObject({ phase: "flying", round: 1, seed: 7 });
    state = phase.state;

    const repeated = reduceRoomConnection(state, {
      type: "command",
      message: { type: "phase", phase: "flying", round: 1 },
      nowMs: 100,
      random: 0,
    });
    expect(repeated.state).toBe(state);

    const closed = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 100, random: 0 });
    const waiting = reduceRoomConnection(closed.state, event("timer", 600));
    const opened = reduceRoomConnection(waiting.state, event("socketOpen", 600));
    const returned = reduceRoomConnection(opened.state, viewMessage(roundView(7, { nowMs: 610 }), 610));
    expect(messagesOf(returned.effects)).toEqual([{ type: "phase", phase: "flying", round: 1 }]);
    state = returned.state;

    const again = reduceRoomConnection(state, viewMessage(roundView(7, { nowMs: 620 }), 620));
    expect(messagesOf(again.effects)).toEqual([]);
    const other = reduceRoomConnection(state, viewMessage(roundView(8, { nowMs: 630 }), 630));
    expect(messagesOf(other.effects)).toEqual([]);
    expect(other.state.lastPhase).toBeNull();
  });

  it("sends the phase before the jump when both come again after a reconnect", () => {
    let state = withView(roundView(7), 0, 0);
    state = reduceRoomConnection(state, {
      type: "command",
      message: { type: "phase", phase: "flying", round: 1 },
      nowMs: 0,
      random: 0,
    }).state;
    state = reduceRoomConnection(state, {
      type: "command",
      message: { type: "jump", round: 1, inputs: "2:one" },
      nowMs: 0,
      random: 0,
    }).state;
    const closed = reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 0, random: 0 });
    const waiting = reduceRoomConnection(closed.state, event("timer", 500));
    const opened = reduceRoomConnection(waiting.state, event("socketOpen", 500));
    const returned = reduceRoomConnection(opened.state, viewMessage(roundView(7, { nowMs: 500 }), 500));
    expect(messagesOf(returned.effects)).toEqual([
      { type: "phase", phase: "flying", round: 1 },
      { type: "jump", round: 1, inputs: "2:one" },
    ]);
  });
});

describe("server time", () => {
  it("keeps the smallest offset of a socket and starts it again on the next socket", () => {
    const started = startRoomConnection({ target: CODE, key: KEY, name: "Ala", revision: 1 }, 0);
    expect(serverNowMs(started.state, 5000)).toBe(5000);
    const opened = reduceRoomConnection(started.state, event("socketOpen", 0));
    const first = reduceRoomConnection(opened.state, viewMessage(viewOf({ nowMs: 1000 }), 5000));
    expect(first.state.clockOffsetMs).toBe(4000);
    expect(serverNowMs(first.state, 10_000)).toBe(6000);

    const second = reduceRoomConnection(first.state, viewMessage(viewOf({ nowMs: 6000 }), 10_500));
    expect(second.state.clockOffsetMs).toBe(4000);
    const third = reduceRoomConnection(second.state, viewMessage(viewOf({ nowMs: 7000 }), 10_800));
    expect(third.state.clockOffsetMs).toBe(3800);
    expect(serverNowMs(third.state, 13_800)).toBe(10_000);

    const closed = reduceRoomConnection(third.state, { type: "socketClosed", code: 4007, nowMs: 11_000, random: 0 });
    const waiting = reduceRoomConnection(closed.state, event("timer", 11_500));
    const reopened = reduceRoomConnection(waiting.state, event("socketOpen", 11_500));
    const returned = reduceRoomConnection(reopened.state, viewMessage(viewOf({ nowMs: 10_000 }), 15_000));
    expect(returned.state.clockOffsetMs).toBe(5000);
    expect(serverNowMs(returned.state, 20_000)).toBe(15_000);
  });
});

describe("the room's chat and events", () => {
  it("keeps lines and events in order, at most the last 100, and skips a line already held", () => {
    let state = withView(viewOf(), 0, 0);
    const added = reduceRoomConnection(
      state,
      messageEvent(JSON.stringify({ type: "event", kind: "joined", id: "p2", name: "Ola" }), 1),
    );
    state = added.state;
    expect(state.chat).toEqual([{ type: "event", kind: "joined", id: "p2", name: "Ola" }]);

    const line = { type: "chat", id: "p2", name: "Ola", number: 1, nowMs: 10, text: "Hi" };
    const first = reduceRoomConnection(state, messageEvent(JSON.stringify(line), 10));
    const duplicate = reduceRoomConnection(first.state, messageEvent(JSON.stringify(line), 11));
    expect(duplicate.state.chat).toHaveLength(2);
    const restarted = { ...line, nowMs: 20 };
    const afterRestart = reduceRoomConnection(duplicate.state, messageEvent(JSON.stringify(restarted), 20));
    expect(afterRestart.state.chat).toHaveLength(3);

    let many = afterRestart.state;
    for (let number = 1; number <= CHAT_KEEP; number++) {
      const next = {
        type: "chat",
        id: "p2",
        name: "Ola",
        number: number + 100,
        nowMs: number + 100,
        text: `L${number}`,
      };
      many = reduceRoomConnection(many, messageEvent(JSON.stringify(next), number + 100)).state;
    }
    expect(many.chat).toHaveLength(CHAT_KEEP);
    expect(many.chat[0]).toMatchObject({ number: 101 });
    expect(many.chat.at(-1)).toMatchObject({ number: 200 });
  });

  it("keeps a chat refusal until the player's next accepted line, not a duplicate or another player's", () => {
    let state = withView(viewOf(), 0, 0);
    const oldOwn = { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 10, text: "Old" };
    state = reduceRoomConnection(state, messageEvent(JSON.stringify(oldOwn), 10)).state;
    state = reduceRoomConnection(state, refusedMessage("chatOff", 20)).state;
    expect(state.chatRefusal).toBe("chatOff");

    const other = { type: "chat", id: "p2", name: "Ola", number: 2, nowMs: 30, text: "Hi" };
    state = reduceRoomConnection(state, messageEvent(JSON.stringify(other), 30)).state;
    expect(state.chatRefusal).toBe("chatOff");

    state = reduceRoomConnection(state, messageEvent(JSON.stringify(oldOwn), 40)).state;
    expect(state.chatRefusal).toBe("chatOff");

    const freshOwn = { type: "chat", id: "p1", name: "Ala", number: 3, nowMs: 50, text: "New" };
    state = reduceRoomConnection(state, messageEvent(JSON.stringify(freshOwn), 50)).state;
    expect(state.chatRefusal).toBeNull();
  });

  it("takes a chat line that arrives before the first view", () => {
    const opened = openState(0);
    const line = { type: "chat", id: "p2", name: "Ola", number: 1, nowMs: 10, text: "Hi" };
    const state = reduceRoomConnection(opened.state, messageEvent(JSON.stringify(line), 10)).state;
    expect(state.chat).toEqual([line]);
  });

  it("forgets the chat and the refusal when changing room or closing", () => {
    let state = withView(viewOf(), 0, 0);
    state = reduceRoomConnection(
      state,
      messageEvent(JSON.stringify({ type: "chat", id: "p2", name: "Ola", number: 1, nowMs: 10, text: "Hi" }), 10),
    ).state;
    state = reduceRoomConnection(state, refusedMessage("silenced", 20)).state;
    state = reduceRoomConnection(state, refusedMessage("tooOften", 25)).state;

    const changed = reduceRoomConnection(state, { type: "changeRoom", target: "GHJKMN", nowMs: 100, random: 0 });
    expect(changed.state.phase).toBe("connecting");
    expect(changed.state.target).toBe("GHJKMN");
    expect(changed.state.view).toBeNull();
    expect(changed.state.chat).toEqual([]);
    expect(changed.state.chatRefusal).toBeNull();
    expect(changed.state.refusal).toBeNull();
    expect(changed.state.clockOffsetMs).toBe(0);
    expect(changed.effects[0]).toEqual({ type: "close" });
    expect(openPaths(changed.effects)).toEqual(["/api/rooms/GHJKMN"]);
    expect(timerOf(changed.effects)).toBe(OPEN_TIMEOUT_MS);

    state = reduceRoomConnection(state, refusedMessage("silenced", 30)).state;
    const closed = reduceRoomConnection(state, event("close", 200));
    expect(closed.state.phase).toBe("ended");
    expect(closed.state.reason).toBe("closed");
    expect(closed.state.chat).toEqual([]);
    expect(closed.state.chatRefusal).toBeNull();
    expect(closed.state.refusal).toBeNull();
    expect(hasType(closed.effects, "close")).toBe(true);
    expect(timerOf(closed.effects)).toBe(null);
  });

  it("skips an unknown or malformed message without ending the connection", () => {
    const state = withView(viewOf(), 0, 0);
    for (const data of [
      "not json",
      JSON.stringify({ type: "mystery", x: 1 }),
      JSON.stringify({ type: "room", view: {} }),
      JSON.stringify({ type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 10, text: "" }),
    ]) {
      const step = reduceRoomConnection(state, messageEvent(data, 100));
      expect(step.state.phase).toBe("inRoom");
      expect(step.state.reason).toBeNull();
      expect(hasType(step.effects, "close")).toBe(false);
    }
  });

  it("takes a message that arrives as an object too, through the same parser", () => {
    const state = withView(viewOf(), 0, 0);
    const view = viewOf({ nowMs: 500, name: "Room" });
    const direct = reduceRoomConnection(state, messageEvent({ type: "room", view }, 500));
    expect(direct.state.view?.name).toBe("Room");
    const unknown = reduceRoomConnection(state, messageEvent({ type: "mystery" }, 500));
    expect(unknown.state.phase).toBe("inRoom");
  });

  it("skips a message when no socket is open or the connection has ended", () => {
    const started = startRoomConnection({ target: CODE, key: KEY, name: "Ala", revision: 1 }, 0);
    expect(reduceRoomConnection(started.state, viewMessage(viewOf(), 0)).state).toBe(started.state);
    const state = withView(viewOf(), 0, 0);
    const ended = reduceRoomConnection(state, { type: "socketClosed", code: 4008, nowMs: 10, random: 0 }).state;
    expect(reduceRoomConnection(ended, viewMessage(viewOf(), 20)).state).toBe(ended);
  });
});

const reconnectingAt = (state: RoomConnectionState): RoomConnectionState =>
  reduceRoomConnection(state, { type: "socketClosed", code: 4007, nowMs: 50, random: 0 }).state;

const reopenedAt = (state: RoomConnectionState, view: RoomView): RoomStep => {
  const waiting = reduceRoomConnection(state, event("timer", 550));
  const opened = reduceRoomConnection(waiting.state, event("socketOpen", 550));
  return reduceRoomConnection(opened.state, viewMessage(view, 560));
};

describe("a jump or a flight phase kept while the socket is not open", () => {
  it("keeps a jump made while reconnecting and sends it once on the next view of the same round", () => {
    const state = reconnectingAt(withView(roundView(7), 0, 0));
    const kept = reduceRoomConnection(state, commandEvent({ type: "jump", round: 1, inputs: "2:one" }, 100));
    expect(messagesOf(kept.effects)).toEqual([]);
    expect(kept.state.pendingJump).toMatchObject({ round: 1, seed: 7, inputs: "2:one" });

    const returned = reopenedAt(kept.state, roundView(7, { nowMs: 560 }));
    expect(messagesOf(returned.effects)).toEqual([{ type: "jump", round: 1, inputs: "2:one" }]);
    expect(returned.state.pendingJump).not.toBeNull();

    const again = reduceRoomConnection(returned.state, viewMessage(roundView(7, { nowMs: 570 }), 570));
    expect(messagesOf(again.effects)).toEqual([]);
  });

  it("keeps a flight phase made while reconnecting and sends it once on the next view of the same round", () => {
    const state = reconnectingAt(withView(roundView(7), 0, 0));
    const kept = reduceRoomConnection(state, commandEvent({ type: "phase", phase: "flying", round: 1 }, 100));
    expect(messagesOf(kept.effects)).toEqual([]);
    expect(kept.state.lastPhase).toMatchObject({ phase: "flying", round: 1, seed: 7 });

    const returned = reopenedAt(kept.state, roundView(7, { nowMs: 560 }));
    expect(messagesOf(returned.effects)).toEqual([{ type: "phase", phase: "flying", round: 1 }]);
    const again = reduceRoomConnection(returned.state, viewMessage(roundView(7, { nowMs: 570 }), 570));
    expect(messagesOf(again.effects)).toEqual([]);
  });

  it("drops a kept jump when the round ended before the return", () => {
    const state = reconnectingAt(withView(roundView(7), 0, 0));
    const kept = reduceRoomConnection(state, commandEvent({ type: "jump", round: 1, inputs: "2:one" }, 100));
    const ended = reopenedAt(kept.state, viewOf({ phase: "between", round: 1, nowMs: 560 }));
    expect(messagesOf(ended.effects)).toEqual([]);
    expect(ended.state.pendingJump).toBeNull();
  });

  it("drops a kept jump when a new round with another seed arrives", () => {
    const state = reconnectingAt(withView(roundView(7), 0, 0));
    const kept = reduceRoomConnection(state, commandEvent({ type: "jump", round: 1, inputs: "2:one" }, 100));
    const next = reopenedAt(kept.state, roundView(9, { round: 2, nowMs: 560 }));
    expect(messagesOf(next.effects)).toEqual([]);
    expect(next.state.pendingJump).toBeNull();
  });

  it("still drops every other command while reconnecting", () => {
    const state = reconnectingAt(withView(roundView(7), 0, 0));
    for (const message of [
      { type: "ready", ready: true },
      { type: "chat", text: "Hi" },
      { type: "leave" },
      { type: "start" },
    ] as const) {
      const dropped = reduceRoomConnection(state, commandEvent(message, 100));
      expect(dropped.state).toBe(state);
      expect(dropped.effects).toEqual([]);
    }
  });

  it("drops a jump for a round that is not the view's while reconnecting", () => {
    const state = reconnectingAt(withView(roundView(7), 0, 0));
    const dropped = reduceRoomConnection(state, commandEvent({ type: "jump", round: 2, inputs: "2:one" }, 100));
    expect(dropped.state).toBe(state);
    expect(dropped.effects).toEqual([]);
  });
});
