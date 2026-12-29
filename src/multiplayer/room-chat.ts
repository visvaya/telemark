import { findBlockedSpans } from "../challenge/name-check";
import type { ChatContent, RoomRefusal } from "./room-protocol";
import { ROOM } from "./room-rules";
import type { RoomEvent, RoomState } from "./room";

/** Whitespace controls become a space, so words on two lines do not run together; other controls go. */
const WHITESPACE_CONTROLS = /[\t\n\v\f\r\u0085]/gu;
/** Control, format (bidirectional and zero-width) and lone surrogate characters are removed. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\u034F]/gu;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/gu;
const SCHEME_URL = /\b(?:https?|ftp):\/\/[^\s]+/giu;
const BARE_ADDRESS = /\b(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?:[/?#][^\s]*)?/gu;

const codePoints = (text: string): number => Array.from(text).length;

/** The text as a single line of at most `ROOM.CHAT_MAX_CHARS` characters, without invisible characters. */
function cleanChatText(raw: string): string {
  const spaced = raw.replaceAll(WHITESPACE_CONTROLS, " ");
  const visible = spaced.replaceAll(INVISIBLE, "").replaceAll(/\s+/gu, " ").trim();
  const chars = Array.from(visible);
  return chars.length <= ROOM.CHAT_MAX_CHARS ? visible : chars.slice(0, ROOM.CHAT_MAX_CHARS).join("");
}

interface Span {
  start: number;
  end: number;
}

function addressSpans(text: string): Span[] {
  const spans: Span[] = [];
  for (const pattern of [EMAIL, SCHEME_URL, BARE_ADDRESS]) {
    for (const match of text.matchAll(pattern)) {
      spans.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  return spans;
}

function redactSpans(text: string, spans: readonly Span[]): string {
  let out = "";
  let at = 0;
  for (const span of spans) {
    out += text.slice(at, span.start);
    out += "*".repeat(codePoints(text.slice(span.start, span.end)));
    at = span.end;
  }
  return out + text.slice(at);
}

/** Replaces forbidden words and addresses of pages and mail with asterisks, keeping the line. */
function redactChatText(text: string): string {
  const spans = [...findBlockedSpans(text), ...addressSpans(text)].toSorted(
    (a, b) => a.start - b.start || a.end - b.end,
  );
  const merged: Span[] = [];
  for (const span of spans) {
    const last = merged.at(-1);
    if (last !== undefined && span.start <= last.end) {
      merged[merged.length - 1] = { start: last.start, end: Math.max(last.end, span.end) };
    } else {
      merged.push(span);
    }
  }
  return redactSpans(text, merged);
}

/** The line a chat message becomes, or null when nothing visible is left. */
function prepareChatText(raw: string): string | null {
  const cleaned = cleanChatText(raw);
  if (cleaned === "") return null;
  return redactChatText(cleaned);
}

export interface ChatDecision {
  state: RoomState;
  refused: RoomRefusal | null;
  chat?: ChatContent;
}

/** Checks a chat message: every phase, only a connected player, chat on, not silenced and visible text. */
export function chatEvent(state: RoomState, event: Extract<RoomEvent, { type: "chat" }>): ChatDecision {
  const player = state.players.find((one) => one.id === event.player);
  if (player?.connected !== true) return { state, refused: "notInRoom" };
  if (!state.chatOn) return { state, refused: "chatOff" };
  if (state.silenced.includes(player.id)) return { state, refused: "silenced" };
  const text = prepareChatText(event.text);
  if (text === null) return { state, refused: "badText" };
  return { state, refused: null, chat: { id: player.shortId, name: player.name, text } };
}
