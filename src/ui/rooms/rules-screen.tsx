import { useId, useRef } from "react";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { ReconnectingNote } from "./phase-note";
import { CONTACT_ADDRESS } from "./report";
const R = () => ROOMS_TEXT;

/** The rules of the chat, shown before a player's first line of a visit and reachable from the chat. */
export function RulesScreen({ onAccept, reconnecting }: { onAccept: () => void; reconnecting: boolean }) {
  const acceptRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  useEntryFocus(acceptRef, true);
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      bottom={{ name: R().room.chat, value: R().rules.barValue }}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle" id={headingId}>
          {R().chat.rules}
        </h2>
        <p className="note">{R().rules.p1}</p>
        <p className="note">{R().rules.p2}</p>
        <p className="note">{R().rules.p3}</p>
        <h2 className="screen-subtitle">{R().rules.helpTitle}</h2>
        <p className="note">{R().rules.help}</p>
        <p className="note rooms-contact">{R().rules.contact(CONTACT_ADDRESS)}</p>
        <div className="rooms-actions">
          <button
            type="button"
            className="row pixel-button main-action"
            ref={acceptRef}
            aria-describedby={headingId}
            onClick={onAccept}
          >
            {R().rules.accept}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
