import { describe, expect, it } from "vitest";
import type { PendingJump } from "./room-connection";
import { parseClientMessage, type RoomPlayerView, type RoomView } from "./room-protocol";
import { ROOM } from "./room-rules";
import { createRoomLink, type RoomLink, type SocketHandlers } from "./room-link";

const KEY = "A".repeat(43);
const TARGET = "ACDEFG";

function generator(seed: number): (below: number) => number {
  let state = seed >>> 0;
  return (below: number): number => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return (state >>> 8) % below;
  };
}

const pick = <T>(rand: (below: number) => number, items: readonly T[]): T => {
  const item = items[rand(items.length)];
  if (item === undefined) throw new Error("picked from an empty list");
  return item;
};

const playerOf = (id: string, name: string, own: boolean, scores: RoomPlayerView["scores"]): RoomPlayerView => ({
  id,
  name,
  number: 1,
  host: own,
  ready: false,
  connected: true,
  joinsFromRound: 1,
  phase: null,
  scores,
  totalPoints: 0,
  place: null,
  cupPoints: 0,
  cupPlace: null,
  lastCupPoints: 0,
  own,
  silenced: false,
});

const jumped = { distanceM: 100, points: 50, fell: false };

function randomView(rand: (below: number) => number, clock: number, pending: PendingJump | null): RoomView {
  const usePending = pending !== null;
  const accept = usePending;
  const phase = usePending ? "round" : pick(rand, ["round", "round", "round", "lobby", "between", "finished"] as const);
  const round = usePending
    ? pending.round
    : phase === "round"
      ? 1 + rand(ROOM.ROUND_COUNT)
      : rand(ROOM.ROUND_COUNT + 1);
  const seed = usePending ? pending.seed : phase === "round" ? 1 + rand(1000) : null;
  const scores: RoomPlayerView["scores"] = [
    pending !== null && accept && pending.round === 1 ? jumped : null,
    pending !== null && accept && pending.round === 2 ? jumped : null,
  ];
  const code = pick(rand, ["ACDEFG", "GHJKMN", "PQRSTU"]);
  return {
    code,
    access: pick(rand, ["hidden", "closed", "open"] as const),
    name: rand(2) === 0 ? null : "Room",
    places: ROOM.MIN_PLACES + rand(ROOM.MAX_PLAYERS - ROOM.MIN_PLACES + 1),
    chatOn: rand(2) === 0,
    listId: rand(2) === 0 ? null : "a".repeat(32),
    phase,
    round,
    hillIds: ["own-15"],
    doubleCup: false,
    hillId: "own-15",
    hostId: rand(2) === 0 ? "p1" : null,
    leaderUntilMs: rand(2) === 0 ? null : clock + 1000,
    nextRoundAtMs: phase === "between" && rand(2) === 0 ? clock + 60_000 : null,
    banned: [],
    seed,
    roundStartsAtMs: phase === "round" ? clock : null,
    roundEndsAtMs: phase === "round" ? clock + ROOM.ROUND_MS : null,
    nowMs: clock - rand(500),
    ended: rand(10) === 0,
    players: [
      playerOf("p1", "Ala", true, scores),
      ...(rand(2) === 0 ? [playerOf("p2", "Ola", false, [null, null])] : []),
    ],
    computerLevel: null,
    computers: [],
  };
}

const CLOSE_CODES = [
  4001,
  4002,
  4003,
  4004,
  4005,
  4006,
  4007,
  4008,
  4009,
  4010,
  4011,
  4012,
  1000,
  1001,
  1006,
  1011,
  null,
] as const;
const REFUSALS = [
  "notFound",
  "full",
  "banned",
  "badName",
  "otherRevision",
  "chatTooFast",
  "silenced",
  "chatOff",
  "badText",
  "notHost",
  "teapot",
] as const;

const jumpKey = (round: number, seedOfRound: number, inputs: string): string => `${round}:${seedOfRound}:${inputs}`;

interface FakeSocket {
  readonly path: string;
  readonly handlers: SocketHandlers;
  readonly sent: string[];
  opened: boolean;
  viewSeen: boolean;
  disposed: boolean;
}

function history(seed: number): number {
  const rand = generator(seed);
  let clock = 0;
  let current: FakeSocket | null = null;
  let activeTimer: { id: number; at: number; run: () => void } | null = null;
  let timerId = 0;
  let jumpId = 0;
  let acceptedCount = 0;
  const acceptedJumps = new Set<string>();
  const linkRef: { current: RoomLink | null } = { current: null };

  const fail = (message: string): never => {
    throw new Error(`seed ${seed}: ${message}`);
  };
  // The link takes an error of its socket for a lost connection, so what the socket sees wrong is kept and told later.
  const violations: string[] = [];
  const violate = (message: string): void => {
    violations.push(message);
  };
  const linkOf = (): RoomLink => {
    const found = linkRef.current;
    if (found === null) throw new Error("the link is not ready");
    return found;
  };
  const currentSocket = (): FakeSocket | null => current;

  const check = (run: () => void): void => {
    const link = linkOf();
    const before = link.getState();
    const beforeJson = JSON.stringify(before);
    run();
    const after = link.getState();
    if (violations[0] !== undefined) fail(violations[0]);
    if (link.getState() !== after) fail("getState returned another object without a change");
    if (JSON.stringify(after) === beforeJson && after !== before) fail("state was replaced although nothing changed");
    if (after.phase === "ended" && activeTimer !== null) fail("a timer is left after an end");
  };

  const link = createRoomLink({
    nowMs: () => clock,
    random: () => rand(1_000_000) / 1_000_000,
    setTimer: (afterMs, run) => {
      const id = ++timerId;
      activeTimer = { id, at: clock + afterMs, run };
      return () => {
        if (activeTimer?.id === id) activeTimer = null;
      };
    },
    openSocket: (path, handlers) => {
      if (current !== null && !current.disposed) violate(`two sockets at once: ${path}`);
      const socket: FakeSocket = {
        path,
        handlers,
        sent: [],
        opened: false,
        viewSeen: false,
        disposed: false,
      };
      current = socket;
      const send = (text: string): void => {
        if (socket.disposed) violate(`send on a disposed socket: ${text}`);
        socket.sent.push(text);
        if (socket.sent.length === 1) {
          const value: unknown = JSON.parse(text);
          const hello = parseClientMessage(value);
          if (
            hello?.type !== "hello" ||
            hello.key !== KEY ||
            hello.name !== "Ala" ||
            hello.revision !== 1 ||
            hello.protocol !== ROOM.PROTOCOL
          )
            violate(`the first message was not hello: ${text}`);
        } else if (!socket.viewSeen) {
          violate(`a message was sent before the first room view: ${text}`);
        }
        if (text === "ping") return;
        const value: unknown = JSON.parse(text);
        const message = parseClientMessage(value);
        if (message === null) {
          violate(`not a client message: ${text}`);
          return;
        }
        if (message.type !== "jump") return;
        const state = linkOf().getState();
        const pending = state.pendingJump;
        const seedOfRound = pending?.round === message.round ? pending.seed : (state.view?.seed ?? -1);
        if (acceptedJumps.has(jumpKey(message.round, seedOfRound, message.inputs)))
          violate(`an accepted jump was sent again: ${message.round}:${seedOfRound}:${message.inputs}`);
      };
      return {
        send,
        close: () => {
          socket.disposed = true;
          if (current === socket) current = null;
        },
      };
    },
    target: TARGET,
    key: KEY,
    name: "Ala",
    revision: 1,
  });
  linkRef.current = link;

  const advance = (delta: number): void => {
    const target = clock + delta;
    let guard = 0;
    while (activeTimer !== null && activeTimer.at <= target && guard < 60) {
      guard += 1;
      const timer = activeTimer;
      activeTimer = null;
      clock = timer.at;
      check(() => {
        timer.run();
      });
    }
    clock = target;
  };

  const deliver = (data: string): void => {
    const socket = currentSocket();
    if (socket === null) return;
    check(() => {
      socket.handlers.onMessage(data);
    });
  };

  const deliverView = (view: RoomView): void => {
    const socket = currentSocket();
    if (socket === null) return;
    const pending = link.getState().pendingJump;
    if (
      pending !== null &&
      view.phase === "round" &&
      view.round === pending.round &&
      view.seed === pending.seed &&
      view.players.some((player) => player.own && (player.scores[pending.round - 1] ?? null) !== null)
    ) {
      acceptedJumps.add(jumpKey(pending.round, pending.seed, pending.inputs));
      acceptedCount += 1;
    }
    check(() => {
      socket.viewSeen = true;
      socket.handlers.onMessage(JSON.stringify({ type: "room", view }));
    });
  };

  const randomCommand = (): void => {
    const state = link.getState();
    const kind = rand(20);
    if (kind === 0) link.ready(rand(2) === 0);
    else if (kind === 1) link.settings(["own-15"], false);
    else if (kind === 2) link.start();
    else if (kind === 3) link.phase(pick(rand, ["gate", "flying"] as const), 1 + rand(ROOM.ROUND_COUNT));
    else if (kind === 4) link.jump(state.view?.round === 2 ? 2 : 1, `2:${++jumpId}`);
    else if (kind === 5) link.rematch();
    else if (kind === 6) link.access(pick(rand, ["hidden", "closed", "open"] as const));
    else if (kind === 7) link.newCode();
    else if (kind === 8) link.remove("p2");
    else if (kind === 9) link.ban("p2", rand(2) === 0);
    else if (kind === 10) link.unban("p2");
    else if (kind === 11) link.chat("Hi");
    else if (kind === 12) link.chatOn(rand(2) === 0);
    else if (kind === 13) link.silence("p2");
    else if (kind === 14) link.unsilence("p2");
    else if (kind === 15) link.handOver("p2");
    else if (kind === 16) link.places(2 + rand(15));
    else if (kind === 17) link.retryNow();
    else if (kind === 18 && state.phase === "ended") link.changeRoom(pick(rand, ["GHJKMN", "PQRSTU"]));
    else if (kind === 19 && rand(8) === 0) link.leave();
  };

  const first = currentSocket();
  if (first !== null) {
    check(() => {
      first.opened = true;
      first.handlers.onOpen();
    });
    const openingView = randomView(rand, clock, null);
    check(() => {
      first.viewSeen = true;
      first.handlers.onMessage(JSON.stringify({ type: "room", view: openingView }));
    });
  }
  for (let step = 0; step < 150; step++) {
    const roll = rand(10);
    if (roll <= 2) {
      advance(rand(4) === 0 ? rand(40_000) : rand(6_000));
      continue;
    }
    if (link.getState().phase === "inRoom" && rand(2) === 0) {
      randomCommand();
      continue;
    }
    if (roll <= 5) {
      randomCommand();
      continue;
    }
    const socket = currentSocket();
    if (socket === null) {
      if (rand(3) === 0) check(() => link.retryNow());
      else advance(rand(2000));
      continue;
    }
    if (!socket.opened) {
      const choice = rand(3);
      if (choice === 0) {
        check(() => {
          socket.opened = true;
          socket.handlers.onOpen();
        });
      } else if (choice === 1) {
        const code = pick(rand, CLOSE_CODES);
        check(() => {
          socket.handlers.onClose(code ?? 1006);
        });
      } else {
        check(() => {
          socket.handlers.onError();
        });
      }
      continue;
    }
    const eventRoll = rand(9);
    if (eventRoll === 0 || (link.getState().pendingJump !== null && rand(2) === 0)) {
      deliverView(randomView(rand, clock, link.getState().pendingJump));
    } else if (eventRoll === 1) {
      const own = rand(2) === 0;
      const line = {
        type: "chat",
        id: own ? "p1" : "p2",
        name: own ? "Ala" : "Ola",
        number: 1 + rand(20),
        nowMs: clock - rand(100),
        text: "Hi",
      };
      deliver(JSON.stringify(line));
    } else if (eventRoll === 2) {
      deliver(
        JSON.stringify({
          type: "event",
          kind: pick(rand, ["joined", "left", "removed", "banned", "host"] as const),
          id: "p2",
          name: "Ola",
        }),
      );
    } else if (eventRoll === 3) {
      deliver(JSON.stringify({ type: "refused", reason: pick(rand, REFUSALS) }));
    } else if (eventRoll === 4) {
      deliver(pick(rand, ["pong", "not json", JSON.stringify({ type: "mystery" }), '{"type":"room"}']));
    } else if (eventRoll === 5) {
      const code = pick(rand, CLOSE_CODES);
      check(() => {
        socket.handlers.onClose(code ?? 1006);
      });
    } else if (eventRoll === 6) {
      check(() => {
        socket.handlers.onError();
      });
    } else if (eventRoll === 7) {
      check(() => {
        socket.handlers.onOpen();
      });
    } else {
      advance(rand(3000));
    }
  }

  check(() => {
    link.close();
  });
  const finalState = link.getState();
  if (finalState.phase !== "ended") fail("close did not end the connection");
  if (finalState.reason !== "closed") fail(`close ended with ${String(finalState.reason)}`);
  const timerAtClose = (): typeof activeTimer => activeTimer;
  if (timerAtClose() !== null) fail("a timer is left after close");
  if (currentSocket() !== null) fail("a socket is left after close");
  if (link.getState() !== finalState) fail("getState changed without an event");
  return acceptedCount;
}

describe("random histories of a room connection", () => {
  it("keep one socket, no message before hello or the first view, no timer after an end, an accepted jump unsent again and a stable state", () => {
    let accepted = 0;
    for (let seed = 1; seed <= 12; seed++) {
      accepted += history(seed);
    }
    expect(accepted).toBeGreaterThan(0);
  });
});
