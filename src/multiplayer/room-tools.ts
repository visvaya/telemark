import { withLeader } from "./room-leader";
import type { RoomRefusal } from "./room-protocol";
import { ROOM } from "./room-rules";
import type { RoomEvent, RoomPlayer, RoomState } from "./room";

export interface ToolDecision {
  state: RoomState;
  refused: RoomRefusal | null;
}

const LOBBY_EVENTS: ReadonlySet<RoomEvent["type"]> = new Set([
  "ready",
  "settings",
  "start",
  "rematch",
  "access",
  "newCode",
  "remove",
  "ban",
  "unban",
  "chatOn",
  "silence",
  "unsilence",
  "handOver",
  "places",
]);

/** Whether an accepted event of this kind changes the lobby itself and is an act of the leader. */
export const isLobbyEvent = (type: RoomEvent["type"]): boolean => LOBBY_EVENTS.has(type);

const connectedPlayer = (state: RoomState, id: string): RoomPlayer | null => {
  const player = state.players.find((one) => one.id === id);
  return player?.connected === true ? player : null;
};

/** The target of a leader's tool addressed by short id; refuses one who is not in the room or is the leader. */
export function targetPlayer(
  state: RoomState,
  actor: string,
  shortId: string,
): { player: RoomPlayer } | { refused: RoomRefusal } {
  if (connectedPlayer(state, actor) === null) return { refused: "notInRoom" };
  if (state.hostId !== actor) return { refused: "notHost" };
  const target = state.players.find((player) => player.shortId === shortId);
  if (target === undefined) return { refused: "notInRoom" };
  if (target.id === actor) return { refused: "notSelf" };
  return { player: target };
}

const activityRenewed = (state: RoomState, nowMs: number): RoomState =>
  nowMs - state.lastActivityMs >= ROOM.ACTIVITY_RENEW_MS ? { ...state, lastActivityMs: nowMs } : state;

function ifLeader(state: RoomState, event: { player: string }): RoomRefusal | null {
  if (connectedPlayer(state, event.player) === null) return "notInRoom";
  if (state.hostId !== event.player) return "notHost";
  return null;
}

export function chatOnEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "chatOn" }>,
  nowMs: number,
): ToolDecision {
  const denied = ifLeader(state, event);
  if (denied !== null) return { state, refused: denied };
  if (state.chatOn === event.on) return { state, refused: null };
  return { state: activityRenewed({ ...state, chatOn: event.on }, nowMs), refused: null };
}

export function silenceEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "silence" }>,
  nowMs: number,
): ToolDecision {
  const target = targetPlayer(state, event.player, event.id);
  if ("refused" in target) return { state, refused: target.refused };
  if (state.silenced.includes(target.player.id)) return { state, refused: null };
  const kept =
    state.silenced.length >= ROOM.MAX_SILENCED
      ? state.silenced.slice(state.silenced.length - ROOM.MAX_SILENCED + 1)
      : state.silenced;
  return { state: activityRenewed({ ...state, silenced: [...kept, target.player.id] }, nowMs), refused: null };
}

export function unsilenceEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "unsilence" }>,
  nowMs: number,
): ToolDecision {
  const target = targetPlayer(state, event.player, event.id);
  if ("refused" in target) return { state, refused: target.refused };
  if (!state.silenced.includes(target.player.id)) return { state, refused: null };
  return {
    state: activityRenewed({ ...state, silenced: state.silenced.filter((id) => id !== target.player.id) }, nowMs),
    refused: null,
  };
}

export function handOverEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "handOver" }>,
  nowMs: number,
): ToolDecision {
  const target = targetPlayer(state, event.player, event.id);
  if ("refused" in target) return { state, refused: target.refused };
  if (!target.player.connected) return { state, refused: "notInRoom" };
  return {
    state: activityRenewed(withLeader(state, target.player.id, nowMs, { clearClaims: true }), nowMs),
    refused: null,
  };
}

export function placesEvent(
  state: RoomState,
  event: Extract<RoomEvent, { type: "places" }>,
  nowMs: number,
): ToolDecision {
  const denied = ifLeader(state, event);
  if (denied !== null) return { state, refused: denied };
  if (state.phase !== "lobby") return { state, refused: "wrongPhase" };
  const { places } = event;
  if (!Number.isInteger(places) || places < ROOM.MIN_PLACES || places > ROOM.MAX_PLAYERS) {
    return { state, refused: "badPlaces" };
  }
  if (places < state.players.length) return { state, refused: "badPlaces" };
  if (places === state.places) return { state, refused: null };
  return { state: activityRenewed({ ...state, places }, nowMs), refused: null };
}
