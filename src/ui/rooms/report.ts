import type { ChatLineMessage } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import type { ChatEntry } from "./chat-model";

/** The one contact address of the game, used in the chat rules and in a message report. */
export const CONTACT_ADDRESS = "visvaya@disroot.org";

/** The UTC time of a report, written in a form every mail program shows alike. */
export const formatReportTime = (nowMs: number): string => new Date(nowMs).toISOString();

/** The player's local hour and minute of a report, as the list of lines shows it. */
export const formatReportClock = (nowMs: number): string =>
  new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { hour: "numeric", minute: "2-digit" }).format(nowMs);

/** The last lines of one person that a player may choose to report. */
export function reportableLines(chat: readonly ChatEntry[], id: string): ChatLineMessage[] {
  return chat.filter((entry): entry is ChatLineMessage => entry.type === "chat" && entry.id === id);
}

/** A one-line field: control characters and line breaks never reach the mail link's fields. */
function oneLine(text: string): string {
  let clean = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    clean += code < 0x20 || code === 0x7f ? " " : ch;
  }
  return clean.trim();
}

/** A `mailto:` link with the room, sender, time and line; nothing is sent by the game itself. */
export function reportMailto(fields: {
  readonly code: string;
  readonly senderName: string;
  readonly line: string;
  readonly time: string;
}): string {
  const code = oneLine(fields.code);
  const senderName = oneLine(fields.senderName);
  const time = oneLine(fields.time);
  const line = oneLine(fields.line);
  const subject = ROOMS_TEXT.report.subject(code);
  const body = ROOMS_TEXT.report.body(code, senderName, time, line);
  return `mailto:${CONTACT_ADDRESS}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
