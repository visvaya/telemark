import { describe, expect, it } from "vitest";
import { ROOM } from "./room-rules";
import { viewOf } from "./test-support/room-views";
import { createRoomLink, type RoomSocket, type SocketHandlers } from "./room-link";

const KEY = "A".repeat(43);

const roundMessage = (seed: number, nowMs: number): string =>
  JSON.stringify({
    type: "room",
    view: viewOf({
      phase: "round",
      round: 1,
      seed,
      roundStartsAtMs: 0,
      roundEndsAtMs: ROOM.ROUND_MS,
      nowMs,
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
          scores: [null, null],
          totalPoints: 0,
          place: null,
          cupPoints: 0,
          cupPlace: null,
          lastCupPoints: 0,
          own: true,
          silenced: false,
        },
      ],
    }),
  });

interface Timers {
  readonly pending: Map<number, () => void>;
  readonly runs: (() => void)[];
  readonly setTimer: (afterMs: number, run: () => void) => () => void;
  readonly nowMs: () => number;
  readonly random: () => number;
  readonly tick: (ms: number) => void;
}

function manualTimers(): Timers {
  const pending = new Map<number, () => void>();
  const runs: (() => void)[] = [];
  let next = 1;
  let clock = 0;
  return {
    pending,
    runs,
    nowMs: () => clock,
    random: () => 0,
    tick: (ms) => {
      clock += ms;
    },
    setTimer: (_afterMs, run) => {
      const id = next++;
      pending.set(id, run);
      runs.push(run);
      return () => {
        pending.delete(id);
      };
    },
  };
}

const hello = (text: string): unknown => JSON.parse(text) as unknown;

/** A link whose sockets the test plays, the first one opening. */
const linkWithSockets = () => {
  const timers = manualTimers();
  const sockets: { path: string; handlers: SocketHandlers; closes: number }[] = [];
  const link = createRoomLink({
    openSocket: (path, handlers) => {
      const socket = { path, handlers, closes: 0 };
      sockets.push(socket);
      return {
        send: () => undefined,
        close: () => {
          socket.closes += 1;
        },
      };
    },
    setTimer: timers.setTimer,
    nowMs: timers.nowMs,
    random: timers.random,
    target: "ACDEFG",
    key: KEY,
    name: "Ala",
    revision: 1,
  });
  return { timers, sockets, link };
};

describe("the shell around the reducer", () => {
  it("notifies subscribers, gives the same state when nothing changed and stops after close", () => {
    const timers = manualTimers();
    const captured: { handlers: SocketHandlers | null } = { handlers: null };
    const handlers = (): SocketHandlers => {
      const found = captured.handlers;
      if (found === null) throw new TypeError("no socket was opened");
      return found;
    };
    const sent: string[] = [];
    const link = createRoomLink({
      openSocket: (_path, opened) => {
        captured.handlers = opened;
        return { send: (text) => sent.push(text), close: () => undefined };
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    let calls = 0;
    const unsubscribe = link.subscribe(() => {
      calls += 1;
    });
    handlers().onOpen();
    expect(calls).toBe(1);
    expect(hello(sent[0] ?? "")).toEqual({
      type: "hello",
      key: KEY,
      name: "Ala",
      revision: 1,
      protocol: ROOM.PROTOCOL,
    });
    const opened = link.getState();
    handlers().onOpen();
    expect(link.getState()).toBe(opened);
    handlers().onMessage("pong");
    expect(calls).toBe(1);

    unsubscribe();
    handlers().onClose(1006);
    expect(calls).toBe(1);
    expect(link.getState().phase).toBe("reconnecting");
    expect(timers.pending.size).toBe(1);

    link.close();
    link.close();
    const ended = link.getState();
    expect(ended.phase).toBe("ended");
    expect(ended.reason).toBe("closed");
    expect(timers.pending.size).toBe(0);
    expect(link.subscribe(() => undefined)()).toBeUndefined();
    expect(link.getState()).toBe(ended);
    expect(link.retryNow()).toBe(false);
    expect(link.changeRoom("GHJKMN")).toBe(false);
    expect(link.ready(true)).toBe(false);
    expect(link.leave()).toBe(false);
    expect(link.serverNowMs(100)).toBe(100);
    handlers().onOpen();
    expect(link.getState()).toBe(ended);
  });

  it("notifies for a refusal and for the same refusal again, but not for a ping", () => {
    const { sockets, link } = linkWithSockets();
    let calls = 0;
    link.subscribe(() => {
      calls += 1;
    });
    sockets[0]?.handlers.onOpen();
    sockets[0]?.handlers.onMessage(JSON.stringify({ type: "room", view: viewOf() }));
    expect(link.getState().phase).toBe("inRoom");
    const viewCalls = calls;
    sockets[0]?.handlers.onMessage(JSON.stringify({ type: "refused", reason: "tooOften" }));
    expect(calls).toBe(viewCalls + 1);
    sockets[0]?.handlers.onMessage(JSON.stringify({ type: "refused", reason: "tooOften" }));
    expect(calls).toBe(viewCalls + 2);
    sockets[0]?.handlers.onMessage("pong");
    expect(calls).toBe(viewCalls + 2);
  });

  it("keeps a jump or a phase given while reconnecting and sends it once after the next view of the round", () => {
    const timers = manualTimers();
    const sockets: { handlers: SocketHandlers; sent: string[] }[] = [];
    const link = createRoomLink({
      openSocket: (_path, handlers) => {
        const socket = { handlers, sent: [] as string[] };
        sockets.push(socket);
        return { send: (text) => socket.sent.push(text), close: () => undefined };
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    sockets[0]?.handlers.onOpen();
    sockets[0]?.handlers.onMessage(roundMessage(7, 0));
    sockets[0]?.handlers.onClose(1006);
    expect(link.getState().phase).toBe("reconnecting");
    const before = sockets[0]?.sent.length ?? 0;
    expect(link.jump(1, "2:one")).toBe(true);
    expect(link.phase("flying", 1)).toBe(true);
    expect(link.ready(true)).toBe(false);
    expect(sockets[0]?.sent.length).toBe(before);

    timers.tick(500);
    const timersToRun = [...timers.pending.values()];
    timers.pending.clear();
    for (const run of timersToRun) run();
    expect(sockets).toHaveLength(2);
    sockets[1]?.handlers.onOpen();
    const sentBeforeView = sockets[1]?.sent.length ?? 0;
    sockets[1]?.handlers.onMessage(roundMessage(7, 600));
    const sent = sockets[1]?.sent.slice(sentBeforeView) ?? [];
    expect(sent.map((text) => JSON.parse(text) as unknown)).toEqual([
      { type: "phase", phase: "flying", round: 1 },
      { type: "jump", round: 1, inputs: "2:one" },
    ]);
    const sentAfterJoin = sockets[1]?.sent.length ?? 0;
    sockets[1]?.handlers.onMessage(roundMessage(7, 610));
    expect(sockets[1]?.sent.length).toBe(sentAfterJoin);
  });

  it("notifies for a jump held while the connection is down, which the table shows", () => {
    const { sockets, link } = linkWithSockets();
    sockets[0]?.handlers.onOpen();
    sockets[0]?.handlers.onMessage(roundMessage(7, 0));
    sockets[0]?.handlers.onClose(1006);
    let calls = 0;
    link.subscribe(() => {
      calls += 1;
    });
    expect(link.jump(1, "2:one")).toBe(true);
    expect(calls).toBe(1);
  });

  it("accepts no jump or phase while reconnecting when the view is not of a round of that number", () => {
    const { sockets, link } = linkWithSockets();
    sockets[0]?.handlers.onOpen();
    sockets[0]?.handlers.onMessage(JSON.stringify({ type: "room", view: viewOf() }));
    sockets[0]?.handlers.onClose(1006);
    expect(link.jump(1, "2:one")).toBe(false);
    expect(link.phase("flying", 1)).toBe(false);
  });

  it("waits only half a second after a first socket that fails at once", () => {
    const waits: number[] = [];
    createRoomLink({
      openSocket: () => {
        throw new Error("no sockets here");
      },
      setTimer: (afterMs) => {
        waits.push(afterMs);
        return () => undefined;
      },
      nowMs: () => 0,
      random: () => 0,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    expect(waits.at(-1)).toBe(500);
  });

  it("closes for good when a listener closes it in the middle of an event", () => {
    const { timers, sockets, link } = linkWithSockets();
    link.subscribe(() => link.close());
    sockets[0]?.handlers.onOpen();
    sockets[0]?.handlers.onClose(1006);
    expect(link.getState()).toMatchObject({ phase: "ended", reason: "closed", socket: "none" });
    expect(timers.pending.size).toBe(0);
    for (const run of timers.runs) run();
    expect(sockets).toHaveLength(1);
  });

  it("keeps one socket and one timer when a listener changes the room or throws", () => {
    const { timers, sockets, link } = linkWithSockets();
    let changed = false;
    const unsubscribe = link.subscribe(() => {
      if (changed) return;
      changed = true;
      link.changeRoom("GHJKMN");
    });
    sockets[0]?.handlers.onClose(1006);
    expect(sockets.map((socket) => socket.path)).toEqual(["/api/rooms/ACDEFG", "/api/rooms/GHJKMN"]);
    expect(link.getState()).toMatchObject({ phase: "connecting", target: "GHJKMN" });
    expect(timers.pending.size).toBe(1);
    unsubscribe();
    link.subscribe(() => {
      throw new Error("a broken screen");
    });
    expect(() => sockets[1]?.handlers.onClose(1006)).toThrow("a broken screen");
    expect(link.getState().phase).toBe("reconnecting");
    expect(timers.pending.size).toBe(1);
  });

  it("ends when a listener closes it and then throws", () => {
    const { timers, sockets, link } = linkWithSockets();
    link.subscribe(() => {
      link.close();
      throw new Error("a broken screen");
    });
    expect(() => sockets[0]?.handlers.onClose(1006)).toThrow("a broken screen");
    expect(link.getState()).toMatchObject({ phase: "ended", reason: "closed" });
    expect(timers.pending.size).toBe(0);
  });

  it("takes callbacks that arrive while openSocket is still running", () => {
    const timers = manualTimers();
    const sent: string[] = [];
    let closes = 0;
    const link = createRoomLink({
      openSocket: (_path, handlers) => {
        handlers.onOpen();
        return {
          send: (text) => sent.push(text),
          close: () => {
            closes += 1;
          },
        };
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    expect(sent).toHaveLength(1);
    expect(hello(sent[0] ?? "")).toMatchObject({ type: "hello" });
    link.close();
    expect(closes).toBe(1);
    expect(timers.pending.size).toBe(0);
  });

  it("takes an error raised while openSocket is still running and closes the socket it returns", () => {
    const timers = manualTimers();
    let closes = 0;
    const link = createRoomLink({
      openSocket: (_path, handlers) => {
        handlers.onError();
        return {
          send: () => undefined,
          close: () => {
            closes += 1;
          },
        };
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    expect(link.getState().phase).toBe("reconnecting");
    expect(link.getState().tryNumber).toBe(1);
    expect(closes).toBe(1);
    expect(timers.pending.size).toBe(1);
  });

  it("counts failed tries that throw, opens again when the timer rings and marks unreachable after two", () => {
    const timers = manualTimers();
    let attempts = 0;
    const link = createRoomLink({
      openSocket: () => {
        attempts += 1;
        throw new Error("the socket could not be opened");
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    expect(attempts).toBe(1);
    expect(link.getState().phase).toBe("reconnecting");
    expect(link.getState().tryNumber).toBe(1);
    expect(link.getState().unreachable).toBe(false);
    const run = [...timers.pending.values()][0];
    timers.pending.clear();
    timers.tick(500);
    run?.();
    expect(attempts).toBe(2);
    expect(link.getState().phase).toBe("reconnecting");
    expect(link.getState().tryNumber).toBe(2);
    expect(link.getState().unreachable).toBe(true);
  });

  it("treats a socket whose send throws as lost and reconnects", () => {
    const timers = manualTimers();
    const captured: { handlers: SocketHandlers | null } = { handlers: null };
    const handlers = (): SocketHandlers => {
      const found = captured.handlers;
      if (found === null) throw new TypeError("no socket was opened");
      return found;
    };
    let closes = 0;
    const link = createRoomLink({
      openSocket: (_path, opened) => {
        captured.handlers = opened;
        return {
          send: () => {
            throw new Error("the socket broke");
          },
          close: () => {
            closes += 1;
          },
        };
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    handlers().onOpen();
    expect(closes).toBe(1);
    expect(link.getState().phase).toBe("reconnecting");
    expect(link.getState().tryNumber).toBe(1);
    expect(timers.pending.size).toBe(1);
  });

  it("ignores a timer that was replaced before it rang", () => {
    const timers = manualTimers();
    const captured: { handlers: SocketHandlers | null } = { handlers: null };
    const handlers = (): SocketHandlers => {
      const found = captured.handlers;
      if (found === null) throw new TypeError("no socket was opened");
      return found;
    };
    const link = createRoomLink({
      openSocket: (_path, opened) => {
        captured.handlers = opened;
        return { send: () => undefined, close: () => undefined };
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    handlers().onOpen();
    const old = timers.runs.at(-1);
    link.close();
    const state = link.getState();
    old?.();
    expect(link.getState()).toBe(state);
    expect(timers.pending.size).toBe(0);
  });

  it("lets retryNow open at once while waiting and changeRoom replace the socket", () => {
    const timers = manualTimers();
    const sockets: RoomSocket[] = [];
    const paths: string[] = [];
    const captured: { handlers: SocketHandlers | null } = { handlers: null };
    const handlers = (): SocketHandlers => {
      const found = captured.handlers;
      if (found === null) throw new TypeError("no socket was opened");
      return found;
    };
    const link = createRoomLink({
      openSocket: (path, opened) => {
        paths.push(path);
        captured.handlers = opened;
        const socket: RoomSocket = {
          send: () => undefined,
          close: () => {
            const index = sockets.indexOf(socket);
            if (index >= 0) sockets.splice(index, 1);
          },
        };
        sockets.push(socket);
        if (paths.length === 2) opened.onOpen();
        return socket;
      },
      setTimer: timers.setTimer,
      nowMs: timers.nowMs,
      random: timers.random,
      target: "ACDEFG",
      key: KEY,
      name: "Ala",
      revision: 1,
    });
    handlers().onOpen();
    handlers().onClose(4007);
    expect(link.getState().phase).toBe("reconnecting");
    expect(link.retryNow()).toBe(true);
    expect(paths).toEqual(["/api/rooms/ACDEFG", "/api/rooms/ACDEFG"]);
    expect(link.getState().socket).toBe("open");
    expect(link.changeRoom("GHJKMN")).toBe(true);
    expect(paths).toEqual(["/api/rooms/ACDEFG", "/api/rooms/ACDEFG", "/api/rooms/GHJKMN"]);
    expect(sockets).toHaveLength(1);
    expect(link.getState().phase).toBe("connecting");
    expect(link.getState().target).toBe("GHJKMN");
    link.close();
    expect(sockets).toHaveLength(0);
  });
});
