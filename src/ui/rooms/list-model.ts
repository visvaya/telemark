import type { ListedRoomView } from "../../multiplayer/room-list";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { hillLabelOf } from "./room-model";
const T = () => ROOMS_TEXT.list;

/** What pressing a row of the list does: join that room, go to the code screen, or nothing when full. */
type RoomListAction = "join" | "code" | "full";

/** One row of the list of rooms, with the words a screen shows and what a press does. */
export interface RoomListRow {
  readonly id: string;
  readonly name: string;
  readonly leader: string;
  readonly hill: string;
  readonly players: string;
  readonly state: string;
  readonly full: boolean;
  readonly action: RoomListAction;
}

/**
 * The rows of the list: an open room is joined by its list id, a closed one goes to the code screen.
 * @internal Exported for tests; roomListRows uses it in this module.
 */
export function roomListRow(room: ListedRoomView): RoomListRow {
  const full = room.players >= room.places;
  const state = full
    ? T().full
    : room.access === "closed"
      ? T().byCode
      : room.state === "waiting"
        ? ROOMS_TEXT.state.waiting
        : ROOMS_TEXT.state.jumping;
  return {
    id: room.id,
    name: room.name ?? room.hostName ?? T().roomFallback,
    leader: room.hostName ?? T().leaderFallback,
    hill:
      room.hillCount > 1
        ? `${hillLabelOf(room.hillId)}${UI_TEXT.punctuation.list}${UI_TEXT.competition.eventCount(room.hillCount)}`
        : hillLabelOf(room.hillId),
    players: T().playersCount(room.players, room.places),
    state,
    full,
    action: full ? "full" : room.access === "open" ? "join" : "code",
  };
}

export const roomListRows = (rooms: readonly ListedRoomView[]): RoomListRow[] => rooms.map(roomListRow);
