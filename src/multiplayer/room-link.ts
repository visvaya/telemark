import type { CpuLevelSetting } from "../game/competition";
import type { FlightPhase } from "./room-protocol";
import type { RoomAccess } from "./room-rules";
import {
  keepsWhileClosed,
  reduceRoomConnection,
  serverNowMs as serverNowOf,
  startRoomConnection,
  type RoomCommand,
  type RoomConnectionEvent,
  type RoomConnectionState,
  type RoomEffect,
} from "./room-connection";

/** The handlers of one socket the shell opened; a browser `WebSocket` adapter calls them. */
export interface SocketHandlers {
  onOpen: () => void;
  onMessage: (data: unknown) => void;
  onClose: (code: number) => void;
  onError: () => void;
}

/** One live socket as the shell sees it. */
export interface RoomSocket {
  send: (text: string) => void;
  close: () => void;
}

/** Opens a socket at a path under the game's address; the shell passes the path and the handlers. */
export type OpenSocket = (path: string, handlers: SocketHandlers) => RoomSocket;

/** Sets one timer and returns the function that cancels it; the shell keeps at most one armed. */
export type SetTimer = (afterMs: number, run: () => void) => () => void;

export interface RoomLinkOptions {
  openSocket: OpenSocket;
  setTimer: SetTimer;
  nowMs: () => number;
  random: () => number;
  /** The code or list id to open first. */
  target: string;
  key: string;
  name: string;
  revision: number;
}

/** What the screen reads and the things a player can do. */
export interface RoomLink {
  subscribe: (listener: () => void) => () => void;
  getState: () => RoomConnectionState;
  serverNowMs: (deviceNowMs: number) => number;
  retryNow: () => boolean;
  changeRoom: (target: string) => boolean;
  close: () => void;
  ready: (ready: boolean) => boolean;
  settings: (hillIds: readonly string[], doubleCup: boolean) => boolean;
  start: () => boolean;
  phase: (phase: FlightPhase, round: number) => boolean;
  jump: (round: number, inputs: string) => boolean;
  rematch: () => boolean;
  leave: () => boolean;
  access: (access: RoomAccess) => boolean;
  newCode: () => boolean;
  remove: (id: string) => boolean;
  ban: (id: string, network?: boolean) => boolean;
  unban: (id: string) => boolean;
  chat: (text: string) => boolean;
  chatOn: (on: boolean) => boolean;
  silence: (id: string) => boolean;
  unsilence: (id: string) => boolean;
  handOver: (id: string) => boolean;
  places: (places: number) => boolean;
  computers: (level: CpuLevelSetting | null) => boolean;
}

type EventAt = { nowMs: number; random: number };

interface LiveSocket {
  alive: boolean;
  socket: RoomSocket | null;
}

interface QueuedSocketEvent {
  event: RoomConnectionEvent;
  drop: boolean;
}

interface SocketPort {
  open: (path: string) => void;
  send: (text: string) => void;
  close: () => void;
}

/** Keeps one live socket: opens, sends, closes, and reports its events to `emit`. */
function createSocketPort(
  openSocket: OpenSocket,
  emit: (event: RoomConnectionEvent) => void,
  at: () => EventAt,
): SocketPort {
  let live: LiveSocket | null = null;
  const dispose = (): void => {
    const entry = live;
    if (entry === null) return;
    live = null;
    entry.alive = false;
    const socket = entry.socket;
    entry.socket = null;
    if (socket !== null) {
      try {
        socket.close();
      } catch {}
    }
  };
  const open = (path: string): void => {
    dispose();
    const entry: LiveSocket = { alive: true, socket: null };
    live = entry;
    let opening = true;
    const early: QueuedSocketEvent[] = [];
    const accept = (event: RoomConnectionEvent, drop: boolean): void => {
      if (live !== entry || !entry.alive) return;
      if (opening) {
        early.push({ event, drop });
        return;
      }
      if (drop) dispose();
      emit(event);
    };
    const handlers: SocketHandlers = {
      onOpen: () => accept({ type: "socketOpen", ...at() }, false),
      onMessage: (data) => accept({ type: "socketMessage", data, ...at() }, false),
      onClose: (code) => accept({ type: "socketClosed", code, ...at() }, true),
      onError: () => accept({ type: "socketClosed", code: 1006, ...at() }, true),
    };
    let socket: RoomSocket;
    try {
      socket = openSocket(path, handlers);
    } catch {
      live = null;
      entry.alive = false;
      opening = false;
      emit({ type: "socketClosed", code: 1006, ...at() });
      return;
    }
    if (live !== entry || !entry.alive) {
      try {
        socket.close();
      } catch {}
      return;
    }
    entry.socket = socket;
    opening = false;
    for (const queued of early.splice(0)) accept(queued.event, queued.drop);
  };
  const send = (text: string): void => {
    const socket = live?.socket ?? null;
    if (socket === null) return;
    try {
      socket.send(text);
    } catch {
      dispose();
      emit({ type: "socketClosed", code: 1006, ...at() });
    }
  };
  return { open, send, close: dispose };
}

interface TimerPort {
  arm: (afterMs: number | null) => void;
  dispose: () => void;
}

/** Keeps the one timer armed, ignoring a callback of one that was replaced. */
function createTimerPort(setTimer: SetTimer, ring: () => void): TimerPort {
  let cancel: (() => void) | null = null;
  let token = 0;
  const dispose = (): void => {
    token += 1;
    const stop = cancel;
    cancel = null;
    if (stop !== null) stop();
  };
  const arm = (afterMs: number | null): void => {
    dispose();
    if (afterMs === null) return;
    const mine = token;
    cancel = setTimer(afterMs, () => {
      if (mine !== token) return;
      cancel = null;
      ring();
    });
  };
  return { arm, dispose };
}

interface Runtime {
  subscribe: (listener: () => void) => () => void;
  getState: () => RoomConnectionState;
  serverNowMs: (deviceNowMs: number) => number;
  retryNow: () => boolean;
  changeRoom: (target: string) => boolean;
  close: () => void;
  act: (message: RoomCommand) => boolean;
}

/**
 * Which fields of the connection a screen reads, and so which changes wake it. Every field is marked, so a new one
 * does not compile until it is decided. The clocks of the connection still wake nobody.
 */
const SHOWN: Readonly<Record<keyof RoomConnectionState, boolean>> = {
  phase: true,
  view: true,
  reason: true,
  tryNumber: false,
  unreachable: true,
  chat: true,
  chatRefusal: true,
  refusal: true,
  clockOffsetMs: false,
  pendingJump: true,
  lastPhase: false,
  target: true,
  hello: false,
  socket: true,
  generation: false,
  pingAtMs: false,
  deadAtMs: false,
  unansweredSinceMs: false,
  reconnectAtMs: false,
  outageStartMs: false,
  unopenedFailures: false,
};
const isStateField = (field: string): field is keyof RoomConnectionState => Object.hasOwn(SHOWN, field);
const SHOWN_FIELDS = Object.keys(SHOWN).filter(isStateField);

const isShownChange = (before: RoomConnectionState, after: RoomConnectionState): boolean =>
  SHOWN_FIELDS.some((field) => SHOWN[field] && before[field] !== after[field]);

/** Runs the pure reducer with one live socket, one timer and the store a screen subscribes to. */
function createRuntime(options: RoomLinkOptions): Runtime {
  const listeners = new Set<() => void>();
  const pending: RoomConnectionEvent[] = [];
  let busy = false;
  let closed = false;
  let state: RoomConnectionState;
  const at = (): EventAt => ({ nowMs: options.nowMs(), random: options.random() });

  /** Tells every listener; the first error of one is kept until the waiting events are done. */
  function notify(failure: { error: unknown } | null): { error: unknown } | null {
    let first = failure;
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        first ??= { error };
      }
    }
    return first;
  }

  function dispatch(event: RoomConnectionEvent): void {
    pending.push(event);
    if (!busy) drain();
  }

  const sockets = createSocketPort(options.openSocket, dispatch, at);
  const timers = createTimerPort(options.setTimer, () => dispatch({ type: "timer", ...at() }));

  function apply(effects: readonly RoomEffect[]): void {
    for (const effect of effects) {
      if (effect.type === "open") sockets.open(effect.path);
      else if (effect.type === "send") sockets.send(effect.text);
      else if (effect.type === "close") sockets.close();
      else timers.arm(effect.afterMs);
    }
  }

  function drain(): void {
    busy = true;
    let failure: { error: unknown } | null = null;
    try {
      for (let event = pending.shift(); event !== undefined; event = pending.shift()) {
        const step = reduceRoomConnection(state, event);
        const shown = isShownChange(state, step.state);
        state = step.state;
        // The effects come first: a listener may close the link, change the room or throw.
        apply(step.effects);
        if (shown) failure = notify(failure);
      }
    } finally {
      busy = false;
      if (closed) {
        sockets.close();
        timers.dispose();
      }
    }
    if (failure !== null) throw failure.error;
  }

  const initial = startRoomConnection(
    {
      target: options.target,
      key: options.key,
      name: options.name,
      revision: options.revision,
    },
    options.nowMs(),
  );
  state = initial.state;
  apply(initial.effects);

  return {
    getState: () => state,
    subscribe: (listener) => {
      if (closed) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    serverNowMs: (deviceNowMs) => serverNowOf(state, deviceNowMs),
    retryNow: () => {
      if (closed) return false;
      const waiting = state.phase === "reconnecting" && state.socket === "none" && state.reconnectAtMs !== null;
      const lost = state.phase === "ended" && state.reason === "lost";
      if (!waiting && !lost) return false;
      dispatch({ type: "retry", ...at() });
      return true;
    },
    changeRoom: (target) => {
      if (closed) return false;
      dispatch({ type: "changeRoom", target, ...at() });
      return true;
    },
    close: () => {
      if (closed) return;
      closed = true;
      listeners.clear();
      pending.length = 0;
      // Called from a listener, this waits for the running event; its effects end the socket and the timer.
      dispatch({ type: "close", ...at() });
    },
    act: (message) => {
      if (closed) return false;
      const open = state.phase === "inRoom" && state.socket === "open";
      if (!open && !keepsWhileClosed(state, message)) return false;
      dispatch({ type: "command", message, ...at() });
      return true;
    },
  };
}

/** Creates the shell over the pure reducer: one live socket, one timer, the store for the screen. */
export function createRoomLink(options: RoomLinkOptions): RoomLink {
  const runtime = createRuntime(options);
  return {
    subscribe: (listener) => runtime.subscribe(listener),
    getState: () => runtime.getState(),
    serverNowMs: (deviceNowMs) => runtime.serverNowMs(deviceNowMs),
    retryNow: () => runtime.retryNow(),
    changeRoom: (target) => runtime.changeRoom(target),
    close: () => runtime.close(),
    ready: (ready) => runtime.act({ type: "ready", ready }),
    settings: (hillIds, doubleCup) => runtime.act({ type: "settings", hillIds, doubleCup }),
    start: () => runtime.act({ type: "start" }),
    phase: (phase, round) => runtime.act({ type: "phase", phase, round }),
    jump: (round, inputs) => runtime.act({ type: "jump", round, inputs }),
    rematch: () => runtime.act({ type: "rematch" }),
    leave: () => runtime.act({ type: "leave" }),
    access: (access) => runtime.act({ type: "access", access }),
    newCode: () => runtime.act({ type: "newCode" }),
    remove: (id) => runtime.act({ type: "remove", id }),
    ban: (id, network = true) => runtime.act({ type: "ban", id, network }),
    unban: (id) => runtime.act({ type: "unban", id }),
    chat: (text) => runtime.act({ type: "chat", text }),
    chatOn: (on) => runtime.act({ type: "chatOn", on }),
    silence: (id) => runtime.act({ type: "silence", id }),
    unsilence: (id) => runtime.act({ type: "unsilence", id }),
    handOver: (id) => runtime.act({ type: "handOver", id }),
    places: (places) => runtime.act({ type: "places", places }),
    computers: (level) => runtime.act({ type: "computers", level }),
  };
}
