// The room world of the browser tests: rooms, sockets, requests and the helpers that drive a fake room.
import { levelOf } from "../../src/game/competition-common";
import type { Page, Route, WebSocketRoute } from "@playwright/test";
import { CHALLENGE_ERRORS } from "../../src/challenge/protocol";
import type { ListedRoomView } from "../../src/multiplayer/room-list";
import type { ChatLineMessage, RoomScoreView } from "../../src/multiplayer/room-protocol";
import { ROOM, type RoomAccess } from "../../src/multiplayer/room-rules";
import { roundOnHill } from "../../src/multiplayer/room-schedule";
import { CODES, fakeRoom, isRoomAccess, type FakePlayer, type FakeRoom, type RoomFields } from "./rooms-server";

/** What the fake rooms server holds. */
interface WorldState {
  rooms: FakeRoom[];
  listed: ListedRoomView[];
  listMode: "ok" | "empty" | "fail";
  listRequests: number;
  makeRequests: {
    hillId?: string | undefined;
    access?: string | undefined;
    name?: string | undefined;
    places?: number | undefined;
    computerLevel?: unknown;
  }[];
  makeError: keyof typeof CHALLENGE_ERRORS | null;
  chatRefusal: "chatTooFast" | "chatOff" | "silenced" | "badText" | null;
  accessRefusal: "tooOften" | "failed" | null;
  startRefusal: "notHost" | "wrongPhase" | "failed" | "tooOften" | null;
  settingsRefusal: "notHost" | "wrongPhase" | "failed" | "tooOften" | null;
  holdChat: boolean;
  heldChats: { room: FakeRoom; author: { id: string; name: string }; text: string }[];
  holdAccess: boolean;
  heldAccess: { room: FakeRoom; access: RoomAccess }[];
  codeSeq: number;
  chatSeq: number;
  nextRoundInMs: number;
  leaderPassInMs: number;
  messages: { target: string; message: Record<string, unknown> }[];
  sockets: { target: string; route: WebSocketRoute }[];
  bots: string[];
  /** Called after a player enters, for a test that wants to send a line or a notice. */
  onJoin: ((room: FakeRoom, player: FakePlayer) => void) | null;
}

/** The fake rooms server: its rooms, what it was asked, and what it does. */
export interface RoomsWorld extends WorldState {
  addRoom(fields: RoomFields): FakeRoom;
  roomByTarget(target: string): FakeRoom | null;
  say(room: FakeRoom, author: { id: string; name: string }, text: string): void;
  releaseChats(): void;
  releaseAccess(): void;
  listAnswer(route: Route): Promise<void>;
  makeAnswer(route: Route): Promise<void>;
  hello(target: string, route: WebSocketRoute, key: string, message: Record<string, unknown>): FakeRoom | null;
  acceptSocket(route: WebSocketRoute): void;
}

const worldMethods: Omit<RoomsWorld, keyof WorldState> & ThisType<RoomsWorld> = {
  addRoom(fields: RoomFields): FakeRoom {
    const room = fakeRoom(this, fields);
    this.rooms.push(room);
    return room;
  },

  roomByTarget(target: string): FakeRoom | null {
    const byCode = this.rooms.find((room) => room.code === target);
    if (byCode !== undefined) return byCode;
    return this.rooms.find((room) => room.id === target && room.access === "open") ?? null;
  },

  say(room: FakeRoom, author: { id: string; name: string }, text: string): void {
    this.chatSeq += 1;
    const line: ChatLineMessage = {
      type: "chat",
      id: author.id,
      name: author.name,
      number: this.chatSeq,
      nowMs: Date.now(),
      text,
    };
    room.remember(line);
    room.send(line);
  },

  releaseChats(): void {
    for (const held of this.heldChats.splice(0)) this.say(held.room, held.author, held.text);
  },

  releaseAccess(): void {
    for (const held of this.heldAccess.splice(0)) {
      held.room.access = held.access;
      held.room.broadcastView();
    }
  },

  async listAnswer(route: Route): Promise<void> {
    this.listRequests += 1;
    if (this.listMode === "fail") {
      await route.fulfill({ status: CHALLENGE_ERRORS.failed, json: { error: "failed" } });
    } else if (this.listMode === "empty") {
      await route.fulfill({ status: 200, json: { rooms: [] } });
    } else {
      await route.fulfill({ status: 200, json: { rooms: this.listed } });
    }
  },

  async makeAnswer(route: Route): Promise<void> {
    const body: unknown = route.request().postDataJSON();
    const fields = objectOf(body) ?? {};
    const picked = {
      hillId: typeof fields["hillId"] === "string" ? fields["hillId"] : undefined,
      access: typeof fields["access"] === "string" ? fields["access"] : undefined,
      name: typeof fields["name"] === "string" ? fields["name"] : undefined,
      places: typeof fields["places"] === "number" ? fields["places"] : undefined,
      computerLevel: fields["computerLevel"],
    };
    this.makeRequests.push(picked);
    if (this.makeError !== null) {
      const error = this.makeError;
      this.makeError = null;
      await route.fulfill({ status: CHALLENGE_ERRORS[error], json: { error } });
      return;
    }
    const code = CODES[this.codeSeq % CODES.length] ?? "ACDEFG";
    this.codeSeq += 1;
    const room = this.addRoom({
      code,
      id: "a".repeat(32),
      access: isRoomAccess(picked.access) ? picked.access : "hidden",
      name: picked.name ?? null,
      hillId: picked.hillId ?? "own-3",
      places: picked.places ?? 8,
      computerLevel: levelOf(picked.computerLevel) ?? null,
    });
    await route.fulfill({ status: 200, json: { code: room.code, id: room.id } });
  },

  hello(target: string, route: WebSocketRoute, key: string, message: Record<string, unknown>): FakeRoom | null {
    const room = this.roomByTarget(target);
    if (room === null) {
      route.send(JSON.stringify({ type: "refused", reason: "notFound" }));
      void route.close({ code: 4006, reason: "refused" });
      return null;
    }
    room.hello(target, route, key, message);
    return room;
  },

  acceptSocket(route: WebSocketRoute): void {
    const target = decodeURIComponent(route.url().split("/api/rooms/")[1] ?? "");
    if (this.roomByTarget(target) === null) {
      void route.close({ code: 1006, reason: "notFound" });
      return;
    }
    let current: { room: FakeRoom; key: string } | null = null;
    route.onMessage((raw) => {
      const text = typeof raw === "string" ? raw : raw.toString("utf8");
      if (text === "ping") {
        route.send("pong");
        return;
      }
      let message: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(text);
        const found = objectOf(parsed);
        if (found === null) return;
        message = found;
      } catch {
        return;
      }
      this.messages.push({ target, message });
      const type = message["type"];
      if (type === "hello" && typeof message["key"] === "string") {
        const room = this.hello(target, route, message["key"], message);
        if (room !== null) current = { room, key: message["key"] };
        return;
      }
      if (current !== null) current.room.command(current.key, message);
    });
    route.onClose(() => {
      if (current === null) return;
      const { room } = current;
      room.disconnect(route);
      room.broadcastView();
      this.sockets = this.sockets.filter((one) => one.route !== route);
      current = null;
    });
  },
};

export function roomWorld(overrides: Partial<WorldState> = {}): RoomsWorld {
  return {
    rooms: overrides.rooms ?? [],
    listed: overrides.listed ?? [],
    listMode: overrides.listMode ?? "ok",
    listRequests: overrides.listRequests ?? 0,
    makeRequests: overrides.makeRequests ?? [],
    makeError: overrides.makeError ?? null,
    chatRefusal: overrides.chatRefusal ?? null,
    accessRefusal: overrides.accessRefusal ?? null,
    startRefusal: overrides.startRefusal ?? null,
    settingsRefusal: overrides.settingsRefusal ?? null,
    holdChat: overrides.holdChat ?? false,
    heldChats: overrides.heldChats ?? [],
    holdAccess: overrides.holdAccess ?? false,
    heldAccess: overrides.heldAccess ?? [],
    codeSeq: overrides.codeSeq ?? 0,
    chatSeq: overrides.chatSeq ?? 0,
    nextRoundInMs: overrides.nextRoundInMs ?? ROOM.NEXT_ROUND_MS,
    leaderPassInMs: overrides.leaderPassInMs ?? ROOM.LEADER_PASS_MS,
    messages: overrides.messages ?? [],
    sockets: overrides.sockets ?? [],
    bots: overrides.bots ?? [],
    onJoin: overrides.onJoin ?? null,
    ...worldMethods,
  };
}

export function addRoom(world: RoomsWorld, fields: RoomFields): FakeRoom {
  return world.addRoom(fields);
}

function objectOf(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const record: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) record[key] = item;
  return record;
}

/** Puts the fake rooms server under the page's `/api/rooms` and its sockets. */
export async function serveRooms(page: Page, world: RoomsWorld): Promise<void> {
  await page.route("**/api/rooms", async (route) => {
    if (route.request().method() === "POST") await world.makeAnswer(route);
    else await world.listAnswer(route);
  });
  await page.routeWebSocket("**/api/rooms/**", (route) => world.acceptSocket(route));
}

/** Sends a chat line from a bot or player of the room to every socket there. */
export function roomChat(world: RoomsWorld, room: FakeRoom, author: { id: string; name: string }, text: string): void {
  world.say(room, author, text);
}

/** Sends a system notice of the room to every socket there. */
export function roomEvent(
  room: FakeRoom,
  kind: "joined" | "left" | "removed" | "banned" | "host",
  id: string,
  name: string,
): void {
  room.send({ type: "event", kind, id, name });
}

/** Broadcasts the room as it stands now to every socket there. */
export function roomView(room: FakeRoom): void {
  room.broadcastView();
}

/** Removes one player as the leader would: the refusal reaches the socket, then it closes with the removal code. */
export function forceRemove(room: FakeRoom, playerId: string): void {
  room.removePlayer(playerId);
}

/** Closes every socket of the room as a lost network would, so that the game reconnects. */
export function dropSockets(room: FakeRoom): void {
  room.dropSockets();
}

/** Sets a player of a room in flight or back on the gate, and tells every screen. */
export function setPlayerFlying(room: FakeRoom, playerId: string, flying = true): void {
  const player = room.playerById(playerId);
  if (player === undefined) return;
  player.phase = flying ? "flying" : "gate";
  room.broadcastView();
}

/** Gives a player of a room a score in the running round, and tells every screen. */
export function setPlayerScore(room: FakeRoom, playerId: string, score: RoomScoreView): void {
  const player = room.playerById(playerId);
  if (player === undefined) return;
  player.scores[roundOnHill(room.round) - 1] = score;
  room.broadcastView();
}

/** Ends the running round of a room, as its deadline does. */
export function finishRound(room: FakeRoom): void {
  room.endRound();
}
