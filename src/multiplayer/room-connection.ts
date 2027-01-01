import {
  parseServerMessage,
  type ChatLineMessage,
  type ClientMessage,
  type FlightPhase,
  type HelloMessage,
  type NoticeMessage,
  type RoomRefusal,
  type RoomView,
  type ServerMessage,
} from "./room-protocol";
import { ROOM } from "./room-rules";
import { roundOnHill } from "./room-schedule";

/** The states a screen tells apart: connecting, in the room, reconnecting with the try's number, ended with why. */
export type ConnectionPhase = "connecting" | "inRoom" | "reconnecting" | "ended";

/** Why a chat line was refused; kept until the player's next accepted line. */
export type ChatRefusal = Extract<RoomRefusal, "chatTooFast" | "silenced" | "chatOff" | "badText">;

/** Why the connection ended for good, or was given up after five minutes of reconnecting. */
export type EndReason =
  | RoomRefusal
  | "replaced"
  | "refused"
  | "lobby"
  | "tooLarge"
  | "badMessage"
  | "tooMany"
  | "lost"
  | "left"
  | "closed";

/** A jump sent on a socket that may die before a view shows it; sent again after the next view of the same round. */
export interface PendingJump {
  readonly round: number;
  readonly seed: number;
  readonly inputs: string;
  readonly sentOnGeneration: number;
}

/** The last flight phase the player sent, sent again after a reconnect in the same round of the same contest. */
export interface LastPhase {
  readonly phase: FlightPhase;
  readonly round: number;
  readonly seed: number;
  readonly sentOnGeneration: number;
}

/** Everything the connection knows, as one immutable value for a screen's store. */
export interface RoomConnectionState {
  readonly phase: ConnectionPhase;
  /** The latest view the room sent; kept while reconnecting and after the end. */
  readonly view: RoomView | null;
  readonly reason: EndReason | null;
  /** The number of the reconnecting try; 0 while in the room and after the end. */
  readonly tryNumber: number;
  /** True after two tries in a row whose socket never opened. */
  readonly unreachable: boolean;
  /** The last lines and events of this visit, in order, at most 100. */
  readonly chat: readonly (ChatLineMessage | NoticeMessage)[];
  readonly chatRefusal: ChatRefusal | null;
  /** The last refusal in the room other than chat and phase, a new object each time; kept until the next request. */
  readonly refusal: { readonly reason: RoomRefusal } | null;
  /** The device's clock minus the server's, the smallest seen on the current socket. */
  readonly clockOffsetMs: number;
  readonly pendingJump: PendingJump | null;
  readonly lastPhase: LastPhase | null;
  readonly target: string;
  readonly hello: HelloMessage;
  readonly socket: "none" | "opening" | "open";
  readonly generation: number;
  readonly pingAtMs: number | null;
  /** When an opening socket counts as failed, or an open one that stays silent as dead. */
  readonly deadAtMs: number | null;
  /** When the first ping or hello without an answer yet was sent. */
  readonly unansweredSinceMs: number | null;
  readonly reconnectAtMs: number | null;
  readonly outageStartMs: number | null;
  readonly unopenedFailures: number;
}

/** What a new connection needs: where to go, and the hello it sends on every socket. */
export interface ConnectionStart {
  readonly target: string;
  readonly key: string;
  readonly name: string;
  readonly revision: number;
}

/** Anything but hello, which the connection sends itself. */
export type RoomCommand = Exclude<ClientMessage, HelloMessage>;

interface EventAt {
  readonly nowMs: number;
  readonly random: number;
}

/** Every change of the reducer: the time and a random number come with it. */
export type RoomConnectionEvent = EventAt &
  (
    | { readonly type: "socketOpen" }
    | { readonly type: "socketMessage"; readonly data: unknown }
    | { readonly type: "socketClosed"; readonly code: number | null }
    | { readonly type: "timer" }
    | { readonly type: "retry" }
    | { readonly type: "command"; readonly message: RoomCommand }
    | { readonly type: "changeRoom"; readonly target: string }
    | { readonly type: "close" }
  );

/** What the shell has to do: open a socket, send text, close the socket or arm the one timer. */
export type RoomEffect =
  | { readonly type: "open"; readonly path: string }
  | { readonly type: "send"; readonly text: string }
  | { readonly type: "close" }
  | { readonly type: "timer"; readonly afterMs: number | null };

export interface RoomStep {
  readonly state: RoomConnectionState;
  readonly effects: readonly RoomEffect[];
}

export const PING_INTERVAL_MS = 10_000;
export const DEAD_TIMEOUT_MS = 25_000;
/** How long a socket may take to open before the try counts as failed. */
export const OPEN_TIMEOUT_MS = 15_000;
export const MAX_RECONNECT_MS = 5 * 60_000;
export const CHAT_KEEP = 100;

export const PING_TEXT = "ping";
const RETRY_JITTER_RATIO = 0.25;

/** The server's close codes, as `src/server/room-session.ts` sends them. */
export const CLOSE = {
  replaced: 4001,
  tooLarge: 4003,
  tooMany: 4004,
  badMessage: 4005,
  refused: 4006,
  ended: 4008,
  lobby: 4009,
  renew: 4010,
  removed: 4011,
  banned: 4012,
} as const;

const END_ON_CLOSE: Readonly<Record<number, EndReason>> = {
  [CLOSE.replaced]: "replaced",
  [CLOSE.tooLarge]: "tooLarge",
  [CLOSE.tooMany]: "tooMany",
  [CLOSE.badMessage]: "badMessage",
  [CLOSE.refused]: "refused",
  [CLOSE.ended]: "ended",
  [CLOSE.lobby]: "lobby",
  [CLOSE.removed]: "removed",
  [CLOSE.banned]: "banned",
};

const roomPath = (target: string): string => `/api/rooms/${encodeURIComponent(target)}`;
const openEffect = (target: string): RoomEffect => ({ type: "open", path: roomPath(target) });
const sendMessage = (message: ClientMessage): RoomEffect => ({ type: "send", text: JSON.stringify(message) });

/** The server's time made from the device's, through the offset kept from its views. */
export const serverNowMs = (state: Pick<RoomConnectionState, "clockOffsetMs">, deviceNowMs: number): number =>
  deviceNowMs - state.clockOffsetMs;

/** The state of a link that is about to open its first socket. */
export function startRoomConnection(start: ConnectionStart, nowMs: number): RoomStep {
  const hello: HelloMessage = {
    type: "hello",
    key: start.key,
    name: start.name,
    revision: start.revision,
    protocol: ROOM.PROTOCOL,
  };
  const state: RoomConnectionState = {
    phase: "connecting",
    view: null,
    reason: null,
    tryNumber: 0,
    unreachable: false,
    chat: [],
    chatRefusal: null,
    refusal: null,
    clockOffsetMs: 0,
    pendingJump: null,
    lastPhase: null,
    target: start.target,
    hello,
    socket: "opening",
    generation: 1,
    pingAtMs: null,
    deadAtMs: nowMs + OPEN_TIMEOUT_MS,
    unansweredSinceMs: null,
    reconnectAtMs: null,
    outageStartMs: null,
    unopenedFailures: 0,
  };
  return { state, effects: [{ type: "timer", afterMs: OPEN_TIMEOUT_MS }, openEffect(start.target)] };
}

const earlier = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.min(a, b);

/** When the connection next needs a timer: a ping, the dead check, a reconnect or the five-minute end. */
function timerAtOf(state: RoomConnectionState): number | null {
  if (state.phase === "ended") return null;
  let at: number | null = null;
  if (state.socket !== "none") {
    at = earlier(at, state.pingAtMs);
    at = earlier(at, state.deadAtMs);
  }
  at = earlier(at, state.reconnectAtMs);
  if (state.phase === "reconnecting" && state.outageStartMs !== null) {
    at = earlier(at, state.outageStartMs + MAX_RECONNECT_MS);
  }
  return at;
}

/** Adds the timer effect whenever the next deadline changed, or when a timer rang and has to be armed again. */
function finish(
  previous: RoomConnectionState,
  next: RoomConnectionState,
  effects: readonly RoomEffect[],
  event: RoomConnectionEvent,
): RoomStep {
  const before = timerAtOf(previous);
  const after = timerAtOf(next);
  const all = [...effects];
  if (event.type === "timer" || after !== before) {
    all.push({ type: "timer", afterMs: after === null ? null : Math.max(0, after - event.nowMs) });
  }
  return { state: next, effects: all };
}

function ended(
  state: RoomConnectionState,
  reason: EndReason,
  closeSocket: boolean,
  clearChat = false,
): { state: RoomConnectionState; effects: RoomEffect[] } {
  const next: RoomConnectionState = {
    ...state,
    phase: "ended",
    reason,
    socket: "none",
    pingAtMs: null,
    deadAtMs: null,
    unansweredSinceMs: null,
    reconnectAtMs: null,
    outageStartMs: null,
    tryNumber: 0,
    pendingJump: null,
    lastPhase: null,
    ...(clearChat ? { chat: [], chatRefusal: null, refusal: null } : {}),
  };
  const effects: RoomEffect[] = closeSocket && state.socket !== "none" ? [{ type: "close" }] : [];
  return { state: next, effects };
}

function retryBaseMs(tryNumber: number): number {
  if (tryNumber <= 1) return 500;
  if (tryNumber === 2) return 1000;
  if (tryNumber === 3) return 2000;
  if (tryNumber === 4) return 4000;
  if (tryNumber === 5) return 8000;
  return 15_000;
}

function retryDelayMs(tryNumber: number, random: number): number {
  const clamped = Math.min(Math.max(random, 0), 1);
  return Math.round(retryBaseMs(tryNumber) * (1 + RETRY_JITTER_RATIO * clamped));
}

function outageExpired(state: RoomConnectionState, nowMs: number): boolean {
  const start = state.outageStartMs;
  return state.phase === "reconnecting" && start !== null && nowMs - start >= MAX_RECONNECT_MS;
}

/** Schedules the next try after a failure, or connects at once after `renew` on a working view. */
function reconnect(
  state: RoomConnectionState,
  event: RoomConnectionEvent,
  immediate: boolean,
  closeSocket: boolean,
): { state: RoomConnectionState; effects: RoomEffect[] } {
  const startedAt = state.phase === "inRoom" ? event.nowMs : (state.outageStartMs ?? event.nowMs);
  if (event.nowMs - startedAt >= MAX_RECONNECT_MS) return ended(state, "lost", closeSocket);
  const nextTry = state.phase === "inRoom" ? 1 : state.tryNumber + 1;
  const base: RoomConnectionState = {
    ...state,
    phase: "reconnecting",
    reason: null,
    tryNumber: nextTry,
    socket: immediate ? "opening" : "none",
    pingAtMs: null,
    deadAtMs: immediate ? event.nowMs + OPEN_TIMEOUT_MS : null,
    unansweredSinceMs: null,
    reconnectAtMs: null,
    outageStartMs: startedAt,
    generation: immediate ? state.generation + 1 : state.generation,
  };
  if (immediate) return { state: base, effects: [openEffect(state.target)] };
  const reconnectAt = Math.min(event.nowMs + retryDelayMs(nextTry, event.random), startedAt + MAX_RECONNECT_MS);
  return {
    state: { ...base, reconnectAtMs: reconnectAt },
    effects: closeSocket ? [{ type: "close" }] : [],
  };
}

function parseIncoming(data: unknown): ServerMessage | null {
  let value: unknown = data;
  if (typeof data === "string") {
    try {
      value = JSON.parse(data);
    } catch {
      value = undefined;
    }
  }
  return parseServerMessage(value);
}

function isChatRefusal(reason: RoomRefusal): reason is ChatRefusal {
  return reason === "chatTooFast" || reason === "silenced" || reason === "chatOff" || reason === "badText";
}

function applyChatLine(state: RoomConnectionState, line: ChatLineMessage): RoomConnectionState {
  const known = state.chat.some(
    (item) => item.type === "chat" && item.number === line.number && item.nowMs === line.nowMs,
  );
  if (known) return state;
  const chat = [...state.chat, line].slice(-CHAT_KEEP);
  const ownId = state.view?.players.find((player) => player.own)?.id ?? null;
  const chatRefusal = ownId !== null && line.id === ownId ? null : state.chatRefusal;
  return { ...state, chat, chatRefusal };
}

function applyView(
  state: RoomConnectionState,
  view: RoomView,
  event: RoomConnectionEvent,
): { state: RoomConnectionState; effects: RoomEffect[] } {
  const candidate = event.nowMs - view.nowMs;
  const clockOffsetMs = state.phase === "inRoom" ? Math.min(state.clockOffsetMs, candidate) : candidate;
  const effects: RoomEffect[] = [];
  let lastPhase = state.lastPhase;
  if (lastPhase !== null) {
    const sameRound = view.phase === "round" && view.round === lastPhase.round && view.seed === lastPhase.seed;
    if (!sameRound) lastPhase = null;
    else if (lastPhase.sentOnGeneration !== state.generation) {
      effects.push(sendMessage({ type: "phase", phase: lastPhase.phase, round: lastPhase.round }));
      lastPhase = { ...lastPhase, sentOnGeneration: state.generation };
    }
  }
  let pendingJump = state.pendingJump;
  if (pendingJump !== null) {
    const own = view.players.find((player) => player.own);
    const score = own?.scores[roundOnHill(pendingJump.round) - 1] ?? null;
    const sameRound = view.phase === "round" && view.round === pendingJump.round && view.seed === pendingJump.seed;
    if (score !== null || !sameRound) pendingJump = null;
    else if (pendingJump.sentOnGeneration !== state.generation) {
      effects.push(sendMessage({ type: "jump", round: pendingJump.round, inputs: pendingJump.inputs }));
      pendingJump = { ...pendingJump, sentOnGeneration: state.generation };
    }
  }
  const next: RoomConnectionState = {
    ...state,
    view,
    target: view.code,
    phase: "inRoom",
    reason: null,
    tryNumber: 0,
    unreachable: false,
    clockOffsetMs,
    outageStartMs: null,
    reconnectAtMs: null,
    pendingJump,
    lastPhase,
  };
  return { state: next, effects };
}

function applyRefused(
  state: RoomConnectionState,
  reason: RoomRefusal,
): { state: RoomConnectionState; effects: RoomEffect[] } {
  if (state.phase !== "inRoom") return ended(state, reason, true);
  if (isChatRefusal(reason)) return { state: { ...state, chatRefusal: reason }, effects: [] };
  return { state: { ...state, refusal: { reason } }, effects: [] };
}

function applyServerMessage(
  state: RoomConnectionState,
  message: ServerMessage,
  event: RoomConnectionEvent,
): { state: RoomConnectionState; effects: RoomEffect[] } {
  if (message.type === "room") return applyView(state, message.view, event);
  if (message.type === "chat") return { state: applyChatLine(state, message), effects: [] };
  if (message.type === "event")
    return { state: { ...state, chat: [...state.chat, message].slice(-CHAT_KEEP) }, effects: [] };
  return applyRefused(state, message.reason);
}

function handleOpen(state: RoomConnectionState, event: RoomConnectionEvent): RoomStep {
  if (state.phase === "ended" || state.socket !== "opening") return finish(state, state, [], event);
  const next: RoomConnectionState = {
    ...state,
    socket: "open",
    pingAtMs: event.nowMs + PING_INTERVAL_MS,
    deadAtMs: event.nowMs + DEAD_TIMEOUT_MS,
    unansweredSinceMs: event.nowMs,
    unopenedFailures: 0,
    unreachable: false,
  };
  return finish(state, next, [sendMessage(state.hello)], event);
}

function handleMessage(
  state: RoomConnectionState,
  event: Extract<RoomConnectionEvent, { type: "socketMessage" }>,
): RoomStep {
  if (state.phase === "ended" || state.socket !== "open") return finish(state, state, [], event);
  const deadAtMs = event.nowMs + DEAD_TIMEOUT_MS;
  const heard: RoomConnectionState =
    state.unansweredSinceMs === null && state.deadAtMs === deadAtMs
      ? state
      : { ...state, unansweredSinceMs: null, deadAtMs };
  const message = parseIncoming(event.data);
  if (message === null) return finish(state, heard, [], event);
  const applied = applyServerMessage(heard, message, event);
  return finish(state, applied.state, applied.effects, event);
}

/** The state after a socket ended, counting the tries in a row that never opened. */
function withoutSocket(state: RoomConnectionState): RoomConnectionState {
  const wasOpening = state.socket === "opening";
  const failures = wasOpening ? state.unopenedFailures + 1 : 0;
  return {
    ...state,
    socket: "none",
    pingAtMs: null,
    deadAtMs: null,
    unansweredSinceMs: null,
    unopenedFailures: failures,
    unreachable: wasOpening && (state.unreachable || failures >= 2),
  };
}

function handleClosed(
  state: RoomConnectionState,
  event: Extract<RoomConnectionEvent, { type: "socketClosed" }>,
): RoomStep {
  if (state.phase === "ended" || state.socket === "none") return finish(state, state, [], event);
  const code = event.code ?? 1006;
  const base = withoutSocket(state);
  const reason = END_ON_CLOSE[code];
  if (reason !== undefined) {
    const done = ended(base, reason, false);
    return finish(state, done.state, done.effects, event);
  }
  const immediate = code === CLOSE.renew && state.phase === "inRoom";
  const next = reconnect(base, event, immediate, false);
  return finish(state, next.state, next.effects, event);
}

function handleSocketTimer(state: RoomConnectionState, event: RoomConnectionEvent): RoomStep {
  const overdue = state.deadAtMs !== null && event.nowMs >= state.deadAtMs;
  if (overdue && (state.socket === "opening" || state.unansweredSinceMs !== null)) {
    const next = reconnect(withoutSocket(state), event, false, true);
    return finish(state, next.state, next.effects, event);
  }
  if (state.pingAtMs !== null && event.nowMs >= state.pingAtMs) {
    const next: RoomConnectionState = {
      ...state,
      pingAtMs: event.nowMs + PING_INTERVAL_MS,
      // A hidden page gets its timers late: ask first, and only silence after this ping means a dead socket.
      deadAtMs: overdue ? event.nowMs + DEAD_TIMEOUT_MS - PING_INTERVAL_MS : state.deadAtMs,
      unansweredSinceMs: state.unansweredSinceMs ?? event.nowMs,
    };
    const effects: RoomEffect[] = state.phase === "inRoom" ? [{ type: "send", text: PING_TEXT }] : [];
    return finish(state, next, effects, event);
  }
  return finish(state, state, [], event);
}

/** Tries again now: when the wait is over, or when the player asks, also after the connection was given up. */
function handleRetry(state: RoomConnectionState, event: RoomConnectionEvent): RoomStep {
  if (state.phase === "ended" && state.reason === "lost") {
    const next: RoomConnectionState = {
      ...state,
      phase: "reconnecting",
      reason: null,
      tryNumber: 1,
      unreachable: false,
      unopenedFailures: 0,
      socket: "opening",
      generation: state.generation + 1,
      pingAtMs: null,
      deadAtMs: event.nowMs + OPEN_TIMEOUT_MS,
      unansweredSinceMs: null,
      reconnectAtMs: null,
      outageStartMs: event.nowMs,
    };
    return finish(state, next, [openEffect(state.target)], event);
  }
  if (state.phase === "reconnecting" && state.socket === "none" && state.reconnectAtMs !== null) {
    if (outageExpired(state, event.nowMs)) {
      const done = ended(state, "lost", false);
      return finish(state, done.state, done.effects, event);
    }
    const next: RoomConnectionState = {
      ...state,
      socket: "opening",
      generation: state.generation + 1,
      deadAtMs: event.nowMs + OPEN_TIMEOUT_MS,
      reconnectAtMs: null,
    };
    return finish(state, next, [openEffect(state.target)], event);
  }
  return finish(state, state, [], event);
}

function handleTimer(state: RoomConnectionState, event: RoomConnectionEvent): RoomStep {
  if (state.phase === "ended") return finish(state, state, [], event);
  if (outageExpired(state, event.nowMs)) {
    const done = ended(state, "lost", state.socket !== "none");
    return finish(state, done.state, done.effects, event);
  }
  if (state.socket !== "none") return handleSocketTimer(state, event);
  if (state.reconnectAtMs !== null && event.nowMs >= state.reconnectAtMs) return handleRetry(state, event);
  return finish(state, state, [], event);
}

/** The refusal a command answers: chat lifts a chat refusal, phase keeps both, others lift the room refusal. */
function refusalClearedBy(message: RoomCommand): "chatRefusal" | "refusal" | null {
  if (message.type === "chat") return "chatRefusal";
  return message.type === "phase" ? null : "refusal";
}

function afterCommand(state: RoomConnectionState, message: RoomCommand): RoomConnectionState {
  const cleared = refusalClearedBy(message);
  return cleared === null || state[cleared] === null ? state : { ...state, [cleared]: null };
}

/** The generation of a jump or phase that was never sent: every open socket has a positive generation. */
const NEVER_SENT = 0;

/** Whether a jump or a flight phase of the round shown may be kept while the socket is not open. */
export function keepsWhileClosed(
  state: RoomConnectionState,
  message: RoomCommand,
): message is Extract<RoomCommand, { type: "jump" | "phase" }> {
  if (state.phase !== "inRoom" && state.phase !== "reconnecting") return false;
  const view = state.view;
  if (view?.phase !== "round" || view.seed === null) return false;
  if (message.type !== "jump" && message.type !== "phase") return false;
  return message.round === view.round;
}

/** Stores the jump or flight phase of the round shown with the generation it went out on. */
function rememberCommand(
  state: RoomConnectionState,
  message: Extract<RoomCommand, { type: "jump" | "phase" }>,
  sentOnGeneration: number,
): RoomConnectionState {
  const view = state.view;
  if (view === null || view.round !== message.round || view.seed === null) return state;
  if (message.type === "jump") {
    const pending = state.pendingJump;
    const same =
      pending !== null &&
      pending.round === message.round &&
      pending.seed === view.seed &&
      pending.inputs === message.inputs &&
      pending.sentOnGeneration === sentOnGeneration;
    return same
      ? state
      : {
          ...state,
          pendingJump: { round: message.round, seed: view.seed, inputs: message.inputs, sentOnGeneration },
        };
  }
  const last = state.lastPhase;
  const same =
    last !== null &&
    last.phase === message.phase &&
    last.round === message.round &&
    last.seed === view.seed &&
    last.sentOnGeneration === sentOnGeneration;
  return same
    ? state
    : {
        ...state,
        lastPhase: { phase: message.phase, round: message.round, seed: view.seed, sentOnGeneration },
      };
}

function handleCommand(state: RoomConnectionState, event: Extract<RoomConnectionEvent, { type: "command" }>): RoomStep {
  const { message } = event;
  const open = state.phase === "inRoom" && state.socket === "open";
  if (!open) {
    if (!keepsWhileClosed(state, message)) return finish(state, state, [], event);
    const kept = rememberCommand(afterCommand(state, message), message, NEVER_SENT);
    return finish(state, kept, [], event);
  }
  if (message.type === "leave") {
    const done = ended(state, "left", true, true);
    return finish(state, done.state, [sendMessage(message), ...done.effects], event);
  }
  const effects: RoomEffect[] = [sendMessage(message)];
  const asking = afterCommand(state, message);
  const next =
    message.type === "jump" || message.type === "phase" ? rememberCommand(asking, message, state.generation) : asking;
  return finish(state, next, effects, event);
}

function handleChangeRoom(
  state: RoomConnectionState,
  event: Extract<RoomConnectionEvent, { type: "changeRoom" }>,
): RoomStep {
  const next: RoomConnectionState = {
    ...state,
    phase: "connecting",
    view: null,
    reason: null,
    tryNumber: 0,
    unreachable: false,
    chat: [],
    chatRefusal: null,
    refusal: null,
    clockOffsetMs: 0,
    pendingJump: null,
    lastPhase: null,
    target: event.target,
    socket: "opening",
    generation: state.generation + 1,
    pingAtMs: null,
    deadAtMs: event.nowMs + OPEN_TIMEOUT_MS,
    unansweredSinceMs: null,
    reconnectAtMs: null,
    outageStartMs: null,
    unopenedFailures: 0,
  };
  const effects: RoomEffect[] = [];
  if (state.socket !== "none") effects.push({ type: "close" });
  effects.push(openEffect(event.target));
  return finish(state, next, effects, event);
}

/** The one reducer: a state and an event give the next state and the effects to run. */
export function reduceRoomConnection(state: RoomConnectionState, event: RoomConnectionEvent): RoomStep {
  if (event.type === "socketOpen") return handleOpen(state, event);
  if (event.type === "socketMessage") return handleMessage(state, event);
  if (event.type === "socketClosed") return handleClosed(state, event);
  if (event.type === "timer") return handleTimer(state, event);
  if (event.type === "retry") return handleRetry(state, event);
  if (event.type === "command") return handleCommand(state, event);
  if (event.type === "close") {
    const done = ended(state, "closed", state.socket !== "none", true);
    return finish(state, done.state, done.effects, event);
  }
  return handleChangeRoom(state, event);
}
