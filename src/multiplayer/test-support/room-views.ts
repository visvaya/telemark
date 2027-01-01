import type { RoomPlayerView, RoomView } from "../room-protocol";

export function playerOf(overrides: Partial<RoomPlayerView> = {}): RoomPlayerView {
  return {
    id: "p1",
    name: "Ala",
    number: 1,
    host: true,
    ready: false,
    connected: true,
    joinsFromRound: 1,
    phase: null,
    scores: [null, null],
    totalPoints: 0,
    place: null,
    cupPoints: 0,
    cupPlace: null,
    lastCupPoints: 0,
    own: true,
    silenced: false,
    ...overrides,
  };
}

export function viewOf(overrides: Partial<RoomView> = {}, own: Partial<RoomPlayerView> = {}): RoomView {
  return {
    code: "ACDEFG",
    access: "hidden",
    name: null,
    places: 8,
    chatOn: true,
    listId: null,
    phase: "lobby",
    round: 0,
    hillIds: ["own-15"],
    doubleCup: false,
    hillId: "own-15",
    hostId: "p1",
    leaderUntilMs: null,
    nextRoundAtMs: null,
    banned: [],
    seed: null,
    roundStartsAtMs: null,
    roundEndsAtMs: null,
    nowMs: 0,
    ended: false,
    players: [playerOf(own)],
    computerLevel: null,
    computers: [],
    ...overrides,
  };
}
