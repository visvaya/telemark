import { createElement, StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountOnFakeDom } from "./test-support/views";
import { useRoomLink, type RoomLinkStart } from "./use-room-link";

const START: RoomLinkStart = { target: "ACDEFG", key: "A".repeat(43), name: "Ala" };

function Screen() {
  useRoomLink(START);
  return null;
}

interface FakeSocket {
  readonly url: string;
  closed: boolean;
  readonly addEventListener: () => void;
  readonly send: () => void;
  readonly close: () => void;
}

const opened: FakeSocket[] = [];

function FakeWebSocket(url: string): FakeSocket {
  const socket: FakeSocket = {
    url,
    closed: false,
    addEventListener: () => undefined,
    send: () => undefined,
    close: () => {
      socket.closed = true;
    },
  };
  opened.push(socket);
  return socket;
}

beforeEach(() => {
  opened.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the room link hook", () => {
  it("opens one socket when mounted under strict mode", async () => {
    vi.stubGlobal("WebSocket", FakeWebSocket);
    vi.stubGlobal("location", { protocol: "http:", host: "game.test" });
    const screen = await mountOnFakeDom(createElement(StrictMode, null, createElement(Screen)));
    expect(opened).toHaveLength(1);
    expect(opened[0]?.url).toBe("ws://game.test/api/rooms/ACDEFG");
    await screen.unmount();
  });
});
