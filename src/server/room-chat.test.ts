import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { field } from "../game/field";
import { ROOM } from "../multiplayer/room-rules";
import { ROOM_CLOSE_CODES } from "./room-session";
import { installCloudflareGlobals, type FakeWebSocket } from "./test-support/cloudflare-workers";
import { isRecord, listMetaOf } from "./test-support/list-test-fixtures";
import {
  KEY1,
  KEY2,
  T0,
  apiWorld,
  connect,
  hello,
  joinFirst,
  makeRoomByApi,
  meterOf,
  openRoom,
  settleBackground,
  storedRecord,
  testAllowance,
} from "./test-support/room-world";
import { MultiplayerRoom } from "./worker";

const chatOf = (ws: FakeWebSocket) =>
  ws.messages().filter((message) => isRecord(message) && message["type"] === "chat");
const eventsOf = (ws: FakeWebSocket) =>
  ws.messages().filter((message) => isRecord(message) && message["type"] === "event");
const lastOf = (ws: FakeWebSocket): Record<string, unknown> => {
  const value = ws.lastMessage();
  if (!isRecord(value)) throw new TypeError("the message is not an object");
  return value;
};
const say = (room: MultiplayerRoom, ws: FakeWebSocket, text: string, atMs: number): Promise<void> => {
  vi.setSystemTime(atMs);
  return room.webSocketMessage(ws, JSON.stringify({ type: "chat", text }));
};
const command = (room: MultiplayerRoom, ws: FakeWebSocket, message: object, atMs: number): Promise<void> => {
  vi.setSystemTime(atMs);
  return room.webSocketMessage(ws, JSON.stringify(message));
};
/** Sets the rows the room has left to `left`, for the turns that only renew a low room. */
const setRowsLeft = (ctx: Parameters<typeof storedRecord>[0], left: number): void => {
  const state = storedRecord(ctx);
  if (state === null) throw new TypeError("no stored room");
  const meter = state["meter"];
  if (!isRecord(meter)) throw new TypeError("no stored meter");
  const next = { ...state, meter: { ...meter, granted: Number(meter["spent"]) + left } };
  ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(next));
};
const sequence = async <T>(
  items: readonly T[],
  run: (item: T, index: number) => Promise<void>,
  index = 0,
): Promise<void> => {
  if (index >= items.length) return;
  const item = items[index];
  if (item !== undefined) await run(item, index);
  return sequence(items, run, index + 1);
};

async function twoPlayers() {
  const { ctx, room, ws: host } = await joinFirst();
  const guest = await connect(ctx, room, T0 + 10);
  await hello(room, guest, KEY2, "Ola", T0 + 10);
  return { ctx, room, host, guest };
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("chat lines in a room", () => {
  it("sends each line with the sender's short id, name, growing number and server time", async () => {
    const { room, host, guest } = await twoPlayers();
    await say(room, guest, "  Hello   there  ", T0 + 100);
    await say(room, host, "Hi!", T0 + 200);
    const [first] = chatOf(host);
    expect(first).toEqual({
      type: "chat",
      id: "p2",
      name: "Ola",
      number: 1,
      nowMs: T0 + 100,
      text: "Hello there",
    });
    expect(chatOf(guest).map((line) => field(line, "number"))).toEqual([1, 2]);
    expect(chatOf(host).map((line) => field(line, "number"))).toEqual([1, 2]);
    expect(field(chatOf(host)[1], "id")).toBe("p1");
    expect(field(chatOf(host)[1], "name")).toBe("Ala");
  });

  it("refuses the sixth line in ten seconds with chatTooFast and keeps the connection open", async () => {
    const { room, host, guest } = await twoPlayers();
    await sequence(
      Array.from({ length: ROOM.CHAT_RATE_LIMIT }, (_value, i) => i),
      (i) => say(room, guest, `line ${i}`, T0 + 100 + i),
    );
    expect(chatOf(host)).toHaveLength(ROOM.CHAT_RATE_LIMIT);
    await say(room, guest, "too many", T0 + 200);
    expect(lastOf(guest)).toMatchObject({ type: "refused", reason: "chatTooFast" });
    expect(guest.closeCalls).toEqual([]);
    expect(guest.readyState).toBe(guest.OPEN);
    expect(chatOf(host)).toHaveLength(ROOM.CHAT_RATE_LIMIT);
    await say(room, guest, "later", T0 + 100 + ROOM.CHAT_RATE_WINDOW_MS);
    expect(chatOf(host)).toHaveLength(ROOM.CHAT_RATE_LIMIT + 1);
    expect(field(chatOf(host).at(-1), "number")).toBe(ROOM.CHAT_RATE_LIMIT + 1);
    await say(room, guest, "after a long quiet", T0 + 100 + 2 * ROOM.CHAT_RATE_WINDOW_MS);
    expect(chatOf(host)).toHaveLength(ROOM.CHAT_RATE_LIMIT + 2);
  });

  it("replaces forbidden words and addresses, and refuses a text of only invisible characters", async () => {
    const { room, host, guest } = await twoPlayers();
    await say(room, guest, "ku\u200Brwa see example.com", T0 + 100);
    expect(field(chatOf(host)[0], "text")).toBe("***** see ***********");
    await say(room, guest, "\u200B\u202E\uFEFF", T0 + 101);
    expect(lastOf(guest)).toMatchObject({ type: "refused", reason: "badText" });
  });

  it("sends a line to every player in the room and to no other connection", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    const silent = await connect(ctx, room, T0 + 20);
    const replacement = await connect(ctx, room, T0 + 30);
    await hello(room, replacement, KEY2, "Ola", T0 + 30);
    const third = await connect(ctx, room, T0 + 40);
    await hello(room, third, "C".repeat(43), "Ewa", T0 + 40);
    await command(room, host, { type: "remove", id: "p3" }, T0 + 50);
    const fourth = await connect(ctx, room, T0 + 60);
    await hello(room, fourth, "D".repeat(43), "Jan", T0 + 60);
    await command(room, host, { type: "ban", id: "p4" }, T0 + 70);
    await say(room, host, "only for the room", T0 + 100);
    expect(chatOf(host)).toHaveLength(1);
    expect(chatOf(replacement)).toHaveLength(1);
    expect(silent.sent).toEqual([]);
    expect(guest.sent.filter((line) => line.includes("only for the room"))).toEqual([]);
    expect(third.sent.filter((line) => line.includes("only for the room"))).toEqual([]);
    expect(fourth.sent.filter((line) => line.includes("only for the room"))).toEqual([]);
    expect(third.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.removed);
    expect(fourth.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.banned);
  });

  it("keeps the last 30 lines in memory for a player who comes back and drops them when chat goes off", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    await sequence(
      Array.from({ length: ROOM.CHAT_HISTORY + 2 }, (_value, i) => i),
      (i) => say(room, guest, `line ${i}`, T0 + 100 + Math.floor(i / 5) * 10_000 + (i % 5)),
    );
    const late = T0 + 100_000;
    await room.webSocketClose(guest, 1000, "bye");
    const back = await connect(ctx, room, late);
    await hello(room, back, KEY2, "Ola", late);
    const history = chatOf(back);
    expect(history).toHaveLength(ROOM.CHAT_HISTORY);
    expect(field(history[0], "text")).toBe("line 2");
    expect(field(history.at(-1), "text")).toBe("line 31");

    await command(room, host, { type: "chatOn", on: false }, late + 100);
    expect(field(lastOf(back), "view")).toMatchObject({ chatOn: false });
    await room.webSocketClose(back, 1000, "bye");
    const again = await connect(ctx, room, late + 200);
    await hello(room, again, KEY2, "Ola", late + 200);
    expect(chatOf(again)).toEqual([]);
    await say(room, host, "off", late + 300);
    expect(chatOf(host).filter((line) => field(line, "text") === "off")).toEqual([]);
  });

  it("sends the kept lines only to a player who was in the room before hello", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    await say(room, guest, "before you came", T0 + 100);
    await command(room, host, { type: "access", access: "open" }, T0 + 200);
    const late = await connect(ctx, room, T0 + 300);
    await hello(room, late, "C".repeat(43), "Ewa", T0 + 300);
    expect(chatOf(late)).toEqual([]);
    await room.webSocketClose(guest, 1000, "bye");
    const back = await connect(ctx, room, T0 + 400);
    await hello(room, back, KEY2, "Ola", T0 + 400);
    expect(chatOf(back).map((line) => field(line, "text"))).toEqual(["before you came"]);
  });

  it("drops a banned player's lines from the kept lines", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    await say(room, guest, "from the banned", T0 + 100);
    await say(room, host, "from the host", T0 + 200);
    await command(room, host, { type: "ban", id: "p2" }, T0 + 300);
    await room.webSocketClose(host, 1000, "bye");
    const back = await connect(ctx, room, T0 + 400);
    await hello(room, back, KEY1, "Ala", T0 + 400);
    expect(chatOf(back).map((line) => field(line, "text"))).toEqual(["from the host"]);
  });

  it("sends a chat line only once when the room is low on rows", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    setRowsLeft(ctx, ROOM.LOW_ROWS - 1);
    await say(room, guest, "only once", T0 + 100);
    expect(chatOf(host).map((line) => field(line, "text"))).toEqual(["only once"]);
  });

  it("refuses a line after chat was turned off and turns it on again", async () => {
    const { room, host, guest } = await twoPlayers();
    await command(room, host, { type: "chatOn", on: false }, T0 + 100);
    await say(room, guest, "hello", T0 + 200);
    expect(lastOf(guest)).toMatchObject({ type: "refused", reason: "chatOff" });
    expect(chatOf(host)).toEqual([]);
    await command(room, guest, { type: "chatOn", on: true }, T0 + 300);
    expect(lastOf(guest)).toMatchObject({ type: "refused", reason: "notHost" });
    await command(room, host, { type: "chatOn", on: true }, T0 + 400);
    await say(room, guest, "hello", T0 + 500);
    expect(chatOf(host).map((line) => field(line, "text"))).toEqual(["hello"]);
  });

  it("refuses a line from a silenced player who came back", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    await command(room, host, { type: "silence", id: "p2" }, T0 + 100);
    expect(field(lastOf(host), "view")).toMatchObject({
      players: [{ id: "p1" }, { id: "p2", silenced: true }],
    });
    await say(room, guest, "still here", T0 + 200);
    expect(lastOf(guest)).toMatchObject({ type: "refused", reason: "silenced" });
    await room.webSocketClose(guest, 1000, "bye");
    const back = await connect(ctx, room, T0 + 300);
    await hello(room, back, KEY2, "Ola", T0 + 300);
    await say(room, back, "back again", T0 + 400);
    expect(lastOf(back)).toMatchObject({ type: "refused", reason: "silenced" });
    await command(room, host, { type: "unsilence", id: "p2" }, T0 + 500);
    await say(room, back, "free", T0 + 600);
    expect(chatOf(host).map((line) => field(line, "text"))).toEqual(["free"]);
  });
});

describe("chat memory and storage", () => {
  it("writes no row and asks the list to settle nothing for a chat line", async () => {
    const allowance = testAllowance();
    const made = await makeRoomByApi(allowance, T0, { access: "open" });
    const ws = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, ws, KEY1, "Ala", T0 + 10);
    await settleBackground(made.ctx);
    await settleBackground(made.ctx);
    const beforeRows = made.ctx.rowsWritten;
    const beforeListRows = allowance.list.ctx.rowsWritten;
    const beforeAlarm = made.ctx.alarmMs;
    const beforeStored = JSON.stringify(storedRecord(made.ctx));
    const settleSpy = vi.spyOn(allowance.list.remote, "settle");
    await say(made.room, ws, "nothing stored", T0 + 100);
    await settleBackground(made.ctx);
    expect(made.ctx.rowsWritten).toBe(beforeRows);
    expect(allowance.list.ctx.rowsWritten).toBe(beforeListRows);
    expect(made.ctx.alarmMs).toBe(beforeAlarm);
    expect(JSON.stringify(storedRecord(made.ctx))).toBe(beforeStored);
    expect(settleSpy).not.toHaveBeenCalled();
  });

  it("lets chat activity delay the idle end although the row was not written", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    vi.setSystemTime(T0 + 10_001);
    await room.alarm();
    const before = ctx.rowsWritten;
    await say(room, host, "still here", idleEnd - 60_000);
    expect(ctx.rowsWritten).toBe(before);
    expect(ctx.alarmMs).toBe(idleEnd);
    vi.setSystemTime(idleEnd);
    await room.alarm();
    expect(storedRecord(ctx)).toMatchObject({ ended: false });
    expect(ctx.alarmMs).toBe(idleEnd - 60_000 + ROOM.IDLE_ROOM_MS);
    vi.setSystemTime(idleEnd - 60_000 + ROOM.IDLE_ROOM_MS);
    await room.alarm();
    expect(ctx.deleted).toBe(1);
    expect(ctx.alarmMs).toBeNull();
  });

  it("still gives a new code when only chat has kept the room alive after a restart", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const ws = await connect(ctx, room, T0);
    await hello(room, ws, KEY1, "Ala", T0);
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    const before = storedRecord(ctx)?.["code"];
    await say(room, ws, "still here", idleEnd - 60_000);
    const fresh = new MultiplayerRoom(ctx.restart(true), allowance.env);
    await command(fresh, ws, { type: "newCode" }, idleEnd + 1);
    expect(storedRecord(ctx)).toMatchObject({ ended: false });
    expect(storedRecord(ctx)?.["code"]).not.toBe(before);
  });

  it("still makes a hidden room open when only chat has kept it alive after a restart", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const ws = await connect(ctx, room, T0);
    await hello(room, ws, KEY1, "Ala", T0);
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    await say(room, ws, "still here", idleEnd - 60_000);
    const fresh = new MultiplayerRoom(ctx.restart(true), allowance.env);
    await command(fresh, ws, { type: "access", access: "open" }, idleEnd + 1);
    expect(storedRecord(ctx)).toMatchObject({ ended: false, access: "open" });
  });

  it("keeps the room alive when the object lost its memory after chat", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const ws = await connect(ctx, room, T0);
    await hello(room, ws, KEY1, "Ala", T0);
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    await say(room, ws, "in memory", idleEnd - 60_000);
    const fresh = new MultiplayerRoom(ctx.restart(true), allowance.env);
    vi.setSystemTime(idleEnd);
    await fresh.alarm();
    expect(ctx.deleted).toBe(0);
    expect(storedRecord(ctx)).toMatchObject({ ended: false });
    expect(ctx.alarmMs).toBe(idleEnd - 60_000 + ROOM.IDLE_ROOM_MS);
  });

  it("keeps the room alive when the only writer's connection closes after the stored idle time", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    await say(room, guest, "still here", idleEnd - 60_000);
    vi.setSystemTime(idleEnd + 1000);
    guest.close();
    await room.webSocketClose(guest, 1006, "");
    expect(ctx.deleted).toBe(0);
    expect(host.closeCalls).toEqual([]);
    expect(storedRecord(ctx)).toMatchObject({ ended: false, lastActivityMs: idleEnd + 1000 });
  });

  it("keeps the chat time when the writer's new connection replaces the old one", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    await say(room, guest, "still here", idleEnd - 60_000);
    const again = await connect(ctx, room, idleEnd + 1000);
    await hello(room, again, KEY2, "Ola", idleEnd + 1000);
    await say(room, again, "and still", idleEnd + 2000);
    expect(ctx.deleted).toBe(0);
    expect(host.closeCalls).toEqual([]);
    expect(chatOf(host).at(-1)).toMatchObject({ text: "and still" });
  });

  it("keeps the room alive when the only writer is renewed after midnight", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    await say(room, guest, "before midnight", idleEnd - 60_000);
    const state = storedRecord(ctx);
    const meter = state?.["meter"];
    if (state === null || !isRecord(meter)) throw new TypeError("no stored meter");
    const yesterday = { ...state, meter: { ...meter, day: Number(meter["day"]) - 1 } };
    ctx.database.prepare("UPDATE room SET content = ? WHERE id = 1").run(JSON.stringify(yesterday));
    await say(room, guest, "after midnight", idleEnd + 1000);
    expect(guest.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
    await room.webSocketClose(guest, ROOM_CLOSE_CODES.renew, "renew");
    expect(ctx.deleted).toBe(0);
    expect(host.closeCalls).toEqual([]);
    expect(storedRecord(ctx)).toMatchObject({ ended: false });
  });

  it("lets the room end at its stored idle time when the chat writer has gone", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const host = await connect(ctx, room, T0);
    await hello(room, host, KEY1, "Ala", T0);
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    const idleEnd = T0 + ROOM.IDLE_ROOM_MS;
    await say(room, guest, "my time goes with me", T0 + 30_000);
    await room.webSocketClose(guest, 1000, "bye");
    vi.setSystemTime(idleEnd);
    await room.alarm();
    expect(ctx.deleted).toBe(1);
    expect(ctx.alarmMs).toBeNull();
  });

  it("schedules no settle for a chat line after the object lost its memory", async () => {
    const allowance = testAllowance();
    const { ctx, room } = await openRoom(allowance);
    const ws = await connect(ctx, room, T0);
    await hello(room, ws, KEY1, "Ala", T0);
    await settleBackground(ctx);
    await settleBackground(ctx);
    const fresh = new MultiplayerRoom(ctx.restart(true), allowance.env);
    const settleSpy = vi.spyOn(allowance.list.remote, "settle");
    await say(fresh, ws, "no list call", T0 + 100);
    await settleBackground(ctx);
    expect(settleSpy).not.toHaveBeenCalled();
  });

  it("refuses no chat and still works after the object loses its memory", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    await say(room, guest, "before memory loss", T0 + 100);
    const restarted = new MultiplayerRoom(ctx.restart(true), testAllowance().env);
    expect(ctx.getWebSockets()).toHaveLength(2);
    await say(restarted, guest, "after memory loss", T0 + 200);
    expect(chatOf(guest).at(-1)).toMatchObject({ number: 1, text: "after memory loss" });
    expect(chatOf(host).at(-1)).toMatchObject({ number: 1, text: "after memory loss" });
  });

  it("keeps no text of the chat in storage or in the log after an error", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    const secret = "secret-chat-canary-9d7c";
    await say(room, guest, secret, T0 + 100);
    expect(chatOf(host).map((line) => field(line, "text"))).toContain(secret);
    expect(JSON.stringify(storedRecord(ctx))).not.toContain(secret);
    expect(JSON.stringify(guest.deserializeAttachment())).not.toContain(secret);
    const logged: unknown[][] = [];
    const spy = vi.mocked(console.error).mockImplementation((...args: unknown[]) => {
      logged.push(args);
    });
    const realExec = ctx.storage.sql.exec.bind(ctx.storage.sql);
    const failing = vi.spyOn(ctx.storage.sql, "exec").mockImplementation((query, ...params) => {
      if (query.startsWith("SELECT")) throw new Error("selection failed");
      return realExec(query, ...params);
    });
    await say(room, guest, `${secret}-again`, T0 + 200);
    failing.mockRestore();
    expect(spy).toHaveBeenCalled();
    expect(JSON.stringify(logged)).not.toContain(secret);
    expect(JSON.stringify(storedRecord(ctx))).not.toContain(secret);
    spy.mockRestore();
  });
});

describe("the leader's tools and system events", () => {
  it("sends system events as kind, short id and name, with no text", async () => {
    const { ctx, room, ws: host } = await joinFirst();
    expect(eventsOf(host)).toEqual([{ type: "event", kind: "joined", id: "p1", name: "Ala" }]);
    const guest = await connect(ctx, room, T0 + 10);
    await hello(room, guest, KEY2, "Ola", T0 + 10);
    expect(eventsOf(host).at(-1)).toEqual({ type: "event", kind: "joined", id: "p2", name: "Ola" });
    await command(room, host, { type: "handOver", id: "p2" }, T0 + 20);
    expect(eventsOf(guest).at(-1)).toEqual({ type: "event", kind: "host", id: "p2", name: "Ola" });
    await command(room, guest, { type: "remove", id: "p1" }, T0 + 30);
    expect(eventsOf(guest).filter((one) => field(one, "kind") === "removed")).toEqual([
      { type: "event", kind: "removed", id: "p1", name: "Ala" },
    ]);
    const third = await connect(ctx, room, T0 + 40);
    await hello(room, third, "C".repeat(43), "Ewa", T0 + 40);
    await command(room, guest, { type: "ban", id: "p3" }, T0 + 50);
    expect(eventsOf(guest).filter((one) => field(one, "kind") === "banned")).toEqual([
      { type: "event", kind: "banned", id: "p3", name: "Ewa" },
    ]);
    expect(third.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.banned);
    await command(room, guest, { type: "leave" }, T0 + 60);
    expect(eventsOf(guest).filter((one) => field(one, "kind") === "left")).toEqual([]);
  });

  it("sends the host event when the alarm takes the lead from a lost leader or passes it", async () => {
    const taken = await twoPlayers();
    await taken.room.webSocketClose(taken.host, 1000, "bye");
    vi.setSystemTime(T0 + 10 + ROOM.LEADER_TAKEOVER_MS);
    await taken.room.alarm();
    expect(eventsOf(taken.guest).filter((one) => field(one, "kind") === "host")).toEqual([
      { type: "event", kind: "host", id: "p2", name: "Ola" },
    ]);

    const passed = await twoPlayers();
    await command(passed.room, passed.guest, { type: "ready", ready: true }, T0 + 1000);
    vi.setSystemTime(T0 + 1000 + ROOM.LEADER_PASS_MS);
    await passed.room.alarm();
    expect(eventsOf(passed.host).filter((one) => field(one, "kind") === "host")).toEqual([
      { type: "event", kind: "host", id: "p2", name: "Ola" },
    ]);
  });

  it("sends a host event only once when the message leaves the room low on rows", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    setRowsLeft(ctx, ROOM.LOW_ROWS);
    await command(room, host, { type: "handOver", id: "p2" }, T0 + 100);
    expect(eventsOf(guest).filter((one) => field(one, "kind") === "host")).toEqual([
      { type: "event", kind: "host", id: "p2", name: "Ola" },
    ]);
  });

  it("tells the others when a player leaves, and never sends to the one who left", async () => {
    const { room, host, guest } = await twoPlayers();
    await command(room, guest, { type: "leave" }, T0 + 100);
    expect(eventsOf(host).at(-1)).toEqual({ type: "event", kind: "left", id: "p2", name: "Ola" });
    expect(eventsOf(guest).filter((one) => field(one, "kind") === "left")).toEqual([]);
  });

  it("hands over only to a connected player and refuses somebody disconnected", async () => {
    const { ctx, room, host, guest } = await twoPlayers();
    await room.webSocketClose(guest, 1000, "bye");
    const before = storedRecord(ctx);
    const beforeRows = ctx.rowsWritten;
    await command(room, host, { type: "handOver", id: "p2" }, T0 + 100);
    expect(lastOf(host)).toMatchObject({ type: "refused", reason: "notInRoom" });
    expect(storedRecord(ctx)).toEqual(before);
    expect(ctx.rowsWritten).toBe(beforeRows);
  });

  it("changes places in the lobby, never below the players, and the list and meter follow through settle", async () => {
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const made = await makeRoomByApi(allowance, T0, { access: "open", places: 8 });
    const host = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, host, KEY1, "Ala", T0 + 10);
    const guest = await connect(made.ctx, made.room, T0 + 20);
    await hello(made.room, guest, KEY2, "Ola", T0 + 20);
    const third = await connect(made.ctx, made.room, T0 + 25);
    await hello(made.room, third, "C".repeat(43), "Ewa", T0 + 25);
    await settleBackground(made.ctx);
    await settleBackground(made.ctx);
    const before = meterOf(made.ctx).spent;
    await command(made.room, host, { type: "places", places: 3 }, T0 + 30);
    expect(lastOf(host)).toMatchObject({ type: "room", view: { places: 3 } });
    expect(meterOf(made.ctx).spent).toBeGreaterThan(before);
    await settleBackground(made.ctx);
    const rows = listMetaOf(world.list.ctx)["listed"];
    if (!Array.isArray(rows)) throw new TypeError("no listed rows");
    expect(rows.filter(isRecord).find((row) => row["id"] === made.id)).toMatchObject({ places: 3 });
    const beforeBad = storedRecord(made.ctx);
    const beforeRows = made.ctx.rowsWritten;
    await command(made.room, host, { type: "places", places: 2 }, T0 + 40);
    expect(lastOf(host)).toMatchObject({ type: "refused", reason: "badPlaces" });
    expect(storedRecord(made.ctx)).toEqual(beforeBad);
    expect(made.ctx.rowsWritten).toBe(beforeRows);
  });

  it("hands over and updates the leader name in the list", async () => {
    const allowance = testAllowance();
    const world = apiWorld(allowance);
    const made = await makeRoomByApi(allowance, T0, { access: "open" });
    const host = await connect(made.ctx, made.room, T0 + 10);
    await hello(made.room, host, KEY1, "Ala", T0 + 10);
    const guest = await connect(made.ctx, made.room, T0 + 20);
    await hello(made.room, guest, KEY2, "Ola", T0 + 20);
    await settleBackground(made.ctx);
    await settleBackground(made.ctx);
    await command(made.room, host, { type: "handOver", id: "p2" }, T0 + 30);
    expect(lastOf(host)).toMatchObject({ type: "room", view: { hostId: "p2" } });
    await settleBackground(made.ctx);
    const rows = listMetaOf(world.list.ctx)["listed"];
    if (!Array.isArray(rows)) throw new TypeError("no listed rows");
    expect(rows.filter(isRecord).find((row) => row["id"] === made.id)).toMatchObject({ hostName: "Ola" });
  });

  it("counts chatOn, silence and places as lobby changes of one connection", async () => {
    const kinds = [
      (i: number) => ({ type: "chatOn", on: i % 2 === 1 }),
      (i: number) => ({ type: i % 2 === 0 ? "silence" : "unsilence", id: "p2" }),
      (i: number) => ({ type: "places", places: i % 2 === 0 ? 7 : 8 }),
    ];
    await sequence(kinds, async (messageOf) => {
      const { room, host } = await twoPlayers();
      const times = [
        ...Array.from({ length: 15 }, (_value, i) => T0 + 100 + i),
        ...Array.from({ length: 15 }, (_value, i) => T0 + 10_115 + i),
      ];
      await sequence(times, (at, i) => command(room, host, messageOf(i), at));
      expect(host.closeCalls).toEqual([]);
      await command(room, host, messageOf(30), T0 + 10_200);
      expect(host.closeCalls.at(-1)?.code).toBe(ROOM_CLOSE_CODES.renew);
      expect(host.closeCalls.at(-1)?.reason).toBe("renew");
    });
  });
});
