/** A room code from a `#room=` link, with a number that changes for every new link. */
export interface RoomJoinLink {
  readonly code: string;
  readonly seq: number;
}
