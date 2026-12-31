import type { LanguageId } from "./language";
import type { Messages } from "./messages";
import type { RoomsMessages } from "./rooms-messages";

/**
 * Every text the player sees or hears, in the language shown; each language has its own catalog in locales/.
 * Nothing is set until a catalog has been loaded, and another one may replace it while the game runs: read a text
 * when it is shown, never when a module is imported (ui-text.test.ts looks for that).
 */
export let UI_TEXT: Messages;

/** The language of UI_TEXT. */
export let UI_LANGUAGE: LanguageId;

export function setTexts(language: LanguageId, messages: Messages): void {
  UI_LANGUAGE = language;
  UI_TEXT = messages;
}

/**
 * Every text of the multiplayer rooms, in the language shown. Set along with the rooms module: the page loads
 * the file when the rooms open, and the service worker keeps all of them for playing without a network. Another
 * language may replace the texts while the rooms stay open, so a room screen reads a text when it is shown and
 * never when a module is imported.
 */
export let ROOMS_TEXT: RoomsMessages;

/** Sets the texts of the rooms. */
export function setRoomsTexts(rooms: RoomsMessages): void {
  ROOMS_TEXT = rooms;
}
