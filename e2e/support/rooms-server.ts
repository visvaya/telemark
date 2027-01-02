// The fake room of the browser tests: the rules and messages of one room in memory.
import { setTimeout as nodeSetTimeout } from "node:timers";
import type { WebSocketRoute } from "@playwright/test";
import { checkJump, challengeHill } from "../../src/challenge/jump-check";
import { viewOfRoom, type ViewComputer } from "./rooms-view";
import type {
  ChatLineMessage,
  FlightPhase,
  RoomScoreView,
  RoomView,
  ServerMessage,
} from "../../src/multiplayer/room-protocol";
import { ROOM, ROOM_ACCESS, type RoomAccess } from "../../src/multiplayer/room-rules";
import { hillOfRound, isLastRound, isLastRoundOfHill, roundOnHill } from "../../src/multiplayer/room-schedule";
import { withHillPlaces } from "../../src/multiplayer/room-standings";
import { nextRoundAt } from "../../src/multiplayer/room-round";
import type { RoomsWorld } from "./rooms-world";

export interface FakePlayer {
  id: string;
  key: string;
  name: string;
  host: boolean;
  ready: boolean;
  connected: boolean;
  silenced: boolean;
  phase: FlightPhase;
  joinsFromRound: number;
  scores: (RoomScoreView | null)[];
  jumpInputs: (string | null)[];
  hillPlaces?: (number | null)[];
}

/** What a fake room holds. */
interface RoomState {
  readonly world: RoomsWorld;
  code: string;
  id: string;
  access: RoomAccess;
  name: string | null;
  hillIds: string[];
  doubleCup: boolean;
  places: number;
  chatOn: boolean;
  phase: RoomView["phase"];
  round: number;
  roundSeed: number | null;
  roundStartsAtMs: number | null;
  roundEndsAtMs: number | null;
  nextRoundAtMs: number | null;
  hostId: string | null;
  players: FakePlayer[];
  computerLevel: RoomView["computerLevel"];
  computers: ViewComputer[];
  banned: { id: string; name: string }[];
  history: ChatLineMessage[];
  sockets: { route: WebSocketRoute; key: string; playerId: string }[];
  botsAdded: boolean;
  nextRoundTimer: NodeJS.Timeout | null;
  leaderActAtMs: number;
  leaderWaitFromMs: number | null;
  leaderPassTimer: NodeJS.Timeout | null;
}

/** A fake room: what it holds and what it does. */
export interface FakeRoom extends RoomState {
  clearLeaderPassTimer(): void;
  leaderPassDue(): number | null;
  scheduleLeaderPass(): void;
  passLeader(): void;
  elapse(ms: number): void;
  endRoundIfDone(): boolean;
  playerByKey(key: string): FakePlayer | undefined;
  playerById(id: string): FakePlayer | undefined;
  playerByName(name: string): FakePlayer | undefined;
  playerNumber(player: FakePlayer): number;
  viewFor(viewerId: string): RoomView;
  send(message: ServerMessage | string, exceptKey?: string): void;
  broadcastView(): void;
  refuse(key: string, reason: string): void;
  refuseRoute(route: WebSocketRoute, reason: string, code: number): void;
  addBots(): void;
  hello(target: string, route: WebSocketRoute, key: string, message: Record<string, unknown>): void;
  disconnect(route: WebSocketRoute): void;
  remember(line: ChatLineMessage): void;
  setHost(playerId: string): void;
  command(key: string, message: Record<string, unknown>): void;
  requireHost(key: string): FakePlayer | null;
  commandReady(key: string, message: Record<string, unknown>): void;
  commandSettings(key: string, message: Record<string, unknown>): void;
  commandStart(key: string): void;
  clearNextRoundTimer(): void;
  startRound(round: number): void;
  endRound(): void;
  fixHillPlaces(): void;
  commandRematch(key: string): void;
  commandPhase(key: string, message: Record<string, unknown>): void;
  commandJump(key: string, message: Record<string, unknown>): void;
  chat(key: string, message: Record<string, unknown>): void;
  commandLeave(key: string): void;
  commandAccess(key: string, message: Record<string, unknown>): void;
  commandNewCode(key: string): void;
  commandPlaces(key: string, message: Record<string, unknown>): void;
  commandChatOn(key: string, message: Record<string, unknown>): void;
  commandSilence(key: string, type: "silence" | "unsilence", message: Record<string, unknown>): void;
  commandHandOver(key: string, message: Record<string, unknown>): void;
  commandRemove(key: string, type: "remove" | "ban", message: Record<string, unknown>): void;
  commandUnban(message: Record<string, unknown>): void;
  removePlayer(playerId: string): void;
  dropSockets(): void;
}

/** `hillId` is the short way to a room of one hill. */
export type RoomFields = Partial<Omit<RoomState, "world" | "sockets" | "botsAdded">> & {
  code: string;
  hillId?: string;
};

export function fakeRoom(world: RoomsWorld, fields: RoomFields): FakeRoom {
  return {
    world,
    code: fields.code,
    id:
      fields.id ??
      fields.code
        .toLowerCase()
        .padEnd(32, "0")
        .slice(0, 32)
        .replaceAll(/[^0-9a-f]/gu, "a"),
    access: fields.access ?? "open",
    name: fields.name ?? null,
    hillIds: fields.hillIds ?? [fields.hillId ?? "own-3"],
    doubleCup: fields.doubleCup ?? false,
    places: fields.places ?? 8,
    chatOn: fields.chatOn ?? true,
    phase: fields.phase ?? "lobby",
    round: fields.round ?? 0,
    roundSeed: fields.roundSeed ?? null,
    roundStartsAtMs: fields.roundStartsAtMs ?? null,
    roundEndsAtMs: fields.roundEndsAtMs ?? null,
    nextRoundAtMs: fields.nextRoundAtMs ?? null,
    hostId: fields.hostId ?? null,
    players: fields.players ?? [],
    computerLevel: fields.computerLevel ?? null,
    computers: fields.computers ?? [],
    banned: fields.banned ?? [],
    history: fields.history ?? [],
    sockets: [],
    botsAdded: false,
    nextRoundTimer: null,
    leaderActAtMs: Date.now(),
    leaderWaitFromMs: null,
    leaderPassTimer: null,
    ...roomMethods,
  };
}

/** A player's jumps of the hill, as the rules of the room read them. */
const jumpsOf = (player: FakePlayer) =>
  player.scores.map((score) => (score === null ? null : { ...score, inputs: "" }));

const roomMethods: Omit<FakeRoom, keyof RoomState> & ThisType<FakeRoom> = {
  clearLeaderPassTimer(): void {
    if (this.leaderPassTimer !== null) {
      clearTimeout(this.leaderPassTimer);
      this.leaderPassTimer = null;
    }
  },

  /** When an idle leader must pass the lead, or null while nobody waits for that. */
  leaderPassDue(): number | null {
    if (this.phase !== "lobby" && this.phase !== "finished") return null;
    const leader = this.hostId === null ? undefined : this.playerById(this.hostId);
    if (leader?.connected !== true) return null;
    const others = this.players.filter((player) => player.id !== leader.id && player.connected);
    if (others.length === 0 || others.some((player) => !player.ready)) return null;
    this.leaderWaitFromMs ??= Date.now();
    return Math.max(this.leaderWaitFromMs, this.leaderActAtMs) + this.world.leaderPassInMs;
  },

  scheduleLeaderPass(): void {
    this.clearLeaderPassTimer();
    const due = this.leaderPassDue();
    if (due === null) {
      this.leaderWaitFromMs = null;
      return;
    }
    if (due <= Date.now()) {
      this.passLeader();
      return;
    }
    this.leaderPassTimer = nodeSetTimeout(() => {
      this.leaderPassTimer = null;
      this.scheduleLeaderPass();
    }, due - Date.now());
    this.leaderPassTimer.unref();
  },

  passLeader(): void {
    const leader = this.hostId === null ? undefined : this.playerById(this.hostId);
    if (leader === undefined) return;
    const candidate = this.players.find((player) => player.id !== leader.id && player.connected);
    if (candidate === undefined) {
      this.leaderWaitFromMs = null;
      return;
    }
    this.setHost(candidate.id);
    this.leaderActAtMs = Date.now();
    this.leaderWaitFromMs = null;
    this.broadcastView();
    this.scheduleLeaderPass();
  },

  /** Lets this long go by for the room at once, so an idle leader's countdown is that much nearer its end. */
  elapse(ms: number): void {
    this.leaderActAtMs -= ms;
    if (this.leaderWaitFromMs !== null) this.leaderWaitFromMs -= ms;
    this.scheduleLeaderPass();
  },

  /** Ends the running round once no connected participant is left without a jump. */
  endRoundIfDone(): boolean {
    if (this.phase !== "round") return false;
    const pending = this.players.some(
      (player) =>
        player.joinsFromRound <= this.round &&
        (player.scores[roundOnHill(this.round) - 1] ?? null) === null &&
        player.connected,
    );
    if (pending) return false;
    this.endRound();
    return true;
  },

  playerByKey(key: string): FakePlayer | undefined {
    return this.players.find((player) => player.key === key);
  },

  playerById(id: string): FakePlayer | undefined {
    return this.players.find((player) => player.id === id);
  },

  playerByName(name: string): FakePlayer | undefined {
    return this.players.find((player) => player.name === name);
  },

  playerNumber(player: FakePlayer): number {
    const key = player.name.toLowerCase();
    let number = 0;
    for (const one of this.players) {
      if (one.name.toLowerCase() === key) number += 1;
      if (one === player) return number;
    }
    return number;
  },

  viewFor(viewerId: string): RoomView {
    return viewOfRoom(this, viewerId, (player) => this.playerNumber(player));
  },

  send(message: ServerMessage | string, exceptKey?: string): void {
    const text = typeof message === "string" ? message : JSON.stringify(message);
    for (const socket of this.sockets) {
      if (socket.key !== exceptKey) socket.route.send(text);
    }
  },

  broadcastView(): void {
    for (const socket of this.sockets) {
      socket.route.send(JSON.stringify({ type: "room", view: this.viewFor(socket.playerId) }));
    }
  },

  refuse(key: string, reason: string): void {
    this.sockets.find((one) => one.key === key)?.route.send(JSON.stringify({ type: "refused", reason }));
  },

  refuseRoute(route: WebSocketRoute, reason: string, code: number): void {
    route.send(JSON.stringify({ type: "refused", reason }));
    void route.close({ code, reason: "refused" });
  },

  addBots(): void {
    if (this.botsAdded || this.world.bots.length === 0) return;
    this.botsAdded = true;
    this.world.bots.forEach((name, index) => {
      this.players.push({
        id: `bot-${index + 1}`,
        key: `bot-key-${index + 1}`,
        name,
        host: false,
        ready: false,
        connected: true,
        silenced: false,
        phase: "gate",
        joinsFromRound: 1,
        scores: [null, null],
        jumpInputs: [null, null],
      });
    });
  },

  hello(target: string, route: WebSocketRoute, key: string, message: Record<string, unknown>): void {
    if (this.world.rooms.some((room) => room.id === target && room.access !== "open")) {
      this.refuseRoute(route, "notFound", 4006);
      return;
    }
    const id = playerIdOf(key);
    const existing = this.playerById(id);
    if (existing === undefined && this.players.length >= this.places) {
      this.refuseRoute(route, "full", 4006);
      return;
    }
    let player = existing;
    if (player === undefined) {
      player = {
        id,
        key,
        name: typeof message["name"] === "string" ? message["name"] : "?",
        host: this.hostId === null,
        ready: false,
        connected: true,
        silenced: false,
        phase: "gate",
        joinsFromRound: this.phase === "lobby" ? 1 : this.round + 1,
        scores: [null, null],
        jumpInputs: [null, null],
      };
      this.players.push(player);
      if (player.host) this.hostId = player.id;
    } else {
      player.connected = true;
      player.name = typeof message["name"] === "string" ? message["name"] : player.name;
    }
    this.sockets = this.sockets.filter((one) => one.key !== key);
    this.sockets.push({ route, key, playerId: player.id });
    this.world.sockets.push({ target, route });
    if (existing !== undefined) {
      for (const line of this.history) route.send(JSON.stringify(line));
    }
    this.addBots();
    this.broadcastView();
    this.endRoundIfDone();
    this.scheduleLeaderPass();
    this.world.onJoin?.(this, player);
  },

  disconnect(route: WebSocketRoute): void {
    this.sockets = this.sockets.filter((one) => one.route !== route);
  },

  remember(line: ChatLineMessage): void {
    this.history = [...this.history, line].slice(-ROOM.CHAT_HISTORY);
  },

  setHost(playerId: string): void {
    this.hostId = playerId;
    for (const player of this.players) player.host = player.id === this.hostId;
  },

  command(key: string, message: Record<string, unknown>): void {
    if (this.playerByKey(key) === undefined) return;
    const type = message["type"];
    if (type === "ready") this.commandReady(key, message);
    else if (type === "settings") this.commandSettings(key, message);
    else if (type === "start") this.commandStart(key);
    else if (type === "rematch") this.commandRematch(key);
    else if (type === "phase") this.commandPhase(key, message);
    else if (type === "jump") this.commandJump(key, message);
    else if (type === "chat") this.chat(key, message);
    else if (type === "leave") this.commandLeave(key);
    else if (type === "access") this.commandAccess(key, message);
    else if (type === "newCode") this.commandNewCode(key);
    else if (type === "places") this.commandPlaces(key, message);
    else if (type === "chatOn") this.commandChatOn(key, message);
    else if (type === "silence" || type === "unsilence") this.commandSilence(key, type, message);
    else if (type === "handOver") this.commandHandOver(key, message);
    else if (type === "remove" || type === "ban") this.commandRemove(key, type, message);
    else if (type === "unban") this.commandUnban(message);
  },

  requireHost(key: string): FakePlayer | null {
    const player = this.playerByKey(key);
    if (player === undefined) return null;
    if (player.id !== this.hostId) {
      this.refuse(key, "notHost");
      return null;
    }
    return player;
  },

  commandReady(key: string, message: Record<string, unknown>): void {
    const player = this.playerByKey(key);
    if (player === undefined) return;
    if (this.phase !== "lobby" && this.phase !== "finished") {
      this.refuse(key, "wrongPhase");
      return;
    }
    player.ready = message["ready"] === true;
    this.broadcastView();
    this.scheduleLeaderPass();
  },

  commandSettings(key: string, message: Record<string, unknown>): void {
    if (this.requireHost(key) === null) return;
    if (this.phase !== "lobby") {
      this.refuse(key, "wrongPhase");
      return;
    }
    const hillIds: unknown = message["hillIds"];
    if (!Array.isArray(hillIds) || hillIds.length === 0) return;
    if (this.world.settingsRefusal !== null) {
      const reason = this.world.settingsRefusal;
      this.world.settingsRefusal = null;
      this.refuse(key, reason);
      return;
    }
    this.hillIds = hillIds.map(String);
    this.doubleCup = message["doubleCup"] === true;
    this.leaderActAtMs = Date.now();
    this.broadcastView();
    this.scheduleLeaderPass();
  },

  commandStart(key: string): void {
    if (this.requireHost(key) === null) return;
    if (this.world.startRefusal !== null) {
      const reason = this.world.startRefusal;
      this.world.startRefusal = null;
      this.refuse(key, reason);
      return;
    }
    if (this.phase !== "lobby" && this.phase !== "between") {
      this.refuse(key, "wrongPhase");
      return;
    }
    const round = this.phase === "lobby" ? 1 : this.round + 1;
    if (this.phase === "between" && isLastRound(this, this.round)) {
      this.refuse(key, "wrongPhase");
      return;
    }
    this.startRound(round);
  },

  clearNextRoundTimer(): void {
    if (this.nextRoundTimer !== null) {
      clearTimeout(this.nextRoundTimer);
      this.nextRoundTimer = null;
    }
  },

  /** Starts a round of the room with a seed and times fixed for its whole length. */
  startRound(round: number): void {
    this.clearNextRoundTimer();
    this.clearLeaderPassTimer();
    this.leaderWaitFromMs = null;
    this.nextRoundAtMs = null;
    // The next hill opens with no jumps.
    if (round > 1 && roundOnHill(round) === 1) {
      for (const player of this.players) {
        player.scores = [null, null];
        player.jumpInputs = [null, null];
      }
    }
    this.phase = "round";
    this.round = round;
    this.roundSeed = round === 1 ? 1234 : 5678;
    this.roundStartsAtMs = Date.now();
    this.roundEndsAtMs = this.roundStartsAtMs + ROOM.ROUND_MS;
    for (const player of this.players) {
      player.phase = "gate";
      player.ready = false;
    }
    this.broadcastView();
  },

  /** Gives every player the place of the hill just over, by the room's own rule. */
  fixHillPlaces(): void {
    const placed = withHillPlaces(
      this.players.map((player) => ({ jumps: jumpsOf(player), hillPlaces: player.hillPlaces ?? [] })),
    );
    for (const [index, player] of this.players.entries()) player.hillPlaces = placed[index]?.hillPlaces ?? [];
  },

  /** Ends the running round, as the room does at its deadline or when everyone jumped. */
  endRound(): void {
    if (this.phase !== "round") return;
    this.clearLeaderPassTimer();
    this.leaderWaitFromMs = null;
    this.roundSeed = null;
    this.roundStartsAtMs = null;
    this.roundEndsAtMs = null;
    if (isLastRoundOfHill(this.round)) this.fixHillPlaces();
    if (isLastRound(this, this.round)) {
      this.clearNextRoundTimer();
      this.nextRoundAtMs = null;
      this.phase = "finished";
      this.broadcastView();
      return;
    }
    this.phase = "between";
    this.clearNextRoundTimer();
    // As the room decides it: after a hill nobody jumped the next one waits for the leader.
    const players = this.players.map((player) => ({ jumps: jumpsOf(player) }));
    const waits = nextRoundAt({ players, round: this.round }, Date.now()) === null;
    this.nextRoundAtMs = waits ? null : Date.now() + this.world.nextRoundInMs;
    if (!waits) {
      this.nextRoundTimer = nodeSetTimeout(() => {
        this.nextRoundTimer = null;
        if (this.phase !== "between" || isLastRound(this, this.round)) return;
        this.startRound(this.round + 1);
      }, this.world.nextRoundInMs);
      this.nextRoundTimer.unref();
    }
    this.broadcastView();
  },

  /** Starts the contest again with every jump cleared, from the end of the room. */
  commandRematch(key: string): void {
    if (this.requireHost(key) === null) return;
    if (this.phase !== "finished") {
      this.refuse(key, "wrongPhase");
      return;
    }
    this.clearNextRoundTimer();
    this.clearLeaderPassTimer();
    this.leaderWaitFromMs = null;
    this.leaderActAtMs = Date.now();
    this.nextRoundAtMs = null;
    this.phase = "lobby";
    this.round = 0;
    this.roundSeed = null;
    this.roundStartsAtMs = null;
    this.roundEndsAtMs = null;
    for (const player of this.players) {
      player.ready = false;
      player.joinsFromRound = 1;
      player.scores = [null, null];
      player.jumpInputs = [null, null];
      player.hillPlaces = [];
      player.phase = "gate";
    }
    this.broadcastView();
  },

  commandPhase(key: string, message: Record<string, unknown>): void {
    const player = this.playerByKey(key);
    if (player === undefined) return;
    if (this.phase !== "round") {
      this.refuse(key, "wrongPhase");
      return;
    }
    if (message["round"] !== this.round) {
      this.refuse(key, "wrongRound");
      return;
    }
    if (player.joinsFromRound > this.round) {
      this.refuse(key, "notParticipant");
      return;
    }
    if (this.roundEndsAtMs !== null && Date.now() >= this.roundEndsAtMs) {
      this.refuse(key, "late");
      return;
    }
    const phase = message["phase"];
    if (phase !== "gate" && phase !== "flying") return;
    player.phase = phase;
    this.broadcastView();
  },

  commandJump(key: string, message: Record<string, unknown>): void {
    const player = this.playerByKey(key);
    if (player === undefined) return;
    const round = message["round"];
    const inputs = typeof message["inputs"] === "string" ? message["inputs"] : "";
    if (typeof round !== "number" || round < 1) return;
    const jump = roundOnHill(round) - 1;
    if (player.jumpInputs[jump] === inputs) return;
    if (this.phase !== "round") {
      this.refuse(key, "wrongPhase");
      return;
    }
    if (round !== this.round) {
      this.refuse(key, "wrongRound");
      return;
    }
    if (player.joinsFromRound > this.round) {
      this.refuse(key, "notParticipant");
      return;
    }
    if (player.jumpInputs[jump] !== null) {
      this.refuse(key, "alreadyJumped");
      return;
    }
    if (this.roundEndsAtMs !== null && Date.now() >= this.roundEndsAtMs) {
      this.refuse(key, "late");
      return;
    }
    const hill = challengeHill(hillOfRound(this, round));
    if (hill === null || this.roundSeed === null) {
      this.refuse(key, "wrongPhase");
      return;
    }
    const checked = checkJump(hill, this.roundSeed, inputs);
    if (!checked.ok) {
      this.refuse(key, "badInputs");
      return;
    }
    player.jumpInputs[jump] = inputs;
    player.scores[jump] = {
      distanceM: checked.jump.distanceM,
      points: checked.jump.points,
      fell: checked.jump.fell,
    };
    player.phase = "gate";
    if (!this.endRoundIfDone()) this.broadcastView();
  },

  chat(key: string, message: Record<string, unknown>): void {
    const player = this.playerByKey(key);
    if (player === undefined) return;
    const text = typeof message["text"] === "string" ? message["text"].trim() : "";
    if (this.world.chatRefusal !== null) {
      const reason = this.world.chatRefusal;
      this.world.chatRefusal = null;
      this.refuse(key, reason);
      return;
    }
    if (!this.chatOn) {
      this.refuse(key, "chatOff");
      return;
    }
    if (player.silenced) {
      this.refuse(key, "silenced");
      return;
    }
    if (text === "") {
      this.refuse(key, "badText");
      return;
    }
    if (this.world.holdChat) {
      this.world.heldChats.push({ room: this, author: { id: player.id, name: player.name }, text });
      return;
    }
    this.world.say(this, { id: player.id, name: player.name }, text);
  },

  commandLeave(key: string): void {
    const player = this.playerByKey(key);
    if (player === undefined) return;
    this.players = this.players.filter((one) => one.key !== key);
    if (this.hostId === player.id) {
      this.hostId = this.players[0]?.id ?? null;
      this.leaderActAtMs = Date.now();
      this.leaderWaitFromMs = null;
    }
    if (!this.endRoundIfDone()) this.broadcastView();
    this.scheduleLeaderPass();
  },

  commandAccess(key: string, message: Record<string, unknown>): void {
    if (this.requireHost(key) === null || !isRoomAccess(message["access"])) return;
    if (this.world.accessRefusal !== null) {
      const reason = this.world.accessRefusal;
      this.world.accessRefusal = null;
      this.refuse(key, reason);
      return;
    }
    if (this.world.holdAccess) {
      this.world.heldAccess.push({ room: this, access: message["access"] });
      return;
    }
    this.access = message["access"];
    this.broadcastView();
  },

  commandNewCode(key: string): void {
    if (this.requireHost(key) === null) return;
    if (this.world.accessRefusal !== null) {
      const reason = this.world.accessRefusal;
      this.world.accessRefusal = null;
      this.refuse(key, reason);
      return;
    }
    this.code = CODES[this.world.codeSeq % CODES.length] ?? "ACDEFG";
    this.world.codeSeq += 1;
    this.broadcastView();
  },

  commandPlaces(key: string, message: Record<string, unknown>): void {
    if (this.requireHost(key) === null) return;
    const places = message["places"];
    if (typeof places !== "number" || places < 2 || places > 16 || places < this.players.length) {
      this.refuse(key, "badPlaces");
      return;
    }
    this.places = places;
    this.broadcastView();
  },

  commandChatOn(key: string, message: Record<string, unknown>): void {
    if (this.requireHost(key) === null || typeof message["on"] !== "boolean") return;
    this.chatOn = message["on"];
    if (!this.chatOn) this.history = [];
    this.broadcastView();
  },

  commandSilence(key: string, type: "silence" | "unsilence", message: Record<string, unknown>): void {
    if (this.requireHost(key) === null || typeof message["id"] !== "string") return;
    const target = this.playerById(message["id"]);
    if (target === undefined) {
      this.refuse(key, "notInRoom");
      return;
    }
    target.silenced = type === "silence";
    this.broadcastView();
  },

  commandHandOver(key: string, message: Record<string, unknown>): void {
    if (this.requireHost(key) === null || typeof message["id"] !== "string") return;
    const target = this.playerById(message["id"]);
    if (target === undefined) {
      this.refuse(key, "notInRoom");
      return;
    }
    if (!target.connected) {
      this.refuse(key, "notInRoom");
      return;
    }
    if (target.key === key) {
      this.refuse(key, "notSelf");
      return;
    }
    this.setHost(target.id);
    this.leaderActAtMs = Date.now();
    this.leaderWaitFromMs = null;
    this.broadcastView();
    this.scheduleLeaderPass();
  },

  commandRemove(key: string, type: "remove" | "ban", message: Record<string, unknown>): void {
    if (this.requireHost(key) === null || typeof message["id"] !== "string") return;
    const target = this.playerById(message["id"]);
    if (target === undefined) {
      this.refuse(key, "notInRoom");
      return;
    }
    if (target.key === key) {
      this.refuse(key, "notSelf");
      return;
    }
    for (const socket of this.sockets.filter((one) => one.playerId === target.id)) {
      socket.route.send(JSON.stringify({ type: "refused", reason: type === "remove" ? "removed" : "banned" }));
      void socket.route.close({ code: type === "remove" ? 4011 : 4012, reason: type });
    }
    this.sockets = this.sockets.filter((one) => one.playerId !== target.id);
    this.players = this.players.filter((player) => player.id !== target.id);
    if (type === "ban") {
      this.banned = [...this.banned, { id: target.id, name: target.name }];
      this.history = this.history.filter((line) => line.id !== target.id);
    }
    if (this.hostId === target.id) {
      this.hostId = this.players[0]?.id ?? null;
      this.leaderActAtMs = Date.now();
      this.leaderWaitFromMs = null;
    }
    if (!this.endRoundIfDone()) this.broadcastView();
    this.scheduleLeaderPass();
  },

  commandUnban(message: Record<string, unknown>): void {
    if (typeof message["id"] !== "string") return;
    this.banned = this.banned.filter((one) => one.id !== message["id"]);
    this.broadcastView();
  },

  removePlayer(playerId: string): void {
    const target = this.playerById(playerId);
    if (target === undefined) return;
    for (const socket of this.sockets.filter((one) => one.playerId === playerId)) {
      socket.route.send(JSON.stringify({ type: "refused", reason: "removed" }));
      void socket.route.close({ code: 4011, reason: "removed" });
    }
    this.sockets = this.sockets.filter((one) => one.playerId !== playerId);
    this.players = this.players.filter((player) => player.id !== playerId);
    if (this.hostId === playerId) {
      this.hostId = this.players[0]?.id ?? null;
      this.leaderActAtMs = Date.now();
      this.leaderWaitFromMs = null;
    }
    if (!this.endRoundIfDone()) this.broadcastView();
    this.scheduleLeaderPass();
  },

  dropSockets(): void {
    const sockets = [...this.sockets];
    this.sockets = [];
    for (const socket of sockets) void socket.route.close();
  },
};

function playerIdOf(key: string): string {
  return `p-${key.slice(-6)}`;
}

/** Whether a value is an access a room allows. */
export function isRoomAccess(value: unknown): value is RoomAccess {
  return typeof value === "string" && ROOM_ACCESS.some((access) => access === value);
}

export const CODES = ["EN4FR7", "DE4JA3", "PRTUVW", "XY3467", "ACDEFG", "QWERTY", "MNPQRT", "UVWXY3"];
