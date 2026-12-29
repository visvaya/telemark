import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { MAX_INPUTS_CHARS } from "../challenge/jump-check";
import { ROOM } from "../multiplayer/room-rules";
import { hashPlayerKey } from "./http";
import {
  HELLO_DEADLINE_MS,
  MAX_MESSAGE_BYTES,
  MAX_MESSAGES_IN_WINDOW,
  MESSAGE_WINDOW_MS,
  ROOM_CLOSE_CODES,
  acceptArrival,
  canAcceptConnection,
  closeSession,
  isConnectionLost,
  lobbyChange,
  openSession,
  phaseOfSession,
  readArrival,
  readSession,
  type Arrival,
  type ConnectionState,
  type ParsedArrival,
} from "./room-session";

const T0 = 1_000_000;
const KEY = "A".repeat(43);
const OTHER_KEY = "b".repeat(43);
const hashOf = (key: string): string => createHash("sha256").update(key).digest("hex");

const hello = (key = KEY, name = "Ala", extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: "hello", key, name, revision: CHALLENGE_REVISION, protocol: ROOM.PROTOCOL, ...extra });

async function arrivalOf(parsed: ParsedArrival): Promise<Arrival> {
  if (parsed.kind !== "hello") return parsed;
  return { ...parsed, player: await hashPlayerKey(parsed.hello.key) };
}

/** What production does with one message: read it, hash a hello, then accept it. */
async function deliver(session: ConnectionState, message: string | ArrayBuffer, nowMs: number) {
  return acceptArrival(session, await arrivalOf(readArrival(message)), nowMs);
}

async function joined(key = KEY, atMs = T0) {
  const outcome = await deliver(openSession(atMs), hello(key), atMs);
  if (outcome.kind !== "event") throw new Error(`hello was refused with ${outcome.code}`);
  return outcome;
}

/** Sends the same small message `count` times, one after another, each at `atMs(index)`. */
async function sendRematches(
  session: ConnectionState,
  count: number,
  atMs: (index: number) => number,
  index = 0,
): Promise<ConnectionState> {
  if (index >= count) return session;
  const outcome = await deliver(session, JSON.stringify({ type: "rematch" }), atMs(index));
  if (outcome.kind !== "event") throw new Error(`message ${index} was refused with ${outcome.code}`);
  return sendRematches(outcome.state, count, atMs, index + 1);
}

describe("a connection to a room", () => {
  it("keeps only plain state in its attachment", () => {
    const state = openSession(T0);
    expect(readSession(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(readSession(JSON.parse(JSON.stringify(state)) as unknown)?.player).toBeNull();
    expect(readSession({ openedAtMs: T0, messages: [] })).toBeNull();
    expect(readSession({ player: null, openedAtMs: "now", messages: [] })).toBeNull();
    expect(readSession({ player: null, openedAtMs: T0, messages: [1, "two"] })).toBeNull();
  });

  it("hashes the key at once and never keeps or sends it", async () => {
    const outcome = await joined();
    expect(outcome.state.player).toBe(hashOf(KEY));
    expect(outcome.event).toEqual({
      type: "hello",
      player: hashOf(KEY),
      name: "Ala",
      revision: CHALLENGE_REVISION,
      protocol: ROOM.PROTOCOL,
    });
    expect(JSON.stringify(outcome)).not.toContain(KEY);
  });

  it("turns later messages into events of the player in the attachment", async () => {
    const session = (await joined()).state;
    const jump = JSON.stringify({ type: "jump", round: 1, inputs: "2:!" });
    const outcome = await deliver(session, jump, T0 + 10);
    expect(outcome).toEqual({
      kind: "event",
      state: { ...session, messages: [T0, T0 + 10] },
      event: { type: "jump", player: hashOf(KEY), round: 1, inputs: "2:!" },
    });
    const leave = await deliver(outcome.state, JSON.stringify({ type: "leave" }), T0 + 20);
    expect(leave.kind === "event" ? leave.event : null).toEqual({ type: "leave", player: hashOf(KEY) });
  });

  it.each([
    ["a message that is not JSON", "{"],
    ["a message of an unknown type", JSON.stringify({ type: "dance" })],
    ["a binary message", new Uint8Array([1, 2]).buffer],
  ])("closes a connection before hello for %s", async (_what, message) => {
    const outcome = await deliver(openSession(T0), message, T0 + 1);
    expect(outcome).toMatchObject({ kind: "close", code: ROOM_CLOSE_CODES.badMessage });
  });

  it("requires the first message to be hello", async () => {
    const start = JSON.stringify({ type: "start" });
    expect(await deliver(openSession(T0), start, T0 + 1)).toMatchObject({
      kind: "close",
      code: ROOM_CLOSE_CODES.noHello,
    });
  });

  it("closes a connection that sends hello after its 10 s have passed", async () => {
    const onEdge = await deliver(openSession(T0), hello(), T0 + HELLO_DEADLINE_MS);
    expect(onEdge.kind).toBe("event");
    const late = await deliver(openSession(T0), hello(), T0 + HELLO_DEADLINE_MS + 1);
    expect(late).toMatchObject({ kind: "close", code: ROOM_CLOSE_CODES.noHello });
  });

  it("refuses a second hello and a malformed message after joining", async () => {
    const session = (await joined()).state;
    expect(await deliver(session, hello(OTHER_KEY, "Ola"), T0 + 1)).toMatchObject({
      kind: "close",
      code: ROOM_CLOSE_CODES.badMessage,
    });
    expect(await deliver(session, "not json", T0 + 1)).toMatchObject({
      kind: "close",
      code: ROOM_CLOSE_CODES.badMessage,
    });
  });

  it("closes a message over the size of a jump", async () => {
    const session = (await joined()).state;
    const room = JSON.stringify({ type: "start", padding: "x".repeat(MAX_MESSAGE_BYTES) });
    expect(await deliver(session, room, T0 + 1)).toMatchObject({
      kind: "close",
      code: ROOM_CLOSE_CODES.tooLarge,
    });
    const atLimit = "x".repeat(MAX_MESSAGE_BYTES);
    expect(MAX_MESSAGE_BYTES).toBe(MAX_INPUTS_CHARS + 1000);
    const outcome = await deliver(session, atLimit, T0 + 1);
    expect(outcome).toMatchObject({ kind: "close", code: ROOM_CLOSE_CODES.badMessage });
  });

  it("counts bytes of a message, not its characters", async () => {
    const session = (await joined()).state;
    const text = "ł".repeat(MAX_MESSAGE_BYTES / 2 + 1);
    expect(await deliver(session, text, T0 + 1)).toMatchObject({
      kind: "close",
      code: ROOM_CLOSE_CODES.tooLarge,
    });
  });

  it("closes a connection sending more than 20 messages in 10 s", async () => {
    // The hello is the first of the 20 messages.
    const session = await sendRematches((await joined()).state, MAX_MESSAGES_IN_WINDOW - 2, (i) => T0 + 1 + i);
    const twentieth = await deliver(session, JSON.stringify({ type: "rematch" }), T0 + 19);
    expect(twentieth.kind).toBe("event");
    const oneTooMany = await deliver(
      twentieth.kind === "event" ? twentieth.state : session,
      JSON.stringify({ type: "rematch" }),
      T0 + 20,
    );
    expect(oneTooMany).toMatchObject({ kind: "close", code: ROOM_CLOSE_CODES.tooMany });
  });

  it("forgets the messages of the window once 10 s have passed", async () => {
    const session = await sendRematches((await joined()).state, MAX_MESSAGES_IN_WINDOW - 1, (i) => T0 + 1 + i);
    const later = await deliver(
      session,
      JSON.stringify({ type: "rematch" }),
      T0 + MESSAGE_WINDOW_MS + MAX_MESSAGES_IN_WINDOW,
    );
    expect(later.kind).toBe("event");
  });

  it("counts a connection lost when its last ping is older than 25 s", () => {
    expect(isConnectionLost(T0, T0, T0 + 25_001)).toBe(true);
    expect(isConnectionLost(T0, T0, T0 + 25_000)).toBe(false);
    expect(isConnectionLost(T0 + 1000, T0, T0 + 25_001)).toBe(false);
    // A connection that never pinged counts from when it connected.
    expect(isConnectionLost(null, T0, T0 + 25_001)).toBe(true);
    expect(isConnectionLost(null, T0 + 24_000, T0 + 25_001)).toBe(false);
  });
});

describe("the limits of a connection", () => {
  it("clears the player, phase and lobby changes when it closes, and remembers the phase of its round", async () => {
    const joinedState = (await joined()).state;
    const withPhase: ConnectionState = { ...joinedState, phase: "flying", phaseRound: 1 };
    expect(phaseOfSession(withPhase, 1)).toBe("flying");
    expect(phaseOfSession(withPhase, 2)).toBeNull();
    expect(closeSession(withPhase)).toMatchObject({ player: null, phase: null, phaseRound: null, lobbyChanges: [] });
  });

  it("allows 30 changes of the lobby in a minute, then closes the budget", () => {
    let state = openSession(T0);
    for (let i = 0; i < 30; i++) {
      const next = lobbyChange(state, T0 + i);
      expect(next).not.toBeNull();
      if (next === null) throw new Error("the lobby budget ended early");
      state = next;
    }
    expect(lobbyChange(state, T0 + 30)).toBeNull();
    expect(lobbyChange(state, T0 + 60_000)).not.toBeNull();
  });

  const ROOM_NOW = { places: 8, code: "ACDEFG" };

  it("counts open sockets only: at most 8 without hello, 16 open, and 64 closing", () => {
    const pending = openSession(T0);
    const joinedSession: ConnectionState = { ...pending, player: "player" };
    expect(canAcceptConnection([], ROOM_NOW, null)).toBe(true);
    expect(
      canAcceptConnection(
        Array.from({ length: 8 }, () => ({ open: true, session: pending })),
        ROOM_NOW,
        null,
      ),
    ).toBe(false);
    expect(
      canAcceptConnection(
        Array.from({ length: 7 }, () => ({ open: true, session: pending })),
        ROOM_NOW,
        null,
      ),
    ).toBe(true);
    expect(
      canAcceptConnection(
        Array.from({ length: 32 }, () => ({ open: true, session: joinedSession })),
        ROOM_NOW,
        null,
      ),
    ).toBe(false);
    expect(
      canAcceptConnection(
        Array.from({ length: 31 }, () => ({ open: true, session: joinedSession })),
        ROOM_NOW,
        null,
      ),
    ).toBe(true);
    expect(
      canAcceptConnection(
        Array.from({ length: 64 }, () => ({ open: false, session: pending })),
        ROOM_NOW,
        null,
      ),
    ).toBe(false);
    expect(
      canAcceptConnection(
        Array.from({ length: 63 }, () => ({ open: false, session: pending })),
        ROOM_NOW,
        null,
      ),
    ).toBe(true);
    expect(
      canAcceptConnection(
        [
          ...Array.from({ length: 16 }, () => ({ open: true, session: joinedSession })),
          ...Array.from({ length: 4 }, () => ({ open: false, session: joinedSession })),
        ],
        ROOM_NOW,
        null,
      ),
    ).toBe(true);
  });

  it("gives sockets that came by an old code two places of their own", () => {
    const old = { open: true, session: openSession(T0, null, "GHJKMN") };
    const current = { open: true, session: openSession(T0, null, "ACDEFG") };
    expect(canAcceptConnection([old], ROOM_NOW, "GHJKMN")).toBe(true);
    expect(canAcceptConnection([old, old], ROOM_NOW, "GHJKMN")).toBe(false);
    expect(canAcceptConnection([old, old, ...Array.from({ length: 7 }, () => current)], ROOM_NOW, "ACDEFG")).toBe(true);
    expect(
      canAcceptConnection(
        Array.from({ length: 8 }, () => current),
        ROOM_NOW,
        "GHJKMN",
      ),
    ).toBe(true);
    const full = { places: 16, code: ROOM_NOW.code };
    const inRoom = { open: true, session: { ...openSession(T0, null, "GHJKMN"), player: "player" } };
    const crowd = [
      ...Array.from({ length: 16 }, () => inRoom),
      ...Array.from({ length: 15 }, () => current),
      ...Array.from({ length: 2 }, () => old),
    ];
    expect(canAcceptConnection(crowd, full, "ACDEFG")).toBe(true);
    expect(canAcceptConnection([...crowd, current], full, "ACDEFG")).toBe(false);
    // A member who came back by an old code counts as a member, also towards the limit of the room.
    const members = Array.from({ length: 32 }, () => inRoom);
    expect(canAcceptConnection(members, full, "ACDEFG")).toBe(false);
    const closing = Array.from({ length: 32 }, () => ({ ...old, open: false }));
    expect(canAcceptConnection(closing, ROOM_NOW, "GHJKMN")).toBe(false);
    expect(canAcceptConnection(closing, ROOM_NOW, "ACDEFG")).toBe(true);
  });
});
