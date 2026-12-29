import type { RoomEvent, RoomState } from "../multiplayer/room";
import { isLobbyEvent } from "../multiplayer/room-tools";

const withoutActivity = (state: RoomState): string => JSON.stringify({ ...state, lastActivityMs: 0 });

/** Whether an accepted event changed the lobby itself rather than only the activity time. */
export function isLobbyChange(state: RoomState, event: RoomEvent, next: RoomState): boolean {
  if (next === state) return false;
  if (!isLobbyEvent(event.type)) return false;
  return withoutActivity(state) !== withoutActivity(next);
}
