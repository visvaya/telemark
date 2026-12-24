import type { LanguageId } from "./language";
import type { Messages } from "./messages";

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
