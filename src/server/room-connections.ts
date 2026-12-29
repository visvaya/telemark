import type { RoomEvent, RoomState } from "../multiplayer/room";

const withoutActivity = (state: RoomState): string => JSON.stringify({ ...state, lastActivityMs: 0 });

/** Whether an accepted event changed the lobby itself rather than only the activity time. */
export function isLobbyChange(state: RoomState, event: RoomEvent, next: RoomState): boolean {
  if (next === state) return false;
  const lobbyEvent =
    event.type === "ready" ||
    event.type === "settings" ||
    event.type === "start" ||
    event.type === "rematch" ||
    event.type === "access" ||
    event.type === "newCode" ||
    event.type === "remove" ||
    event.type === "ban" ||
    event.type === "unban";
  if (!lobbyEvent) return false;
  return withoutActivity(state) !== withoutActivity(next);
}
