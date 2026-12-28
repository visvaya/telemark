import { describe, expect, it } from "vitest";

import { ROOM, readRoomCode, roomCode } from "./room-rules";

const FORBIDDEN = new Set(Array.from("0O1IL5S82Z"));

describe("the rules of a room", () => {
  it("names every limit with its unit", () => {
    expect(ROOM.MAX_PLAYERS).toBe(8);
    expect(ROOM.ROUND_COUNT).toBe(2);
    expect(ROOM.ROUND_MS).toBe(90_000);
    expect(ROOM.IDLE_ROOM_MS).toBe(30 * 60_000);
    expect(ROOM.CODE_CHARS).toBe(5);
    expect(ROOM.LOBBY_DISCONNECT_MS).toBe(60_000);
    expect(ROOM.ROUND_DISCONNECT_MS).toBe(15_000);
    expect(ROOM.PROTOCOL).toBe(1);
  });

  it("has an alphabet of capital letters and digits without the confusable ones", () => {
    const alphabet = Array.from(ROOM.CODE_ALPHABET);
    expect(new Set(alphabet).size).toBe(alphabet.length);
    expect(alphabet.every((ch) => /^[A-Z0-9]$/.test(ch))).toBe(true);
    expect(alphabet.filter((ch) => FORBIDDEN.has(ch))).toEqual([]);
  });

  it("draws a code of five characters below the alphabet size", () => {
    const asked: number[] = [];
    const random = (below: number): number => {
      asked.push(below);
      return (below - 1) % below;
    };
    const code = roomCode(random);
    expect(code).toBe("YYYYY");
    expect(asked).toEqual([25, 25, 25, 25, 25]);
  });

  it("draws only characters of the alphabet", () => {
    let state = 7;
    const random = (below: number): number => {
      state = (state * 1103515245 + 12345) % 0x80000000;
      return state % below;
    };
    for (let i = 0; i < 100; i++) {
      const code = roomCode(random);
      expect(code).toHaveLength(ROOM.CODE_CHARS);
      expect(Array.from(code).every((ch) => ROOM.CODE_ALPHABET.includes(ch))).toBe(true);
    }
  });

  it.each([
    ["ACDEF", "ACDEF"],
    ["acdef", "ACDEF"],
    [" a c d e f ", "ACDEF"],
    ["ac-de-f", "ACDEF"],
    ["A-C D-E F", "ACDEF"],
    ["\tACDEF\n", "ACDEF"],
  ])("reads %j as %s", (typed, normal) => {
    expect(readRoomCode(typed)).toBe(normal);
  });

  it.each([
    ["nothing", null],
    ["a number", 12345],
    ["an object", { code: "ABCDE" }],
    ["too short", "ACDE"],
    ["too long", "ACDEFG"],
    ["a forbidden zero", "ACD0F"],
    ["a forbidden letter O", "ACDOF"],
    ["a forbidden one", "ACD1F"],
    ["a forbidden letter I", "ACDIF"],
    ["a forbidden letter L", "ACDLF"],
    ["a forbidden five", "ACD5F"],
    ["a forbidden letter S", "ACDSF"],
    ["a forbidden eight", "ACD8F"],
    ["a forbidden letter B", "ACDBF"],
    ["a forbidden two", "ACD2F"],
    ["a forbidden letter Z", "ACDZF"],
    ["a punctuation mark", "ACD!F"],
    ["an underscore", "ACD_F"],
  ])("reads %s as no code", (_what, typed) => {
    expect(readRoomCode(typed)).toBeNull();
  });
});
