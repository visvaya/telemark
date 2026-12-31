import type { ChatRefusal, RoomConnectionState } from "../../multiplayer/room-connection";
import type { ChatLineMessage, NoticeMessage, RoomPlayerView, RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT } from "../../text/ui-text";
import { playerNameOf } from "./names";
const N = () => ROOMS_TEXT.chat.notices;

export type ChatEntry = ChatLineMessage | NoticeMessage;

/** The chat lines left after hiding the messages of some players; notices always stay. */
export function visibleChat(chat: readonly ChatEntry[], hidden: ReadonlySet<string>): ChatEntry[] {
  return chat.filter((entry) => entry.type !== "chat" || !hidden.has(entry.id));
}

/** The sender of a chat line, with the number when names repeat in the room. */
export function chatSenderName(line: ChatLineMessage, players: readonly RoomPlayerView[]): string {
  return playerNameOf(players, line.id, line.name);
}

const NOTICE_TEXTS: Readonly<Record<NoticeMessage["kind"], (name: string) => string>> = {
  joined: (name) => N().joined(name),
  left: (name) => N().left(name),
  removed: (name) => N().removed(name),
  banned: (name) => N().banned(name),
  host: (name) => N().host(name),
};

/** A system notice worded in the player's language, with the name the room keeps. */
export function noticeText(
  notice: NoticeMessage,
  players: readonly RoomPlayerView[],
  name = playerNameOf(players, notice.id, notice.name),
): string {
  return NOTICE_TEXTS[notice.kind](name);
}

/** What a screen reader hears for one chat entry. */
export function chatSpeech(entry: ChatEntry, players: readonly RoomPlayerView[]): string {
  return entry.type === "chat" ? `${chatSenderName(entry, players)}: ${entry.text}` : noticeText(entry, players);
}

const REFUSAL_TEXTS: Readonly<Record<ChatRefusal, () => string>> = {
  chatTooFast: () => ROOMS_TEXT.chat.refusal.chatTooFast,
  silenced: () => ROOMS_TEXT.chat.silenced,
  chatOff: () => ROOMS_TEXT.chat.off,
  badText: () => ROOMS_TEXT.chat.refusal.badText,
};

/** Why a chat line was refused, as the field says it. */
export const chatRefusalText = (refusal: ChatRefusal): string => REFUSAL_TEXTS[refusal]();

/** What takes the place of the chat field: chat turned off, or this player silenced. */
export function chatBlocked(view: RoomView, own: RoomPlayerView | null): "chatOff" | "silenced" | null {
  if (!view.chatOn) return "chatOff";
  return own?.silenced === true ? "silenced" : null;
}

/** The entries that arrived after `previous`, by the identity of their entries as the store kept them. */
export function newChatEntries(previous: readonly ChatEntry[], current: readonly ChatEntry[]): readonly ChatEntry[] {
  if (previous.length === 0) return current;
  for (let at = previous.length - 1; at >= 0; at--) {
    const last = previous[at];
    if (last === undefined) continue;
    const found = current.lastIndexOf(last);
    if (found >= 0) return current.slice(found + 1);
  }
  return current;
}

/** A React key of each chat entry, unique also when the same notice or line repeats. */
export function chatEntryKeys(chat: readonly ChatEntry[]): readonly string[] {
  const seen = new Map<string, number>();
  return chat.map((entry) => {
    const base =
      entry.type === "chat"
        ? `chat-${entry.id}-${entry.number}-${entry.nowMs}`
        : `notice-${entry.kind}-${entry.id}-${entry.name}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return `${base}-${count}`;
  });
}

/** A chat line sent and not answered yet: its trimmed text, the own line before it and the socket generation it went on. */
export interface WaitingChat {
  readonly text: string;
  readonly baseOwnKey: string | null;
  readonly generation: number;
}

/** What the wait on one chat line comes to: whether it still waits, and the draft the field keeps. */
export interface ChatWait {
  readonly waiting: WaitingChat | null;
  readonly draft: string;
}

const ownChatKey = (line: ChatLineMessage): string => `${line.id}:${line.number}:${line.nowMs}`;

/** The key of the latest own chat line kept, or null when there is none. */
export function latestOwnLineKey(ownLines: readonly ChatLineMessage[]): string | null {
  const last = ownLines.at(-1);
  return last === undefined ? null : ownChatKey(last);
}

/**
 * Decides what happens to a chat line that waits for its answer from the connection: an own line newer than the
 * one before it clears the field when the draft still says the sent text; a refusal ends the wait and keeps the
 * draft; a reconnect that brings no own line ends the wait with the draft kept, while an outage keeps waiting.
 * A stored line whose echo was lost and which the replayed history lacks (over 30 newer lines, a player already
 * dropped, a restarted server) stays in the field and can be sent again.
 */
export function settleWaitingChat(
  waiting: WaitingChat | null,
  connection: Pick<RoomConnectionState, "phase" | "socket" | "generation">,
  ownLines: readonly ChatLineMessage[],
  refusal: ChatRefusal | null,
  draft: string,
): ChatWait {
  if (waiting === null) return { waiting: null, draft };
  if (connection.phase !== "inRoom" || connection.socket !== "open") return { waiting, draft };
  const ownKey = latestOwnLineKey(ownLines);
  if (ownKey !== null && ownKey !== waiting.baseOwnKey) {
    return { waiting: null, draft: draft.trim() === waiting.text ? "" : draft };
  }
  if (refusal !== null || connection.generation !== waiting.generation) return { waiting: null, draft };
  return { waiting, draft };
}
