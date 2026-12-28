import type { ClaimOutcome, ListedRoom, ListedRoomView } from "../multiplayer/room-list";

/** The fixed name of the one object that keeps the list and the codes of all rooms. */
export const ROOM_LIST_NAME = "rooms-list";

/** One active room of a key, as the code claims keep it. */
export interface OwnedRoom {
  roomId: string;
  code: string;
}

/** One room's report to the list; `renew` only refreshes the row's time. */
export interface ListReport {
  row: ListedRoom;
  renew: boolean;
}

/** The list object as rooms and the API reach it, in another object and therefore asynchronously. */
export interface RemoteRoomList {
  /** Claims a code and, for a listed room, reserves its row in one step. */
  claimRoom: (input: {
    roomId: string;
    code: string;
    owner: string;
    listed: ListedRoom | null;
    nowMs: number;
  }) => Promise<ClaimOutcome>;
  /** Retires a room's code for a day and removes its listed row. */
  releaseRoom: (roomId: string, code: string, nowMs: number) => Promise<void>;
  /** Retires the old code and gives the room a fresh one in one step; null when the old one is not the room's. */
  /** Uses the first candidate that no claim blocks, retiring the old code; null when none is free or the old one is not the room's. */
  replaceCode: (
    roomId: string,
    oldCode: string,
    candidates: readonly string[],
    nowMs: number,
  ) => Promise<string | null>;
  /** Puts the old code back and retires a replacement the room did not apply. */
  undoReplaceCode: (roomId: string, oldCode: string, newCode: string, nowMs: number) => Promise<void>;
  /** Retires a claimed code the room did not apply, without bringing an older code back. */
  retireCode: (roomId: string, code: string, nowMs: number) => Promise<void>;
  /** The room that an active code names, or null. */
  resolveCode: (code: string, nowMs: number) => Promise<string | null>;
  /** The open room that a list id names, or null for a closed or unknown one. */
  resolveOpen: (listId: string, nowMs: number) => Promise<string | null>;
  /** The active rooms made with one key. */
  ownedBy: (owner: string, nowMs: number) => Promise<OwnedRoom[]>;
  /** Places a placeholder row for a newly listed room; false when the list is full. */
  reserveListing: (row: ListedRoom, nowMs: number) => Promise<boolean>;
  /** Writes a room's row, or rejects it with `listFull` when the list has no room. */
  report: (report: ListReport, nowMs: number) => Promise<"ok" | "listFull">;
  /** Removes a room's listed row. */
  removeListing: (roomId: string, nowMs: number) => Promise<void>;
  /** The listed rooms as everybody sees them. */
  rooms: (nowMs: number) => Promise<ListedRoomView[]>;
}
