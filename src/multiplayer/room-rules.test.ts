import { describe, expect, it } from "vitest";

import { hillChoiceOf } from "../game/hill-choice";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import { ATTEMPT_LEFTOVER_ROWS, ATTEMPT_ROWS, MAX_ATTEMPTS_PER_DAY } from "../server/day-store";
import { RIVAL_PLAYER_LEVELS, rivalJump } from "../hills/hill-players";
import { ROOM, evenBelow, lastJumpStartMs, readPlaces, readRoomCode, roomCode } from "./room-rules";

const FORBIDDEN = new Set(Array.from("0O1IL5S82Z"));

describe("the rules of a room", () => {
  it("names every limit with its unit", () => {
    expect(ROOM.MAX_PLAYERS).toBe(16);
    expect(ROOM.MIN_PLACES).toBe(2);
    expect(ROOM.DEFAULT_PLACES).toBe(8);
    expect(ROOM.CHAT_MAX_CHARS).toBe(120);
    expect(ROOM.CHAT_RATE_LIMIT).toBe(5);
    expect(ROOM.CHAT_RATE_WINDOW_MS).toBe(10_000);
    expect(ROOM.CHAT_HISTORY).toBe(30);
    expect(ROOM.ROUND_COUNT).toBe(2);
    expect(ROOM.ROUND_MS).toBe(90_000);
    expect(ROOM.IDLE_ROOM_MS).toBe(30 * 60_000);
    expect(ROOM.CODE_CHARS).toBe(6);
    expect(ROOM.LOBBY_DISCONNECT_MS).toBe(60_000);
    expect(ROOM.ROUND_DISCONNECT_MS).toBe(15_000);
    expect(ROOM.MAX_SOCKETS).toBe(32);
    expect(ROOM.MAX_CLOSING_SOCKETS).toBe(64);
    expect(ROOM.MAX_ROWS_PER_DAY).toBe(32_000);
    expect(ROOM.MAX_NETWORK_ROWS_PER_DAY).toBe(10_000);
    expect(ROOM.PROTOCOL).toBe(3);
    expect(ROOM.COMPUTER_FIRST_MS).toBe(10_000);
    expect(ROOM.COMPUTER_GAP_MS).toBe(2000);
  });

  it("has an alphabet of capital letters and digits without the confusable ones", () => {
    const alphabet = Array.from(ROOM.CODE_ALPHABET);
    expect(new Set(alphabet).size).toBe(alphabet.length);
    expect(alphabet.every((ch) => /^[A-Z0-9]$/.test(ch))).toBe(true);
    expect(alphabet.filter((ch) => FORBIDDEN.has(ch))).toEqual([]);
  });

  it("draws a code of six characters below the alphabet size", () => {
    const asked: number[] = [];
    const random = (below: number): number => {
      asked.push(below);
      return (below - 1) % below;
    };
    const code = roomCode(random);
    expect(code).toBe("YYYYYY");
    expect(asked).toEqual([25, 25, 25, 25, 25, 25]);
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
    ["ACDEFG", "ACDEFG"],
    ["acdefg", "ACDEFG"],
    [" a c d e f g ", "ACDEFG"],
    ["ac-de-fg", "ACDEFG"],
    ["A-C D-E F-G", "ACDEFG"],
    ["\tACDEFG\n", "ACDEFG"],
  ])("reads %j as %s", (typed, normal) => {
    expect(readRoomCode(typed)).toBe(normal);
  });

  it.each([
    ["nothing", null],
    ["a number", 123456],
    ["an object", { code: "ACDEFG" }],
    ["too short", "ACDEF"],
    ["too long", "ACDEFGH"],
    ["a forbidden zero", "ACD0FG"],
    ["a forbidden letter O", "ACDOFG"],
    ["a forbidden one", "ACD1FG"],
    ["a forbidden letter I", "ACDIFG"],
    ["a forbidden letter L", "ACDLFG"],
    ["a forbidden five", "ACD5FG"],
    ["a forbidden letter S", "ACDSFG"],
    ["a forbidden eight", "ACD8FG"],
    ["a forbidden letter B", "ACDBFG"],
    ["a forbidden two", "ACD2FG"],
    ["a forbidden letter Z", "ACDZFG"],
    ["a punctuation mark", "ACD!FG"],
    ["an underscore", "ACD_FG"],
  ])("reads %s as no code", (_what, typed) => {
    expect(readRoomCode(typed)).toBeNull();
  });
});

describe("the places of a room", () => {
  it("reads two to sixteen places, eight when none is typed", () => {
    expect(readPlaces(undefined)).toBe(ROOM.DEFAULT_PLACES);
    expect(readPlaces(2)).toBe(2);
    expect(readPlaces(16)).toBe(16);
    expect(readPlaces(1)).toBeNull();
    expect(readPlaces(17)).toBeNull();
    expect(readPlaces(2.5)).toBeNull();
    expect(readPlaces("8")).toBeNull();
  });
});

describe("the rows of rooms in a day", () => {
  it("keeps one network's grant below the day's whole allowance", () => {
    expect(ROOM.MAX_NETWORK_ROWS_PER_DAY).toBeLessThan(ROOM.MAX_ROWS_PER_DAY);
    expect(ROOM.MAKE_ROOM_ROWS).toBeLessThan(ROOM.TOP_UP_ROWS);
    expect(ROOM.LOW_ROWS).toBeLessThanOrEqual(ROOM.TOP_UP_ROWS);
    expect(ROOM.LIST_REPORT_AFTER_MS + ROOM.IDLE_ROOM_MS).toBeLessThan(ROOM.LIST_EXPIRE_MS);
  });

  it("holds all attempts of a day, their leftovers and the rooms' allowance and deletion under the host's limit", () => {
    const hostRowsPerDay = 100_000;
    const attemptRows = MAX_ATTEMPTS_PER_DAY * (ATTEMPT_ROWS + ATTEMPT_LEFTOVER_ROWS);
    const deletionRows = Math.floor(ROOM.MAX_ROWS_PER_DAY / ROOM.MAKE_ROOM_ROWS);
    expect(ATTEMPT_ROWS).toBe(7);
    expect(ATTEMPT_LEFTOVER_ROWS).toBe(2);
    expect(attemptRows + ROOM.MAX_ROWS_PER_DAY + deletionRows).toBeLessThan(hostRowsPerDay);
  });
});

describe("evenBelow", () => {
  it("draws again past the last full multiple, so that no value is likelier", () => {
    // 2^32 = 25 * 171798691 + 21, so the last 21 draws would favour 0 to 20.
    const draws = [2 ** 32 - 1, 2 ** 32 - 21, 2 ** 32 - 22];
    expect(evenBelow(() => draws.shift() ?? 0, 25)).toBe(24);
    expect(draws).toEqual([]);
  });

  it("keeps the first draw below that", () => {
    expect(evenBelow(() => 51, 25)).toBe(1);
  });
});

describe("the last moment a room jump may start", () => {
  it("is ROOM.JUMP_ROOM_MS before the end of the round", () => {
    expect(ROOM.JUMP_ROOM_MS).toBe(28_000);
    expect(lastJumpStartMs(1_000_000)).toBe(972_000);
  });

  it("leaves at least 3 seconds of the kept time over a whole bot jump on every own hill at 70 frames a second", () => {
    const tooLong: string[] = [];
    for (const spec of OWN_HILL_SPECS) {
      const hill = hillChoiceOf(spec);
      const jump = rivalJump(hill, 1, RIVAL_PLAYER_LEVELS.good, 1);
      const ms = (jump.frames / ROOM.FRAMES_PER_SECOND) * 1000;
      if (ms > ROOM.JUMP_ROOM_MS - 3000) tooLong.push(`${hill.id}: ${Math.round(ms)} ms`);
    }
    expect(tooLong).toEqual([]);
  });
});
