import type { ClientError } from "../../challenge/challenge-client";
import type { RoomRefusal } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";

/** Why making a room failed, in words the player can act on. */
export function makeRoomErrorText(error: ClientError): string {
  const errors = UI_TEXT.challenge.errors;
  if (error === "offline") return errors.offline;
  if (error === "tooMany") return errors.tooMany;
  if (error === "inRoom") return ROOMS_TEXT.make.inRoom;
  if (error === "listFull") return ROOMS_TEXT.make.listFull;
  if (error === "dayFull") return ROOMS_TEXT.make.dayFull;
  if (error === "badName") return ROOMS_TEXT.make.badName;
  return ROOMS_TEXT.make.failed;
}

/** Why a change of the room was refused, as its settings screen says it. */
export function roomRefusalText(reason: RoomRefusal): string {
  return reason === "tooOften" ? ROOMS_TEXT.settings.tooOften : ROOMS_TEXT.settings.failed;
}
