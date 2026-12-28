import { DurableObject } from "cloudflare:workers";
import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE, CHALLENGE_REVISION } from "../challenge/challenge-rules";
import { challengeHill, checkJump, type JumpCheck } from "../challenge/jump-check";
import type { Replay } from "../challenge/protocol";
import { createRoom, decide, nextWakeMs, viewFor, type RoomDeps, type RoomState } from "../multiplayer/room";
import type { RefusedMessage, RoomMessage, ServerMessage } from "../multiplayer/room-protocol";
import { readRoomCode } from "../multiplayer/room-rules";
import { answerChallenge, type RemoteDay } from "./challenge-api";
import {
  createDayStore,
  type DayStore,
  type IssueOutcome,
  type JumpToRecord,
  type RecordOutcome,
  type UseOutcome,
} from "./day-store";
import { dayEnds, endDay } from "./day-end";
import { HEADERS, refusal } from "./http";
import { answerRooms, type RemoteRoom, type RoomLimit } from "./room-api";
import { createRoomStore, type RoomStore } from "./room-store";
import {
  HELLO_DEADLINE_MS,
  PING_RESPONSE,
  PING_TEXT,
  ROOM_CLOSE_CODES,
  ROUND_WAKE_MS,
  isConnectionLost,
  openSession,
  playerOfSession,
  readSession,
  receiveMessage,
} from "./room-session";

interface RateLimit {
  limit: (options: { key: string }) => Promise<{ success: boolean }>;
}

interface Env {
  CHALLENGE_DAYS: { getByName: (day: string) => RemoteDay };
  ROOMS: { getByName: (code: string) => RemoteRoom };
  API_LIMIT: RateLimit;
  START_LIMIT: RateLimit;
  ROOM_LIMIT: RateLimit;
  JOIN_LIMIT: RateLimit;
}

/** Writes a server failure to its log; with `placesOnly`, only its name and stack places, never what a message held. */
function logFailure(error: unknown, placesOnly = false): void {
  const detail = placesOnly
    ? [
        "multiplayer room: handling failed",
        error instanceof Error ? error.name : typeof error,
        error instanceof Error
          ? (error.stack ?? "")
              .split("\n")
              .filter((line) => line.trimStart().startsWith("at "))
              .join("\n")
          : "",
      ]
    : [error];
  // oxlint-disable-next-line no-console -- the log of the server is its console
  console.error(...detail);
}

/** One day of the challenge with its database. A class because the host keeps state only in instances of one. */
export class ChallengeDay extends DurableObject {
  readonly #store: DayStore;
  readonly #startMs: number;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { id, storage } = this.ctx;
    const startMs = dayStartMs(id.name ?? "");
    if (startMs === null) throw new Error("a day of the challenge is named after its date");
    this.#startMs = startMs;
    this.#store = createDayStore({
      sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
      atomically: (change) => storage.transactionSync(change),
      startMs,
      randomSeed: () => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
    });
  }

  async issue(player: string, attempt: string, revision: number, nowMs: number): Promise<IssueOutcome> {
    // Set before anything is stored, so no day can be left without its end.
    const { storage } = this.ctx;
    if ((await storage.getAlarm()) === null) await storage.setAlarm(dayEnds(this.#startMs).lastJumpMs);
    return this.#store.issue(player, attempt, revision, nowMs);
  }

  use(player: string, attempt: string, nowMs: number): UseOutcome {
    return this.#store.use(player, attempt, nowMs);
  }

  record(jump: JumpToRecord, nowMs: number): RecordOutcome {
    return this.#store.record(jump, nowMs);
  }

  rename(player: string, name: string): boolean {
    return this.#store.rename(player, name);
  }

  table(player: string | null): ReturnType<DayStore["table"]> {
    return this.#store.table(player);
  }

  replay(id: number, nowMs: number): Replay | null {
    return this.#store.replay(id, nowMs);
  }

  forget(player: string, nowMs: number): void {
    this.#store.forget(player, nowMs);
  }

  /** Rings after the last jump of the day, and again when the day's time to be kept is over. */
  async alarm(): Promise<void> {
    const { storage } = this.ctx;
    await endDay(this.#startMs, {
      nowMs: Date.now(),
      dropEmptyAttempts: () => {
        this.#store.dropEmptyAttempts();
      },
      deleteAll: () => storage.deleteAll(),
      setAlarm: (atMs) => storage.setAlarm(atMs),
      report: (error) => logFailure(error),
    });
  }
}

const randomUint32 = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;

const checkRoomJump = (hillId: string, seed: number, inputs: string): JumpCheck => {
  const hill = challengeHill(hillId);
  return hill === null ? { ok: false, error: "badInputs" } : checkJump(hill, seed, inputs);
};

const roomDepsAt = (nowMs: number, newSeed: number): RoomDeps => ({
  nowMs,
  newSeed,
  revision: CHALLENGE_REVISION,
  checkJump: checkRoomJump,
});

/** When the alarm next rings: the room's own wake time, and every 25 s of a running round. */
function alarmAtMs(state: RoomState, nowMs: number): number | null {
  const wake = nextWakeMs(state);
  if (wake === null) return null;
  if (state.phase !== "round" || state.roundStartedAtMs === null) return wake;
  const beat = Math.floor((nowMs - state.roundStartedAtMs) / ROUND_WAKE_MS) + 1;
  return Math.min(wake, state.roundStartedAtMs + beat * ROUND_WAKE_MS);
}

const WS_OPEN = 1;

/** One room of players jumping together, its state in the object's SQLite and its connections in hibernation. */
export class MultiplayerRoom extends DurableObject {
  readonly #code: string;
  readonly #store: RoomStore;

  constructor(...args: ConstructorParameters<typeof DurableObject>) {
    super(...args);
    const { id, storage } = this.ctx;
    const code = readRoomCode(id.name ?? "");
    if (code === null || code !== id.name) throw new Error("a room is named after its code");
    this.#code = code;
    this.#store = createRoomStore({
      sql: (query, ...params) => storage.sql.exec(query, ...params).toArray(),
      atomically: (change) => storage.transactionSync(change),
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING_TEXT, PING_RESPONSE));
  }

  /** Makes the room here unless one lives here already. */
  async create(hillId: string, nowMs: number): Promise<boolean> {
    const room = createRoom(this.#code, hillId, nowMs);
    if (!this.#store.create(room)) return false;
    await this.#setAlarm(room, nowMs);
    return true;
  }

  /** Takes a WebSocket upgrade of a living room; a code with no room is refused without writing anything. */
  fetch(request: Request): Response {
    if (this.#store.read() === null) return refusal("notFound");
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return refusal("badRequest");
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(openSession(Date.now()));
    return new Response(null, { status: 101, headers: HEADERS, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    let before: RoomState | null = null;
    let after: RoomState | null = null;
    let attachment: unknown = null;
    let wrote = false;
    let ended = false;
    try {
      before = this.#store.read();
      if (before === null) {
        this.#close(ws, ROOM_CLOSE_CODES.ended, "ended");
        return;
      }
      const nowMs = Date.now();
      attachment = ws.deserializeAttachment();
      const session = readSession(attachment);
      if (session === null) {
        this.#close(ws, ROOM_CLOSE_CODES.badMessage);
        return;
      }
      const outcome = await receiveMessage(session, message, nowMs);
      ws.serializeAttachment(outcome.state);
      if (outcome.kind === "close") {
        this.#close(ws, outcome.code);
        return;
      }
      const event = outcome.event;
      const result = decide(before, event, roomDepsAt(nowMs, randomUint32()));
      if (result.state !== before) {
        wrote = this.#store.write(before, result.state);
        if (wrote) {
          after = result.state;
          await this.#setAlarm(result.state, nowMs);
        }
      }
      if (event.type === "hello" && result.refused === null) {
        if (outcome.state.player !== null) this.#replaceConnections(ws, outcome.state.player);
        this.#broadcast(result.state, nowMs);
      }
      if (result.refused !== null) {
        this.#send(ws, { type: "refused", reason: result.refused });
        if (event.type === "hello") this.#close(ws, ROOM_CLOSE_CODES.refused, "refused");
        if (wrote) this.#broadcast(result.state, nowMs);
      } else if (wrote && event.type !== "hello") {
        this.#broadcast(result.state, nowMs);
      }
      if (event.type === "leave" && result.refused === null) this.#close(ws, 1000, "left");
      if (result.state.ended && !before.ended) {
        ended = true;
        await this.#endRoom();
      }
    } catch (error) {
      if (before !== null && after !== null && wrote && !ended) {
        try {
          this.#store.write(after, before);
        } catch (rollbackError) {
          this.#report(rollbackError);
        }
      }
      if (attachment !== null) {
        try {
          ws.serializeAttachment(attachment);
        } catch {
          // The connection itself is gone; there is nothing left to restore on it.
        }
      }
      this.#report(error);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (!Object.values(ROOM_CLOSE_CODES).some((own) => own === code)) {
      try {
        if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
        else ws.close();
      } catch (error) {
        this.#report(error);
      }
    }
    try {
      if (code === ROOM_CLOSE_CODES.replaced || code === ROOM_CLOSE_CODES.refused || code === ROOM_CLOSE_CODES.lost) {
        return;
      }
      const player = playerOfSession(ws.deserializeAttachment());
      if (player === null) return;
      const before = this.#store.read();
      if (before === null) return;
      const nowMs = Date.now();
      const result = decide(before, { type: "disconnect", player }, roomDepsAt(nowMs, randomUint32()));
      if (result.state === before) return;
      if (!this.#store.write(before, result.state)) return;
      await this.#setAlarm(result.state, nowMs);
      this.#broadcast(result.state, nowMs);
      if (result.state.ended && !before.ended) await this.#endRoom();
    } catch (error) {
      this.#report(error);
    }
  }

  /** Rings at nextWakeMs or every 25 s of a round; a connection silent for 25 s of a round loses its place there. */
  async alarm(): Promise<void> {
    let before: RoomState | null = null;
    try {
      const nowMs = Date.now();
      before = this.#store.read();
      if (before === null) return;
      let state = before;
      const lost: WebSocket[] = [];
      for (const ws of this.ctx.getWebSockets()) {
        const session = readSession(ws.deserializeAttachment());
        if (session === null) continue;
        if (session.player === null) {
          if (nowMs - session.openedAtMs > HELLO_DEADLINE_MS) this.#close(ws, ROOM_CLOSE_CODES.noHello, "no hello");
          continue;
        }
        if (state.phase !== "round") continue;
        const lastPing = this.ctx.getWebSocketAutoResponseTimestamp(ws);
        if (!isConnectionLost(lastPing?.getTime() ?? null, session.openedAtMs, nowMs)) continue;
        const decision = decide(
          state,
          { type: "disconnect", player: session.player },
          roomDepsAt(nowMs, randomUint32()),
        );
        if (decision.state !== state) state = decision.state;
        lost.push(ws);
      }
      const ticked = decide(state, { type: "tick" }, roomDepsAt(nowMs, randomUint32()));
      if (ticked.state !== state) state = ticked.state;
      if (state !== before) {
        if (this.#store.write(before, state)) {
          for (const ws of lost) this.#close(ws, ROOM_CLOSE_CODES.lost, "lost");
          await this.#setAlarm(state, nowMs);
          this.#broadcast(state, nowMs);
          if (state.ended && !before.ended) await this.#endRoom();
          return;
        }
      }
      await this.#setAlarm(state, nowMs);
    } catch (error) {
      this.#report(error);
      if (before !== null) {
        try {
          await this.#setAlarm(before, Date.now());
        } catch (retryError) {
          this.#report(retryError);
        }
      }
    }
  }

  async #setAlarm(state: RoomState, nowMs: number): Promise<void> {
    const atMs = alarmAtMs(state, nowMs);
    if (atMs !== null) await this.ctx.storage.setAlarm(atMs);
  }

  #send(ws: WebSocket, message: ServerMessage): void {
    const wire: RoomMessage | RefusedMessage = message;
    ws.send(JSON.stringify(wire));
  }

  /** After a change each joined connection receives the room as its own player sees it. */
  #broadcast(state: RoomState, nowMs: number): void {
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WS_OPEN) continue;
      const player = playerOfSession(ws.deserializeAttachment());
      if (player === null) continue;
      this.#send(ws, { type: "room", view: viewFor(state, player, nowMs) });
    }
  }

  #replaceConnections(ws: WebSocket, player: string): void {
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      const session = readSession(other.deserializeAttachment());
      if (session?.player !== player) continue;
      // Its close callback must not take the player out of the room the new connection just joined.
      other.serializeAttachment({ ...session, player: null });
      this.#close(other, ROOM_CLOSE_CODES.replaced, "replaced");
    }
  }

  async #endRoom(): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    await this.ctx.storage.deleteAll();
    for (const ws of sockets) this.#close(ws, ROOM_CLOSE_CODES.ended, "ended");
  }

  #close(ws: WebSocket, code: number, reason?: string): void {
    try {
      if (reason === undefined) ws.close(code);
      else ws.close(code, reason);
    } catch (error) {
      this.#report(error);
    }
  }

  /** Reports a failure without the content of any message: name and stack places only. */
  #report(error: unknown): void {
    logFailure(error, true);
  }
}

// The host calls the default export.
// oxlint-disable-next-line import/no-default-export
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const response =
        (await answerChallenge(request, {
          dayStore: (day) => env.CHALLENGE_DAYS.getByName(day),
          nowMs: () => Date.now(),
          firstDay: CHALLENGE.FIRST_DAY,
          withinLimit: async (limit, network) => {
            const limiter = limit === "start" ? env.START_LIMIT : env.API_LIMIT;
            return (await limiter.limit({ key: network })).success;
          },
        })) ??
        (await answerRooms(request, {
          room: (code) => env.ROOMS.getByName(code),
          nowMs: () => Date.now(),
          random: (below) => randomUint32() % below,
          withinLimit: async (limit: RoomLimit, network: string) => {
            const limiter = limit === "make" ? env.ROOM_LIMIT : env.JOIN_LIMIT;
            return (await limiter.limit({ key: network })).success;
          },
        }));
      return response ?? new Response(null, { status: 404, headers: HEADERS });
    } catch (error) {
      // For whoever follows the server's log: the player gets an answer the game can explain, without the details.
      logFailure(error);
      return refusal("failed");
    }
  },
};
