import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import type { RoomView } from "../../multiplayer/room-protocol";
import type { ChatRefusal } from "../../multiplayer/room-connection";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import {
  chatBlocked,
  chatEntryKeys,
  chatRefusalText,
  chatSenderName,
  chatSpeech,
  newChatEntries,
  noticeText,
  visibleChat,
  type ChatEntry,
} from "./chat-model";
import { clampChatDraft, playerNameOf } from "./names";
import { ownPlayerOf } from "./room-model";
import { roomName } from "./room-name";
const T = () => ROOMS_TEXT.chat;

interface Props {
  view: RoomView;
  chat: readonly ChatEntry[];
  hidden: ReadonlySet<string>;
  refusal: ChatRefusal | null;
  draft: string;
  onDraft: (text: string) => void;
  onSend: (text: string) => void;
  onOpenRules: () => void;
}

/** Says the lines of the chat as they come; it stands outside the chat's fold, so a folded chat is heard too. */
export function ChatSpeech({ view, chat, hidden }: Pick<Props, "view" | "chat" | "hidden">) {
  const entries = visibleChat(chat, hidden);
  const previous = useRef(entries);
  const [announcement, setAnnouncement] = useState({ text: "", seq: 0 });
  useEffect(() => {
    const fresh = newChatEntries(previous.current, entries);
    previous.current = entries;
    if (fresh.length > 0) {
      setAnnouncement((now) => ({
        text: fresh.map((entry) => chatSpeech(entry, view.players)).join(UI_TEXT.punctuation.sentenceGap),
        seq: now.seq + 1,
      }));
    }
  }, [entries, view.players]);
  return (
    <p className="sr-only rooms-chat-said" role="status" aria-live="polite">
      <span key={announcement.seq}>{announcement.text}</span>
    </p>
  );
}

/** The last lines of the chat, the field, and what takes the field's place when chat is off or silenced. */
export function ChatPanel({ view, chat, hidden, refusal, draft, onDraft, onSend, onOpenRules }: Props) {
  const fieldId = useId();
  const entries = visibleChat(chat, hidden);
  const keys = chatEntryKeys(entries);
  const own = ownPlayerOf(view);
  const blocked = chatBlocked(view, own);
  const blockedNote = blocked === null ? "" : blocked === "chatOff" ? T().off : T().silenced;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (text === "") return;
    onSend(text);
  };
  return (
    <div className="rooms-chat">
      <ul className="rooms-chat-lines">
        {entries.map((entry, index) => {
          const key = keys[index] ?? "";
          if (entry.type === "chat") {
            const sender = chatSenderName(entry, view.players);
            return (
              <li key={key} className="rooms-chat-line">
                <span className="rooms-chat-sender">{`${roomName(sender)}:`}</span>{" "}
                <span className="rooms-chat-text">{entry.text}</span>
              </li>
            );
          }
          const name = playerNameOf(view.players, entry.id, entry.name);
          return (
            <li key={key} className="rooms-chat-line rooms-chat-notice">
              {noticeText(entry, view.players, roomName(name))}
            </li>
          );
        })}
      </ul>
      {blocked === null && (
        <form onSubmit={submit}>
          <label className="sr-only" htmlFor={fieldId}>
            {T().field}
          </label>
          <input
            id={fieldId}
            className="contest-name-input rooms-chat-input"
            type="text"
            value={draft}
            placeholder={T().placeholder}
            ref={(input) => {
              input?.style.setProperty("--hint-chars", String(T().placeholder.length));
            }}
            spellCheck={false}
            autoCorrect="off"
            autoComplete="off"
            onChange={(event) => onDraft(clampChatDraft(event.currentTarget.value))}
          />
        </form>
      )}
      {/* On the page before the words, so that a change is said. */}
      <p className="note" role="status">
        {blockedNote}
      </p>
      <button type="button" className="row pixel-button small-button rooms-chat-rules" onClick={onOpenRules}>
        {T().rules}
      </button>
      {/* While the field is away its note says why, so a refusal of the last line would only repeat it. */}
      <div role="status">
        {blocked === null && refusal !== null && <p className="note error">{chatRefusalText(refusal)}</p>}
      </div>
    </div>
  );
}
