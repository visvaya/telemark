import { afterEach, describe, expect, it, vi } from "vitest";
import { playerKeyFrom, type Send } from "../challenge/challenge-client";
import { answering, failing, silent } from "../test-support/fake-send";
import { fetchRooms, makeRoom, type RoomToMake } from "./room-client";
import type { ListedRoomView } from "./room-list";

const KEY = playerKeyFrom(new Uint8Array(32).fill(7));
const ROOM_TO_MAKE: RoomToMake = {
  hillId: "own-15",
  access: "closed",
  name: "Ski",
  places: 6,
  computerLevel: 3,
  key: KEY,
};
const ROOM: ListedRoomView = {
  id: "a".repeat(32),
  access: "closed",
  name: "Ski",
  hostName: "Ala",
  hillId: "own-15",
  hillCount: 1,
  players: 2,
  places: 6,
  state: "waiting",
};

describe("the requests of a room", () => {
  it("make a room with the player's key in the Authorization header alone", async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const send: Send = (url, init) => {
      sent.push({ url, init });
      return Promise.resolve(Response.json({ code: "ACDEFG", id: "b".repeat(32) }));
    };
    expect(await makeRoom(send, ROOM_TO_MAKE)).toEqual({
      ok: true,
      value: { code: "ACDEFG", id: "b".repeat(32) },
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("/api/rooms");
    const init = sent[0]?.init;
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      Authorization: `Bearer ${KEY}`,
    });
    expect(init?.body).toBe(
      JSON.stringify({ hillId: "own-15", access: "closed", name: "Ski", places: 6, computerLevel: 3 }),
    );
    expect(sent[0]?.url).not.toContain(KEY);
    expect(init?.body).not.toContain(KEY);
  });

  it("read the list without a key", async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const send: Send = (url, init) => {
      sent.push({ url, init });
      return Promise.resolve(Response.json({ rooms: [ROOM] }));
    };
    expect(await fetchRooms(send)).toEqual({ ok: true, value: [ROOM] });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("/api/rooms");
    expect(sent[0]?.init.method).toBe("GET");
    expect(new Headers(sent[0]?.init.headers).has("Authorization")).toBe(false);
  });

  it("pass on the refusals the server names", async () => {
    const make = answering(JSON.stringify({ error: "inRoom" }), 409);
    expect(await makeRoom(make, ROOM_TO_MAKE)).toEqual({ ok: false, error: "inRoom" });
    const list = answering(JSON.stringify({ error: "tooMany" }), 429);
    expect(await fetchRooms(list)).toEqual({ ok: false, error: "tooMany" });
  });
});

describe("an answer the game cannot use", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["a page instead of JSON", "<!doctype html>", 200],
    ["an error the game does not know", JSON.stringify({ error: "teapot" }), 418],
    ["a refusal without a word", "{}", 500],
    ["JSON null", "null", 200],
    ["a JSON list", "[]", 200],
    ["a room without its code", JSON.stringify({ id: "b".repeat(32) }), 200],
    ["a room with a code in small letters", JSON.stringify({ code: "acdefg", id: "b".repeat(32) }), 200],
    ["a room with a code of another alphabet", JSON.stringify({ code: "ABCDEF", id: "b".repeat(32) }), 200],
    ["a room with a code that is no text", JSON.stringify({ code: 7, id: "b".repeat(32) }), 200],
    ["a room with a list id that is no id", JSON.stringify({ code: "ACDEFG", id: "b" }), 200],
    ["a list that is no object", JSON.stringify([]), 200],
    ["a list without rooms", JSON.stringify({}), 200],
    ["a list with a row that is no object", JSON.stringify({ rooms: ["x"] }), 200],
  ])("counts as no network for a room: %s", async (_what, body, status) => {
    expect(await makeRoom(answering(body, status), ROOM_TO_MAKE)).toEqual({ ok: false, error: "offline" });
    expect(await fetchRooms(answering(body, status))).toEqual({ ok: false, error: "offline" });
  });

  const badRows: [string, Record<string, unknown>][] = [
    ["a list id that is no id", { id: "a" }],
    ["access hidden", { access: "hidden" }],
    ["access that is no text", { access: 1 }],
    ["a name that is no text", { name: 1 }],
    ["a host name that is no text", { hostName: 1 }],
    ["a hill id that is empty", { hillId: "" }],
    ["a hill id that is too long", { hillId: "x".repeat(65) }],
    ["no hill at all", { hillCount: 0 }],
    ["players that are no integer", { players: 1.5 }],
    ["players below zero", { players: -1 }],
    ["places below the minimum", { places: 1 }],
    ["places above the maximum", { places: 17 }],
    ["places that are no integer", { places: 2.5 }],
    ["more players than places", { players: 7, places: 6 }],
    ["a state the list does not use", { state: "finished" }],
  ];

  it.each(badRows)("counts as no network for a listed room with %s", async (_what, change) => {
    const send = answering(JSON.stringify({ rooms: [{ ...ROOM, ...change }] }));
    expect(await fetchRooms(send)).toEqual({ ok: false, error: "offline" });
  });

  it.each(Object.keys(ROOM))("counts as no network for a listed room without its %s", async (part) => {
    const row: Record<string, unknown> = { ...ROOM };
    delete row[part];
    const send = answering(JSON.stringify({ rooms: [row] }));
    expect(await fetchRooms(send)).toEqual({ ok: false, error: "offline" });
  });

  it("takes a listed room without a name and host name, where the server allows them", async () => {
    const row = { ...ROOM, name: null, hostName: null, access: "open", state: "playing", players: 0 };
    expect(await fetchRooms(answering(JSON.stringify({ rooms: [row] })))).toEqual({
      ok: true,
      value: [row],
    });
  });

  it("counts as no network when the request fails", async () => {
    expect(await makeRoom(failing, ROOM_TO_MAKE)).toEqual({ ok: false, error: "offline" });
    expect(await fetchRooms(failing)).toEqual({ ok: false, error: "offline" });
  });

  it("gives up after 10 seconds", async () => {
    vi.useFakeTimers();
    let answer: unknown;
    void fetchRooms(silent).then((value) => {
      answer = value;
    });
    await vi.advanceTimersByTimeAsync(9999);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toEqual({ ok: false, error: "offline" });
  });
});
