import { describe, expect, it } from "vitest";
import { createRoomLink, type RoomSocket, type SocketHandlers } from "../../multiplayer/room-link";
import type { RoomView } from "../../multiplayer/room-protocol";
import { createLinkSlot } from "./link-slot";
import { playerOf, viewOf } from "./test-support/views";

const KEY = "A".repeat(43);

function fakeSocket(): {
  sockets: { path: string; handlers: SocketHandlers; sent: string[]; closes: number }[];
  openSocket: (path: string, handlers: SocketHandlers) => RoomSocket;
} {
  const sockets: { path: string; handlers: SocketHandlers; sent: string[]; closes: number }[] = [];
  return {
    sockets,
    openSocket: (path, handlers) => {
      const entry = { path, handlers, sent: [] as string[], closes: 0 };
      sockets.push(entry);
      return {
        send: (text) => entry.sent.push(text),
        close: () => {
          entry.closes += 1;
        },
      };
    },
  };
}

function linkFrom(socket: ReturnType<typeof fakeSocket>) {
  return createRoomLink({
    openSocket: socket.openSocket,
    setTimer: () => () => undefined,
    nowMs: () => 0,
    random: () => 0,
    target: "ACDEFG",
    key: KEY,
    name: "Ala",
    revision: 1,
  });
}

describe("the slot that owns a room link", () => {
  it("opens one socket when React strict mode mounts, cleans up and mounts again", () => {
    const socket = fakeSocket();
    const closes: string[] = [];
    const waiting: (() => void)[] = [];
    const slot = createLinkSlot<string>(
      (link) => closes.push(link),
      (run) => waiting.push(run),
    );
    let created = 0;
    const create = () => {
      created += 1;
      linkFrom(socket);
      return `link-${created}`;
    };
    const first = slot.acquire("room", create);
    slot.release("room");
    const second = slot.acquire("room", create);
    expect(second).toBe(first);
    expect(created).toBe(1);
    expect(socket.sockets).toHaveLength(1);
    expect(closes).toEqual([]);
    // A real leave runs the deferred close.
    slot.release("room");
    for (const run of waiting.splice(0)) run();
    expect(closes).toEqual(["link-1"]);
  });

  it("closes the old link and makes a new one for another room at once", () => {
    const slot = createLinkSlot<string>(
      (link) => closed.push(link),
      () => undefined,
    );
    const closed: string[] = [];
    const first = slot.acquire("one", () => "a");
    const second = slot.acquire("two", () => "b");
    expect([first, second]).toEqual(["a", "b"]);
    expect(closed).toEqual(["a"]);
    slot.discard();
    expect(closed).toEqual(["a", "b"]);
  });
});

describe("leaving a room", () => {
  it("ignores a view arriving after the leave and sends leave only once", () => {
    const socket = fakeSocket();
    const link = linkFrom(socket);
    const handlers = socket.sockets[0]?.handlers;
    expect(handlers).toBeDefined();
    if (handlers === undefined) return;
    handlers.onOpen();
    const opening = viewOf({ players: [playerOf({ id: "me", own: true, host: true })] });
    handlers.onMessage(JSON.stringify({ type: "room", view: opening }));
    expect(link.getState().phase).toBe("inRoom");
    expect(link.leave()).toBe(true);
    expect(link.getState()).toMatchObject({ phase: "ended", reason: "left" });
    const leftCount = socket.sockets[0]?.sent.filter((text) => text.includes('"leave"')).length ?? 0;
    expect(leftCount).toBe(1);
    const before = link.getState();
    const later: RoomView = { ...opening, code: "JHKLMN", nowMs: 9999 };
    handlers.onMessage(JSON.stringify({ type: "room", view: later }));
    expect(link.getState()).toBe(before);
    expect(link.leave()).toBe(false);
    expect(socket.sockets[0]?.sent.filter((text) => text.includes('"leave"'))).toHaveLength(1);
  });
});
