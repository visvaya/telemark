import { describe, expect, it } from "vitest";

import {
  ROOM_EVENT_KINDS,
  ROOM_REFUSALS,
  parseClientMessage,
  parseServerMessage,
  type ClientMessage,
  type RoomView,
  type ServerMessage,
} from "./room-protocol";

const KEY = "A".repeat(43);
const HILL = "own-15";

const validView = (): RoomView => ({
  code: "ACDEFG",
  access: "hidden",
  name: "Ala",
  places: 8,
  chatOn: true,
  listId: null,
  phase: "round",
  round: 1,
  hillIds: [HILL],
  doubleCup: false,
  hillId: HILL,
  hostId: "p1",
  leaderUntilMs: null,
  nextRoundAtMs: null,
  banned: [],
  seed: 77,
  roundStartsAtMs: 1_000,
  roundEndsAtMs: 91_000,
  nowMs: 2_000,
  ended: false,
  players: [
    {
      id: "p1",
      name: "Ala",
      number: 1,
      host: true,
      ready: false,
      connected: true,
      joinsFromRound: 1,
      phase: "gate",
      scores: [null, { distanceM: 101.5, points: 120.25, fell: false }],
      totalPoints: 120.25,
      place: 1,
      cupPoints: 0,
      cupPlace: null,
      lastCupPoints: 0,
      own: true,
      silenced: false,
    },
  ],
  computerLevel: 2,
  computers: [
    {
      person: 3,
      scores: [{ distanceM: 98, points: 110.5, fell: false }, null],
      totalPoints: 110.5,
      place: 2,
      cupPoints: 0,
      cupPlace: null,
      lastCupPoints: 0,
    },
  ],
});

const CLIENT_MESSAGES: readonly ClientMessage[] = [
  { type: "hello", key: KEY, name: "Ala", revision: 1, protocol: 1 },
  { type: "ready", ready: true },
  { type: "settings", hillIds: [HILL], doubleCup: false },
  { type: "start" },
  { type: "phase", phase: "flying", round: 2 },
  { type: "jump", round: 1, inputs: "2:!!" },
  { type: "rematch" },
  { type: "leave" },
  { type: "access", access: "open" },
  { type: "newCode" },
  { type: "remove", id: "p2" },
  { type: "ban", id: "p2", network: true },
  { type: "unban", id: "p2" },
  { type: "chat", text: "Hello" },
  { type: "chatOn", on: false },
  { type: "computers", level: 4 },
  { type: "silence", id: "p2" },
  { type: "unsilence", id: "p2" },
  { type: "handOver", id: "p2" },
  { type: "places", places: 8 },
];

const sample = (): Record<string, unknown> => ({ ...CLIENT_MESSAGES[0] });

describe("the messages from the game", () => {
  it("bans the network too when a ban does not say", () => {
    expect(parseClientMessage({ type: "ban", id: "p2" })).toEqual({ type: "ban", id: "p2", network: true });
  });

  it.each(CLIENT_MESSAGES.map((message) => [message.type, message] as const))(
    "reads a %s message",
    (_type, message) => {
      expect(parseClientMessage(JSON.parse(JSON.stringify(message)))).toEqual(message);
    },
  );

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["a number", 3],
    ["a string", "start"],
    ["an array", []],
    ["no type", {}],
    ["an unknown type", { type: "dance" }],
    ["a non-string type", { type: 4 }],
  ])("returns null for %s", (_what, value) => {
    expect(parseClientMessage(value)).toBeNull();
  });

  it.each([
    ["hello without key", { ...sample(), key: undefined }],
    ["hello with another key", { ...sample(), key: "abc" }],
    ["hello with a short key", { ...sample(), key: "A".repeat(42) }],
    ["hello with a non-string name", { ...sample(), name: 5 }],
    ["hello with a fractional revision", { ...sample(), revision: 1.5 }],
    ["hello with a negative revision", { ...sample(), revision: -1 }],
    ["hello without a protocol", { ...sample(), protocol: undefined }],
    ["hello with a text protocol", { ...sample(), protocol: "1" }],
    ["hello with a fractional protocol", { ...sample(), protocol: 1.5 }],
    ["hello with an extra field", { ...sample(), extra: 1 }],
    ["ready without the flag", { type: "ready" }],
    ["ready with text", { type: "ready", ready: "yes" }],
    ["ready with an extra field", { type: "ready", ready: true, x: 1 }],
    ["settings without a hill", { type: "settings" }],
    ["settings with an empty hill", { type: "settings", hillIds: [""], doubleCup: false }],
    ["settings with a long hill", { type: "settings", hillIds: ["x".repeat(65)], doubleCup: false }],
    ["settings with an extra field", { type: "settings", hillIds: [HILL], doubleCup: false, x: 1 }],
    ["start with an extra field", { type: "start", x: 1 }],
    ["phase with another word", { type: "phase", phase: "landing", round: 1 }],
    ["phase with round zero", { type: "phase", phase: "gate", round: 0 }],
    ["phase with a fractional round", { type: "phase", phase: "gate", round: 1.5 }],
    ["phase with an extra field", { type: "phase", phase: "gate", round: 1, x: 1 }],
    ["jump with a missing round", { type: "jump", inputs: "2:!" }],
    ["jump with round zero", { type: "jump", round: 0, inputs: "2:!" }],
    ["jump with non-string inputs", { type: "jump", round: 1, inputs: 5 }],
    ["jump with too long inputs", { type: "jump", round: 1, inputs: "x".repeat(16_001) }],
    ["jump with an extra field", { type: "jump", round: 1, inputs: "2:!", x: 1 }],
    ["rematch with an extra field", { type: "rematch", x: 1 }],
    ["leave with an extra field", { type: "leave", x: 1 }],
    ["access with an unknown word", { type: "access", access: "public" }],
    ["access with an extra field", { type: "access", access: "open", x: 1 }],
    ["newCode with a code of its own", { type: "newCode", code: "ACDEFG" }],
    ["remove without an id", { type: "remove" }],
    ["remove with an empty id", { type: "remove", id: "" }],
    ["remove with a number", { type: "remove", id: 2 }],
    ["unban with an extra field", { type: "unban", id: "p2", network: true }],
    ["unban with an empty id", { type: "unban", id: "" }],
    ["ban without an id", { type: "ban", network: true }],
    ["ban with another field in place of the id", { type: "ban", player: "p2" }],
    ["ban with an empty id", { type: "ban", id: "" }],
    ["ban with a number", { type: "ban", id: 2 }],
    ["ban with a text network flag", { type: "ban", id: "p2", network: "yes" }],
    ["ban with an extra field", { type: "ban", id: "p2", network: true, x: 1 }],
    ["chat without text", { type: "chat" }],
    ["chat with a number", { type: "chat", text: 5 }],
    ["chat with an extra field", { type: "chat", text: "Hi", x: 1 }],
    ["chatOn without on", { type: "chatOn" }],
    ["chatOn with text", { type: "chatOn", on: "no" }],
    ["chatOn with chatOn instead of on", { type: "chatOn", chatOn: true }],
    ["chatOn with an extra field", { type: "chatOn", on: true, x: 1 }],
    ["silence without id", { type: "silence" }],
    ["silence with an empty id", { type: "silence", id: "" }],
    ["silence with a number", { type: "silence", id: 2 }],
    ["unsilence with an extra field", { type: "unsilence", id: "p2", x: 1 }],
    ["handOver without id", { type: "handOver" }],
    ["handOver with an empty id", { type: "handOver", id: "" }],
    ["places without the count", { type: "places" }],
    ["places with text", { type: "places", places: "8" }],
    ["places fractional", { type: "places", places: 2.5 }],
    ["places with an extra field", { type: "places", places: 8, x: 1 }],
  ])("returns null for %s", (_what, value) => {
    expect(parseClientMessage(value)).toBeNull();
  });
});

const SERVER_MESSAGES: readonly ServerMessage[] = [
  { type: "room", view: validView() },
  ...ROOM_REFUSALS.map((reason) => ({ type: "refused" as const, reason })),
  { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 2_000, text: "Hello" },
  ...ROOM_EVENT_KINDS.map((kind) => ({ type: "event" as const, kind, id: "p1", name: "Ala" })),
];

const withView = (change: Record<string, unknown>) => ({
  type: "room",
  view: { ...validView(), ...change },
});

const withPlayer = (change: Record<string, unknown>) => {
  const view = validView();
  const [player] = view.players;
  if (player === undefined) throw new Error("no player");
  return { type: "room", view: { ...view, players: [{ ...player, ...change }] } };
};

const withScore = (score: Record<string, unknown>) =>
  withPlayer({ scores: [null, { distanceM: 101.5, points: 120.25, fell: false, ...score }] });

describe("the messages from the server", () => {
  it("reads a room with its whole view", () => {
    const message = SERVER_MESSAGES[0];
    expect(parseServerMessage(JSON.parse(JSON.stringify(message)))).toEqual(message);
  });

  it("reads a chat line and every system event", () => {
    for (const message of SERVER_MESSAGES.slice(1 + ROOM_REFUSALS.length)) {
      expect(parseServerMessage(JSON.parse(JSON.stringify(message)))).toEqual(message);
    }
  });

  it.each(ROOM_REFUSALS)("reads the refusal %s", (reason) => {
    expect(parseServerMessage({ type: "refused", reason })).toEqual({ type: "refused", reason });
  });

  it("reads an unknown refusal reason as unknown", () => {
    expect(parseServerMessage({ type: "refused", reason: "nope" })).toEqual({
      type: "refused",
      reason: "unknown",
    });
  });

  it("reads a player who has not taken part with no place", () => {
    const message = withPlayer({ place: null });
    expect(parseServerMessage(message)).toEqual(message);
  });

  it.each([
    ["the message", { type: "room", view: validView(), extra: 1 }, { type: "room", view: validView() }],
    ["the view", withView({ extra: 1 }), { type: "room", view: validView() }],
    ["the player", withPlayer({ extra: 1 }), { type: "room", view: validView() }],
    ["the score", withScore({ extra: 1 }), { type: "room", view: validView() }],
    ["a refusal", { type: "refused", reason: "full", extra: 1 }, { type: "refused", reason: "full" }],
  ])("ignores an unknown field on %s", (_what, value, expected) => {
    expect(parseServerMessage(value)).toEqual(expected);
  });

  it("drops a score field it does not know, such as inputs", () => {
    const parsed = parseServerMessage(withScore({ inputs: "2:!" }));
    expect(parsed).toEqual({ type: "room", view: validView() });
    expect(JSON.stringify(parsed)).not.toContain("inputs");
  });

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["a string", "room"],
    ["an array", []],
    ["an unknown type", { type: "cheering" }],
    ["refused without a reason", { type: "refused" }],
    ["refused with a text reason", { type: "refused", reason: 5 }],
    ["room without a view", { type: "room" }],
    ["a view that is not an object", { type: "room", view: 5 }],
  ])("returns null for %s", (_what, value) => {
    expect(parseServerMessage(value)).toBeNull();
  });

  it.each([
    ["a bad code", withView({ code: "ACD" })],
    ["a lowercase code", withView({ code: "acdefg" })],
    ["an unknown phase", withView({ phase: "party" })],
    ["a negative round", withView({ round: -1 })],
    ["a round past the last", withView({ round: 3 })],
    ["a bad hill", withView({ hillId: "" })],
    ["no hill ticked", withView({ hillIds: [] })],
    ["a ticked hill that is no id", withView({ hillIds: [""] })],
    ["a text double cup", withView({ doubleCup: "no" })],
    ["a host that is a number", withView({ hostId: 1 })],
    ["a fractional seed", withView({ seed: 1.5 })],
    ["a non-finite start", withView({ roundStartsAtMs: Number.POSITIVE_INFINITY })],
    ["a text end", withView({ roundEndsAtMs: "soon" })],
    ["a missing now", withView({ nowMs: undefined })],
    ["a text now", withView({ nowMs: "now" })],
    ["a text ended flag", withView({ ended: "no" })],
    ["players that are not a list", withView({ players: {} })],
    ["a player that is not an object", withView({ players: [5] })],
    ["an unknown access", withView({ access: "public" })],
    ["a number as its name", withView({ name: 5 })],
    ["no places", withView({ places: 0 })],
    ["fewer places than a room may have", withView({ places: 1 })],
    ["more places than a room has", withView({ places: 17 })],
    ["fractional places", withView({ places: 2.5 })],
    ["a number as its list id", withView({ listId: 5 })],
    ["a text deadline of the leader", withView({ leaderUntilMs: "soon" })],
    ["a text start of the next round", withView({ nextRoundAtMs: "soon" })],
    ["bans that are not a list", withView({ banned: {} })],
    ["a ban that is not an object", withView({ banned: [5] })],
    ["a ban with an extra field", withView({ banned: [{ id: "p2", name: "Ola", network: "1.2.3.4" }] })],
    ["a ban with an empty id", withView({ banned: [{ id: "", name: "Ola" }] })],
    ["a ban without a name", withView({ banned: [{ id: "p2", name: null }] })],
    ["no chatOn flag", withView({ chatOn: undefined })],
    ["a text chatOn flag", withView({ chatOn: "yes" })],
  ])("returns null for a room view with %s", (_what, value) => {
    expect(parseServerMessage(value)).toBeNull();
  });

  it.each([
    ["an empty id", withPlayer({ id: "" })],
    ["a numeric id", withPlayer({ id: 1 })],
    ["a numeric name", withPlayer({ name: 2 })],
    ["a zero number", withPlayer({ number: 0 })],
    ["a fractional number", withPlayer({ number: 1.5 })],
    ["a text host flag", withPlayer({ host: "yes" })],
    ["a text ready flag", withPlayer({ ready: 1 })],
    ["a text connected flag", withPlayer({ connected: 0 })],
    ["a zero joinsFromRound", withPlayer({ joinsFromRound: 0 })],
    ["a joinsFromRound past the last", withPlayer({ joinsFromRound: 4 })],
    ["an unknown phase", withPlayer({ phase: "landing" })],
    ["scores that are not a list", withPlayer({ scores: {} })],
    ["a wrong number of scores", withPlayer({ scores: [null] })],
    ["a score that is not an object", withPlayer({ scores: [5, null] })],
    ["a score with missing fields", withPlayer({ scores: [{ distanceM: 1 }, null] })],
    ["a score with text points", withPlayer({ scores: [{ distanceM: 1, points: "two", fell: false }, null] })],
    ["non-finite total points", withPlayer({ totalPoints: Number.NaN })],
    ["a zero place", withPlayer({ place: 0 })],
    ["a fractional place", withPlayer({ place: 1.5 })],
    ["a text place", withPlayer({ place: "first" })],
    ["a text own flag", withPlayer({ own: "yes" })],
    ["no silenced flag", withPlayer({ silenced: undefined })],
    ["a text silenced flag", withPlayer({ silenced: "yes" })],
  ])("returns null for a player with %s", (_what, value) => {
    expect(parseServerMessage(value)).toBeNull();
  });

  it("returns null for a score with a missing or wrong known field", () => {
    expect(parseServerMessage(withScore({ distanceM: undefined }))).toBeNull();
    expect(parseServerMessage(withScore({ points: "two" }))).toBeNull();
    expect(parseServerMessage(withScore({ fell: 1 }))).toBeNull();
  });

  it.each([
    ["a chat without its id", { type: "chat", name: "Ala", number: 1, nowMs: 2_000, text: "Hi" }],
    ["a chat with an empty id", { type: "chat", id: "", name: "Ala", number: 1, nowMs: 2_000, text: "Hi" }],
    ["a chat with a number name", { type: "chat", id: "p1", name: 5, number: 1, nowMs: 2_000, text: "Hi" }],
    ["a chat with number zero", { type: "chat", id: "p1", name: "Ala", number: 0, nowMs: 2_000, text: "Hi" }],
    ["a chat with a fractional number", { type: "chat", id: "p1", name: "Ala", number: 1.5, nowMs: 2_000, text: "Hi" }],
    ["a chat with a text time", { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: "now", text: "Hi" }],
    ["a chat with no text", { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 2_000 }],
    ["a chat with a number text", { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 2_000, text: 5 }],
    ["a chat with empty text", { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 2_000, text: "" }],
    [
      "a chat with text too long",
      { type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 2_000, text: "x".repeat(121) },
    ],
    ["an event with an unknown kind", { type: "event", kind: "dance", id: "p1", name: "Ala" }],
    ["an event without a name", { type: "event", kind: "joined", id: "p1" }],
    ["an event with an empty id", { type: "event", kind: "joined", id: "", name: "Ala" }],
    ["an event with a number name", { type: "event", kind: "joined", id: "p1", name: 5 }],
  ])("returns null for %s", (_what, value) => {
    expect(parseServerMessage(value)).toBeNull();
  });

  it("ignores an unknown field on a chat line and an event", () => {
    expect(
      parseServerMessage({ type: "chat", id: "p1", name: "Ala", number: 1, nowMs: 2_000, text: "Hi", x: 1 }),
    ).toEqual({
      type: "chat",
      id: "p1",
      name: "Ala",
      number: 1,
      nowMs: 2_000,
      text: "Hi",
    });
    expect(parseServerMessage({ type: "event", kind: "joined", id: "p1", name: "Ala", x: 1 })).toEqual({
      type: "event",
      kind: "joined",
      id: "p1",
      name: "Ala",
    });
  });
});
