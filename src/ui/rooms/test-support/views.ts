import type { RoomPlayerView, RoomView } from "../../../multiplayer/room-protocol";
import { playerOf as sharedPlayerOf, viewOf as sharedViewOf } from "../../../multiplayer/test-support/room-views";

export function playerOf(overrides: Partial<RoomPlayerView> = {}): RoomPlayerView {
  return sharedPlayerOf({
    id: "one",
    name: "Ala",
    host: false,
    own: false,
    ...overrides,
  });
}

export function viewOf(overrides: Partial<RoomView> = {}): RoomView {
  const own = sharedPlayerOf({ id: "me", name: "Ala", own: true, host: true });
  return sharedViewOf({
    code: "ACDEFG",
    access: "open",
    listId: "a".repeat(32),
    hillId: "own-3",
    hostId: "me",
    nowMs: 1_000,
    players: [own],
    ...overrides,
  });
}
