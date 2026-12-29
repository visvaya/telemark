import type { ListedRoomView, SettleAnswer, SettleWant } from "../multiplayer/room-list";

/** The fixed name of the one object that keeps the list and the codes of all rooms. */
export const ROOM_LIST_NAME = "rooms-list";

/** One active room of a key, as the code claims keep it. */
export interface OwnedRoom {
  roomId: string;
  code: string;
}

/** The list object as rooms and the API reach it, in another object and therefore asynchronously. */
export interface RemoteRoomList {
  /** Makes the list say exactly this of one room, or that it is gone, in one synchronous commit. */
  settle: (want: SettleWant, nowMs: number) => Promise<SettleAnswer>;
  /** The room that an active code names, or null. */
  resolveCode: (code: string, nowMs: number) => Promise<string | null>;
  /** The open room that a list id names, or null for a closed or unknown one. */
  resolveOpen: (listId: string, nowMs: number) => Promise<string | null>;
  /** The active rooms made with one key. */
  ownedBy: (owner: string, nowMs: number) => Promise<OwnedRoom[]>;
  /** The listed rooms as everybody sees them. */
  rooms: (nowMs: number) => Promise<ListedRoomView[]>;
}
