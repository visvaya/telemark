import { useRef } from "react";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ChoiceRow } from "../abandon-question";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { ReconnectingNote } from "./phase-note";
const R = () => ROOMS_TEXT;

interface Props {
  title: string;
  notes: readonly string[];
  confirm: string;
  safe: string;
  code: string;
  onConfirm: () => void;
  onCancel: () => void;
  reconnecting: boolean;
}

/** A question before leaving or acting on someone: a whole screen, with the focus on the safe answer. */
export function QuestionScreen({ title, notes, confirm, safe, code, onConfirm, onCancel, reconnecting }: Props) {
  const safeRef = useRef<HTMLButtonElement>(null);
  useEntryFocus(safeRef, true);
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      bottom={{ name: R().list.roomFallback, value: code }}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
    >
      <div className="rooms-stack" role="group" aria-labelledby="rooms-question-title">
        <h2 className="screen-subtitle" id="rooms-question-title">
          {title}
        </h2>
        <div id="rooms-question-notes">
          {notes.map((note) => (
            <p key={note} className="note">
              {note}
            </p>
          ))}
        </div>
        <div className="rooms-actions">
          <ChoiceRow label={safe} main buttonRef={safeRef} describedBy="rooms-question-notes" onClick={onCancel} />
          <ChoiceRow label={confirm} onClick={onConfirm} />
        </div>
      </div>
    </ScreenFrame>
  );
}
