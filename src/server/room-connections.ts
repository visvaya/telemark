import type { RoomEvent, RoomState } from "../multiplayer/room";

const withoutActivity = (state: RoomState): string => JSON.stringify({ ...state, lastActivityMs: 0 });

/** Whether an accepted event changed the lobby itself rather than only the activity time. */
export function isLobbyChange(state: RoomState, event: RoomEvent, next: RoomState): boolean {
  if (next === state) return false;
  const lobbyEvent =
    event.type === "ready" || event.type === "settings" || event.type === "start" || event.type === "rematch";
  if (!lobbyEvent) return false;
  if (state.phase !== "lobby" && state.phase !== "finished" && event.type !== "rematch") return false;
  return withoutActivity(state) !== withoutActivity(next);
}
