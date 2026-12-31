import type { Translated } from "./messages";
import type { rooms } from "./rooms/pl";

/** What the room catalog of every language holds. */
export type RoomsMessages = Translated<typeof rooms>;
