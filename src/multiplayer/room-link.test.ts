import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { pilotJump } from "../challenge/test-support/pilot-jump";
import { field } from "../game/field";
import {
  installCloudflareGlobals,
  withUpgradeResponse,
  type FakeWebSocket,
} from "../server/test-support/cloudflare-workers";
import { HILL, KEY1, T0, makeRoomByApi, storedRecord, testAllowance } from "../server/test-support/room-world";
import { ROOM_NETWORK_HEADER } from "../server/room-api";
import { encodeInputs } from "../storage/input-codec";
import { createRoomLink, type OpenSocket, type RoomLink, type RoomSocket, type SetTimer } from "./room-link";
import { ROOM } from "./room-rules";

interface FakeServer {
  readonly socket: FakeWebSocket;
  deliveredSent: number;
  deliveredClose: number;
}

interface ClientEntry extends RoomSocket {
  readonly handlers: Parameters<OpenSocket>[1];
  server: FakeServer | null;
  disposed: boolean;
  dropNext: boolean;
  readonly pump: () => void;
}

/** A link wired to a real room object, with deterministic time, timers and draws. */
function wire(made: Awaited<ReturnType<typeof makeRoomByApi>>) {
  let clock = T0;
  vi.setSystemTime(clock);
  let chain = Promise.resolve();
  const clientSent: string[] = [];
  let liveEntry: ClientEntry | null = null;
  const entries: ClientEntry[] = [];
  const timers = new Map<number, { at: number; run: () => void }>();
  let nextTimer = 1;

  const idle = (): Promise<void> => {
    const last = chain;
    return last.then(() => (last === chain ? undefined : idle()));
  };
  const track = (task: () => Promise<void>): void => {
    chain = chain.then(task);
  };

  const openSocket: OpenSocket = (path, handlers) => {
    if (liveEntry !== null) throw new Error("two client sockets at once");
    const entry: ClientEntry = {
      handlers,
      server: null,
      disposed: false,
      dropNext: false,
      pump: () => {
        const gone = (): boolean => entry.disposed;
        if (gone() || entry.server === null) return;
        const server = entry.server;
        const sent = server.socket.sent.slice(server.deliveredSent);
        server.deliveredSent = server.socket.sent.length;
        for (const text of sent) {
          if (gone()) return;
          entry.handlers.onMessage(text);
        }
        if (gone()) return;
        const closes = server.socket.closeCalls.slice(server.deliveredClose);
        if (closes.length === 0) return;
        server.deliveredClose = server.socket.closeCalls.length;
        const last = closes.at(-1);
        if (last === undefined) return;
        entry.disposed = true;
        if (liveEntry === entry) liveEntry = null;
        entry.handlers.onClose(last.code);
      },
      send: (text) => {
        clientSent.push(text);
        if (entry.dropNext) {
          entry.dropNext = false;
          track(async () => {
            const server = entry.server;
            if (server === null) return;
            await made.room.webSocketClose(server.socket, 1006, "dropped");
            entry.disposed = true;
            if (liveEntry === entry) liveEntry = null;
            entry.handlers.onClose(1006);
          });
          return;
        }
        track(async () => {
          const server = entry.server;
          if (server === null) return;
          if (text === "ping") {
            entry.handlers.onMessage("pong");
            return;
          }
          vi.setSystemTime(clock);
          await made.room.webSocketMessage(server.socket, text);
          entry.pump();
        });
      },
      close: () => {
        if (entry.disposed) return;
        entry.disposed = true;
        if (liveEntry === entry) liveEntry = null;
        track(async () => {
          const server = entry.server;
          if (server === null) return;
          if (made.ctx.getWebSockets().includes(server.socket)) {
            await made.room.webSocketClose(server.socket, 1000, "closed");
          }
        });
      },
    };
    liveEntry = entry;
    entries.push(entry);
    track(async () => {
      vi.setSystemTime(clock);
      const before = new Set(made.ctx.sockets);
      const response = await withUpgradeResponse(() =>
        made.room.fetch(
          new Request(`https://game.example${path}`, {
            headers: { Upgrade: "websocket", [ROOM_NETWORK_HEADER]: "203.0.113.1" },
          }),
        ),
      );
      if (entry.disposed) return;
      if (response.status !== 101) {
        entry.disposed = true;
        if (liveEntry === entry) liveEntry = null;
        handlers.onError();
        return;
      }
      const accepted = made.ctx.sockets.find((socket) => !before.has(socket));
      if (accepted === undefined) throw new Error("the room accepted no socket");
      entry.server = { socket: accepted, deliveredSent: 0, deliveredClose: 0 };
      handlers.onOpen();
      entry.pump();
    });
    return entry;
  };

  const setTimer: SetTimer = (afterMs, run) => {
    const id = nextTimer++;
    timers.set(id, { at: clock + afterMs, run });
    return () => {
      timers.delete(id);
    };
  };

  const link: RoomLink = createRoomLink({
    openSocket,
    setTimer,
    nowMs: () => clock,
    random: () => 0,
    target: made.code,
    key: KEY1,
    name: "Ala",
    revision: CHALLENGE_REVISION,
  });

  const advance = async (ms: number): Promise<void> => {
    const target = clock + ms;
    const step = async (guard: number): Promise<void> => {
      if (guard >= 1000) return;
      await idle();
      let nextId: number | null = null;
      let nextAt = Infinity;
      for (const [id, timer] of timers) {
        if (timer.at <= target && timer.at < nextAt) {
          nextId = id;
          nextAt = timer.at;
        }
      }
      if (nextId === null) return;
      const timer = timers.get(nextId);
      timers.delete(nextId);
      if (timer === undefined) return;
      clock = timer.at;
      vi.setSystemTime(clock);
      timer.run();
      await idle();
      return step(guard + 1);
    };
    await step(0);
    clock = target;
    vi.setSystemTime(clock);
    await idle();
  };

  const flush = async (): Promise<void> => {
    for (const entry of entries) {
      if (!entry.disposed) entry.pump();
    }
    await idle();
  };

  const firstPlayerJumps = (): unknown => {
    const players = storedRecord(made.ctx)?.["players"];
    if (!Array.isArray(players)) throw new TypeError("no stored players");
    const items: unknown[] = players;
    return field(items[0], "jumps");
  };

  return {
    link,
    entries,
    timers,
    clientSent,
    advance,
    flush,
    idle,
    firstPlayerJumps,
    dropNextSend: () => {
      if (liveEntry === null) throw new Error("no live client socket");
      liveEntry.dropNext = true;
    },
    dropConnection: async () => {
      const entry = liveEntry;
      const server = entry?.server ?? null;
      if (entry === null || server === null) throw new Error("no live client socket");
      entry.disposed = true;
      liveEntry = null;
      await made.room.webSocketClose(server.socket, 1006, "dropped");
      entry.handlers.onClose(1006);
    },
  };
}

beforeEach(() => {
  installCloudflareGlobals();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  vi.useRealTimers();
});

/** A room with its first round started and the clock advanced to the moment of a pilot jump. */
async function wiredRound() {
  const made = await makeRoomByApi(testAllowance(), T0, { access: "closed", hillId: HILL });
  const wired = wire(made);
  await wired.idle();
  if (!wired.link.start()) throw new TypeError("the round did not start");
  await wired.idle();
  const round = wired.link.getState().view;
  if (round?.seed === null || round?.seed === undefined || round.roundStartsAtMs === null) {
    throw new TypeError("the round did not start");
  }
  const jump = pilotJump(HILL, round.seed, 1);
  const inputs = encodeInputs(jump.inputs);
  const frameMs = (jump.logic.frame / ROOM.FRAMES_PER_SECOND) * 1000;
  await wired.advance(Math.max(0, round.roundStartsAtMs + frameMs + 1 - T0));
  return { wired, seed: round.seed, inputs, frameMs };
}

describe("a room link over the real room object", () => {
  it("joins, sends chat, keeps a chat refusal until the next accepted line and closes cleanly", async () => {
    const made = await makeRoomByApi(testAllowance(), T0, { access: "closed", hillId: HILL });
    const wired = wire(made);
    await wired.idle();
    const state = wired.link.getState();
    expect(state.phase).toBe("inRoom");
    expect(state.view).toMatchObject({ code: made.code, hillId: HILL });
    expect(state.view?.players).toMatchObject([{ name: "Ala", own: true, host: true }]);
    expect(wired.link.serverNowMs(T0 + 5000)).toBe(T0 + 5000);

    expect(wired.link.chat("Cześć")).toBe(true);
    await wired.idle();
    expect(wired.link.getState().chat.at(-1)).toMatchObject({
      type: "chat",
      name: "Ala",
      text: "Cześć",
    });

    expect(wired.link.chat("   ")).toBe(true);
    await wired.idle();
    expect(wired.link.getState().chatRefusal).toBe("badText");
    expect(wired.link.chat("Hi")).toBe(true);
    await wired.idle();
    expect(wired.link.getState().chatRefusal).toBeNull();
    expect(wired.link.getState().chat.at(-1)).toMatchObject({ type: "chat", text: "Hi" });

    wired.link.close();
    await wired.idle();
    expect(wired.link.getState().phase).toBe("ended");
    expect(wired.link.getState().reason).toBe("closed");
    expect(wired.link.getState().chat).toEqual([]);
    expect(wired.timers.size).toBe(0);
    expect(wired.entries.every((entry) => entry.disposed)).toBe(true);
  });

  it("keeps a jump sent on a socket that drops in a round, sends it after the return and sees it accepted", async () => {
    const { wired, seed, inputs } = await wiredRound();

    wired.dropNextSend();
    expect(wired.link.jump(1, inputs)).toBe(true);
    await wired.idle();
    const dropped = wired.link.getState();
    expect(dropped.phase).toBe("reconnecting");
    expect(dropped.tryNumber).toBe(1);
    expect(dropped.pendingJump).toMatchObject({ round: 1, seed, inputs });
    expect(wired.firstPlayerJumps()).toEqual([null, null]);

    await wired.advance(500);
    const returned = wired.link.getState();
    expect(returned.phase).toBe("inRoom");
    expect(returned.pendingJump).toBeNull();
    expect(returned.view?.players[0]?.scores[0]).not.toBeNull();
    const jumps = wired.firstPlayerJumps();
    if (!Array.isArray(jumps)) throw new TypeError("no stored jumps");
    const items: unknown[] = jumps;
    expect(items[0]).not.toBeNull();
  });

  it("keeps a jump made while the connection is lost and sends exactly one after the return before the end", async () => {
    const { wired, inputs } = await wiredRound();

    await wired.dropConnection();
    expect(wired.link.getState().phase).toBe("reconnecting");
    expect(wired.link.jump(1, inputs)).toBe(true);
    expect(wired.clientSent.filter((text) => text.includes('"type":"jump"'))).toEqual([]);

    await wired.advance(500);
    const returned = wired.link.getState();
    expect(returned.phase).toBe("inRoom");
    expect(returned.pendingJump).toBeNull();
    expect(returned.view?.players[0]?.scores[0]).not.toBeNull();
    expect(wired.clientSent.filter((text) => text.includes('"type":"jump"'))).toHaveLength(1);
    const jumps = wired.firstPlayerJumps();
    if (!Array.isArray(jumps)) throw new TypeError("no stored jumps");
    expect(jumps[0]).not.toBeNull();
  });

  it("drops a jump made while the connection is lost when the return is after the end of the round", async () => {
    const { wired, inputs, frameMs } = await wiredRound();

    await wired.advance(ROOM.ROUND_MS - frameMs - 100);
    await wired.dropConnection();
    expect(wired.link.jump(1, inputs)).toBe(true);
    await wired.advance(500);
    const returned = wired.link.getState();
    expect(returned.phase).toBe("inRoom");
    expect(returned.pendingJump).toBeNull();
    expect(wired.clientSent.filter((text) => text.includes('"type":"jump"'))).toEqual([]);
    const jumps = wired.firstPlayerJumps();
    if (!Array.isArray(jumps)) throw new TypeError("no stored jumps");
    expect(jumps[0]).toBeNull();
  });

  it("ends with the room's reason when the room ends and leaves no timer or socket", async () => {
    const made = await makeRoomByApi(testAllowance(), T0, { access: "closed", hillId: HILL });
    const wired = wire(made);
    await wired.idle();
    vi.setSystemTime(T0 + ROOM.IDLE_ROOM_MS + 1);
    await made.room.alarm();
    await wired.flush();
    const state = wired.link.getState();
    expect(state.phase).toBe("ended");
    expect(state.reason).toBe("ended");
    expect(state.view?.ended).toBe(true);
    expect(wired.timers.size).toBe(0);
    expect(wired.entries.every((entry) => entry.disposed)).toBe(true);
  });
});
