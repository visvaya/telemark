import { UI_TEXT } from "../text/ui-text";

/**
 * The local time of a moment, as the challenge writes the end of its day: the hour and its minutes, without
 * seconds. The time zone is the player's, since `endsAtMs` names the same moment for everyone.
 */
export function localTime(ms: number): string {
  return new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { hour: "numeric", minute: "2-digit" }).format(ms);
}

/** The bottom bar of the challenge: what is next, or that the server cannot be reached. */
export function dayBar(offline: boolean, endsAtMs: number | null): { name: string; value: string } {
  if (offline) return { name: UI_TEXT.screenBar.state, value: UI_TEXT.screenBar.offline };
  return {
    name: UI_TEXT.screenBar.newHill,
    value: endsAtMs === null ? "" : UI_TEXT.screenBar.atTime(localTime(endsAtMs)),
  };
}
