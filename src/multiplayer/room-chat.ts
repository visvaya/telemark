import { findBlockedSpans, mergeSpans, type TextSpan } from "../challenge/name-check";
import type { ChatContent, RoomRefusal } from "./room-protocol";
import { ROOM } from "./room-rules";
import type { RoomEvent, RoomState } from "./room";

/** Whitespace controls become a space, so words on two lines do not run together; other controls go. */
const WHITESPACE_CONTROLS = /[\t\n\v\f\r\u0085]/gu;
/** Default ignorable characters, controls and U+2800 have nothing visible to show. */
const INVISIBLE = /[\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\u2800]/u;
/** Emoji bases and modifiers keep a variation selector and a joiner so emoji still look right. */
const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}]/u;
const MODIFIER = /\p{Emoji_Modifier}/u;
const WHITESPACE = /\s/u;
const LABEL_CHAR = /[\p{L}\p{M}\p{N}_-]/u;
const LETTER = /\p{L}/u;
const DIGIT = /^[0-9]$/;
const SCHEMES = ["https://", "http://", "ftp://"] as const;
const PATH_START: ReadonlySet<string> = new Set(["/", "?", "#"]);

const codePoints = (text: string): number => Array.from(text).length;

const isEmojiBase = (ch: string | undefined): boolean => ch !== undefined && EMOJI.test(ch);

/** Whether the last thing kept is an emoji, looking past modifiers and variation selectors. */
function endsWithEmoji(kept: readonly string[]): boolean {
  for (let at = kept.length - 1; at >= 0; at--) {
    const ch = kept[at] ?? "";
    if (ch === "\uFE0F" || MODIFIER.test(ch)) continue;
    return isEmojiBase(ch);
  }
  return false;
}

/** Keeps emoji selectors and joiners in place, dropping every other invisible character. */
function visibleChars(spaced: string): string[] {
  const chars = Array.from(spaced);
  const kept: string[] = [];
  for (const [index, ch] of chars.entries()) {
    if (ch === "\u200D") {
      if (endsWithEmoji(kept) && isEmojiBase(chars[index + 1])) kept.push(ch);
      continue;
    }
    if (INVISIBLE.test(ch)) {
      if (ch === "\uFE0F" && endsWithEmoji(kept)) kept.push(ch);
      continue;
    }
    kept.push(ch);
  }
  return kept;
}

/** The text as a single line of at most `ROOM.CHAT_MAX_CHARS` characters, without invisible characters. */
function cleanChatText(raw: string): string {
  const spaced = raw.replaceAll(WHITESPACE_CONTROLS, " ");
  const visible = visibleChars(spaced).join("").replaceAll(/\s+/gu, " ").trim();
  const chars = Array.from(visible);
  const cut = chars.length <= ROOM.CHAT_MAX_CHARS ? visible : chars.slice(0, ROOM.CHAT_MAX_CHARS).join("");
  return cut.trim();
}

/** One character of a folded text and the range of the original it came from. */
interface FoldedChar {
  readonly ch: string;
  readonly start: number;
  readonly end: number;
}

/** NFKC and small letters, keeping where every folded character came from. */
function foldAddress(text: string): FoldedChar[] {
  const folded: FoldedChar[] = [];
  let offset = 0;
  for (const original of text) {
    const end = offset + original.length;
    const normal = original.normalize("NFKC").toLowerCase();
    for (const ch of normal) folded.push({ ch, start: offset, end });
    offset = end;
  }
  return folded;
}

const spanOf = (chars: readonly FoldedChar[], start: number, end: number): TextSpan => ({
  start: chars[start]?.start ?? 0,
  end: chars[end - 1]?.end ?? 0,
});

interface LabelChain {
  readonly labels: readonly string[];
  readonly end: number;
}

/** Reads labels in any script separated by single dots, starting at `start`. */
function labelChain(chars: readonly FoldedChar[], start: number): LabelChain {
  const labels: string[] = [];
  let at = start;
  while (at < chars.length) {
    const labelStart = at;
    while (at < chars.length && LABEL_CHAR.test(chars[at]?.ch ?? "")) at++;
    if (at === labelStart) break;
    labels.push(
      chars
        .slice(labelStart, at)
        .map((one) => one.ch)
        .join(""),
    );
    const after = chars[at + 1];
    if (chars[at]?.ch !== "." || after === undefined || !LABEL_CHAR.test(after.ch)) break;
    at += 1;
  }
  return { labels, end: at };
}

const isDomain = (labels: readonly string[]): boolean => {
  const last = labels.at(-1) ?? "";
  return labels.length >= 2 && LETTER.test(last) && codePoints(last) >= 2;
};

const isIpv4 = (labels: readonly string[]): boolean =>
  labels.length === 4 && labels.every((label) => /^[0-9]{1,3}$/.test(label) && Number(label) <= 255);

const isLocalChar = (ch: string): boolean => LABEL_CHAR.test(ch) || ch === "." || ch === "%" || ch === "+";

const hasSchemeAt = (chars: readonly FoldedChar[], at: number): boolean =>
  SCHEMES.some((scheme) => Array.from(scheme).every((ch, offset) => chars[at + offset]?.ch === ch));

const atBoundary = (chars: readonly FoldedChar[], at: number): boolean =>
  at === 0 || !LABEL_CHAR.test(chars[at - 1]?.ch ?? "");

/** Extends an address over its port and path, query or fragment. */
function addressEnd(chars: readonly FoldedChar[], start: number): number {
  let at = start;
  if (chars[at]?.ch === ":") {
    let end = at + 1;
    while (DIGIT.test(chars[end]?.ch ?? "")) end++;
    if (end > at + 1) at = end;
  }
  if (PATH_START.has(chars[at]?.ch ?? "")) {
    while (at < chars.length && !WHITESPACE.test(chars[at]?.ch ?? "")) at++;
  }
  return at;
}

/** Spans of e-mail addresses, scheme URLs, domains and IP addresses, found on the folded text. */
function addressSpans(text: string): TextSpan[] {
  const chars = foldAddress(text);
  const spans: TextSpan[] = [];
  let at = 0;
  while (at < chars.length) {
    const ch = chars[at]?.ch ?? "";
    if (hasSchemeAt(chars, at) && atBoundary(chars, at)) {
      let end = at + 1;
      while (end < chars.length && !WHITESPACE.test(chars[end]?.ch ?? "")) end++;
      spans.push(spanOf(chars, at, end));
      at = end;
      continue;
    }
    if (ch === "@") {
      let localStart = at;
      while (localStart > 0 && isLocalChar(chars[localStart - 1]?.ch ?? "")) localStart--;
      const chain = labelChain(chars, at + 1);
      if (localStart < at && chain.labels.length >= 2) {
        spans.push(spanOf(chars, localStart, chain.end));
        at = chain.end;
        continue;
      }
      at++;
      continue;
    }
    if (!LABEL_CHAR.test(ch)) {
      at++;
      continue;
    }
    const chain = labelChain(chars, at);
    if (isDomain(chain.labels) || isIpv4(chain.labels)) {
      const end = addressEnd(chars, chain.end);
      spans.push(spanOf(chars, at, end));
      at = end;
      continue;
    }
    at = Math.max(chain.end, at + 1);
  }
  return spans;
}

function redactSpans(text: string, spans: readonly TextSpan[]): string {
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
  return redactSpans(text, mergeSpans([...findBlockedSpans(text), ...addressSpans(text)]));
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
