import { describe, expect, it } from "vitest";

import { chatEvent } from "./room-chat";
import type { RoomState } from "./room";
import { ROOM } from "./room-rules";
import { T0, act, idOf, roomWith } from "./test-support/room-fixtures";

const host = idOf(1);
const second = idOf(2);
const room = roomWith(["Ala", "Ola"]);
const prepared = (text: string): string | null =>
  chatEvent(room, { type: "chat", player: host, text }).chat?.text ?? null;

const UNITS = ["skok 125.5m", "K-120.5m", "3.5pkt", "1.2s", "1.5x", "10.12.2026r.", "v0.49.3b", "m.in. ja"];
const HEART = String.fromCodePoint(0x2764);
const SELECTOR = String.fromCodePoint(0xfe0f);
const JOINER = String.fromCodePoint(0x200d);
const SKIN_TONE = String.fromCodePoint(0x1f3fd);

describe("the text of a chat line", () => {
  it("refuses a text of only invisible characters", () => {
    expect(prepared("\u200B\u200C\u200D\u2060\uFEFF\u202E\u2066\u0000\u034F")).toBeNull();
    expect(() => prepared("\u200B")).not.toThrow();
    for (const text of ["\uFE0F", "\u3164", "\u115F", "\u2800", "\uFE0F\u3164\u115F\u2800"]) {
      expect(prepared(text)).toBeNull();
    }
  });

  it("removes default ignorable characters and U+2800 but keeps emoji selectors and joiners", () => {
    expect(prepared("a\u3164b")).toBe("ab");
    expect(prepared("a\u2800b")).toBe("ab");
    expect(prepared("ku\u3164rwa")).toBe("*****");
    expect(prepared("\u2764\uFE0F")).toBe("\u2764\uFE0F");
    expect(prepared("\u{1F468}\u200D\u{1F469}\u200D\u{1F467}")).toBe("\u{1F468}\u200D\u{1F469}\u200D\u{1F467}");
    expect(prepared("a\u200Db")).toBe("ab");
    expect(prepared("a\uFE0F")).toBe("a");
  });

  it("trims after cutting the line to 120 characters", () => {
    const line = prepared(`${"a".repeat(ROOM.CHAT_MAX_CHARS - 1)} b`);
    expect(line).toBe("a".repeat(ROOM.CHAT_MAX_CHARS - 1));
  });

  it("removes a right-to-left override and other bidirectional characters", () => {
    expect(prepared("abc\u202Edef\u2066ghi\u2069\u200F")).toBe("abcdefghi");
  });

  it("keeps a surrogate pair at the length limit whole", () => {
    const pair = "\u{1F600}";
    const atLimit = `${"a".repeat(ROOM.CHAT_MAX_CHARS - 1)}${pair}`;
    expect(prepared(atLimit)).toBe(atLimit);
    const over = `${"a".repeat(ROOM.CHAT_MAX_CHARS)}${pair}`;
    const cut = prepared(over);
    expect(cut).toBe("a".repeat(ROOM.CHAT_MAX_CHARS));
    expect(Array.from(cut ?? "")).toHaveLength(ROOM.CHAT_MAX_CHARS);
    expect(cut?.isWellFormed()).toBe(true);
  });

  it("makes whitespace single spaces and keeps every script a player may write in", () => {
    expect(prepared("  Привет \t\n 世界\u3000مرحبا  ")).toBe("Привет 世界 مرحبا");
  });

  it("replaces a forbidden word split by a zero-width character", () => {
    expect(prepared("ku\u200Brwa")).toBe("*****");
    expect(prepared("k\u200Cu\u200Drwa")).toBe("*****");
    expect(prepared("hello ku\u200Brwa world")).toBe("hello ***** world");
  });

  it("replaces a forbidden word with asterisks and keeps the line", () => {
    expect(prepared("you fuck!")).toBe("you ****!");
    expect(prepared("Sieg heil")).toBe("*********");
    expect(prepared("k u r w a")).toBe("*********");
    expect(prepared("kurwa")).toBe("*****");
  });

  it("replaces an address without https, and one with it, and an e-mail", () => {
    expect(prepared("see example.com/page now")).toBe("see **************** now");
    expect(prepared("www.example.com")).toBe("***************");
    expect(prepared("https://example.com/a?b=1")).toBe("*************************");
    expect(prepared("write jan.k@example.com today")).toBe("write ***************** today");
    expect(prepared("Ala.Jan is fine")).toBe("******* is fine");
  });

  it("replaces addresses of any script, with underscores, full-width forms, IP addresses and ports", () => {
    expect(prepared("кремль.рф")).toBe("*".repeat(9));
    expect(prepared("allegró.pl")).toBe("*".repeat(10));
    expect(prepared("zażółć.com")).toBe("*".repeat(10));
    expect(prepared("_example.com")).toBe("*".repeat(12));
    expect(prepared("__discord.gg/abc__")).toBe("*".repeat(18));
    expect(prepared("ｅｘａｍｐｌｅ．ｃｏｍ")).toBe("*".repeat(11));
    expect(prepared("1.2.3.4")).toBe("*".repeat(7));
    expect(prepared("1.2.3.4:8080")).toBe("*".repeat(12));
  });

  it("keeps ordinary numbers and punctuation as they are", () => {
    for (const text of ["125.5 m", "3.5", "1.200", "o 12.30", "...", "nie...tak", "np. tak", "v0.49.3", ...UNITS]) {
      expect(prepared(text)).toBe(text);
    }
  });

  it("hides an address followed by a number or a dash, and a coded name", () => {
    expect(prepared("example.com.1")).toBe("***********.1");
    expect(prepared("example.com.-")).toBe("***********.-");
    expect(prepared("example.xn--p1ai")).toBe("*".repeat(16));
    for (const dot of [0x3002, 0xff61].map((code) => String.fromCodePoint(code))) {
      expect(prepared(`example${dot}com`)).toBe("*".repeat(11));
      expect(prepared(`好的${dot}谢谢`)).toBe(`好的${dot}谢谢`);
    }
    expect(prepared("m.in.pl")).toBe("*".repeat(7));
  });

  it("handles long hostile strings without quadratic work", () => {
    // Quadratic cleaning needs over 100 ms for one of these texts, linear cleaning about 1 ms.
    const startedAt = performance.now();
    for (const text of [
      HEART + SELECTOR.repeat(5500),
      HEART + SKIN_TONE.repeat(1900) + SELECTOR.repeat(3000),
      HEART + SKIN_TONE.repeat(2000) + JOINER.repeat(2800),
      "a.".repeat(60),
      "a@".repeat(60),
      "a.a".repeat(40),
      `${"a".repeat(60)}@${"b.".repeat(29)}`,
      ".".repeat(120),
    ]) {
      for (let i = 0; i < 10; i++) expect(prepared(text)).not.toBeNull();
    }
    expect(performance.now() - startedAt).toBeLessThan(1500);
  });

  it("keeps an address at the length limit replaced with the whole line", () => {
    const text = `${"a ".repeat(58)}a.pl`;
    const line = prepared(text) ?? "";
    expect(Array.from(text)).toHaveLength(ROOM.CHAT_MAX_CHARS);
    expect(Array.from(line)).toHaveLength(ROOM.CHAT_MAX_CHARS);
    expect(line.endsWith("****")).toBe(true);
  });
});

/** Both players jump the round that runs. */
const jumps = (state: RoomState): RoomState =>
  [host, second].reduce(
    (now, player) => act(now, { type: "jump", player, round: now.round, inputs: "ok" }, T0 + 10).state,
    state,
  );

const start = (state: RoomState): RoomState =>
  act(state, { type: "start", player: host }, T0 + 10, { newSeed: 7 }).state;

describe("a chat message in a room", () => {
  it("works in every phase and carries the sender's short id and name", () => {
    const lobby = roomWith(["Ala", "Ola"]);
    const round = start(lobby);
    const between = jumps(round);
    const finished = jumps(start(between));
    const states = [lobby, round, between, finished];
    expect(states.map((state) => state.phase)).toEqual(["lobby", "round", "between", "finished"]);
    for (const state of states) {
      const result = chatEvent(state, { type: "chat", player: second, text: "  Hello  " });
      expect(result.refused).toBeNull();
      expect(result.chat).toEqual({ id: "p2", name: "Ola", text: "Hello" });
      expect(result.state).toBe(state);
    }
  });

  it("refuses chat from somebody not connected, when chat is off, when silenced, and when nothing is left", () => {
    let state = roomWith(["Ala", "Ola"]);
    expect(act(state, { type: "chat", player: idOf(9), text: "Hi" }).refused).toBe("notInRoom");
    expect(act(state, { type: "chat", player: second, text: "\u200B" }).refused).toBe("badText");
    const off = act(state, { type: "chatOn", player: host, on: false }, T0 + 1).state;
    expect(act(off, { type: "chat", player: second, text: "Hi" }).refused).toBe("chatOff");
    const silenced = act(state, { type: "silence", player: host, id: "p2" }, T0 + 1).state;
    expect(act(silenced, { type: "chat", player: second, text: "Hi" }).refused).toBe("silenced");
    state = act(state, { type: "disconnect", player: second }, T0 + 1).state;
    expect(act(state, { type: "chat", player: second, text: "Hi" }).refused).toBe("notInRoom");
  });

  it("keeps a silenced player's silence when they come back", () => {
    let state = roomWith(["Ala", "Ola"]);
    state = act(state, { type: "silence", player: host, id: "p2" }, T0 + 1).state;
    state = act(state, { type: "disconnect", player: second }, T0 + 2).state;
    state = act(
      state,
      { type: "hello", player: second, name: "Ola", revision: 1, protocol: ROOM.PROTOCOL },
      T0 + 3,
    ).state;
    expect(act(state, { type: "chat", player: second, text: "Hi" }).refused).toBe("silenced");
  });
});
