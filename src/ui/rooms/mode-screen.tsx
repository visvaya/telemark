import { useRef, useState } from "react";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
const M = () => ROOMS_TEXT.mode;
const R = () => ROOMS_TEXT;

interface Props {
  /** Whether a game of turns on this device is kept and can be gone on with. */
  turnsKept: boolean;
  onTurns: () => void;
  /** Goes on with the kept game of turns; says why it cannot instead. */
  onResumeTurns: () => string | null;
  onList: () => void;
  onMake: () => void;
  onJoin: () => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The choice of how to play with others: turns on one device, or side by side on devices of their own. */
export function ModeScreen({ turnsKept, onTurns, onResumeTurns, onList, onMake, onJoin, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [message, setMessage] = useState("");
  useEntryFocus(headingRef, focusOnEntry);
  const resume = () => {
    const refused = onResumeTurns();
    if (refused !== null) setMessage(refused);
  };
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: R().players, value: M().barValue }}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle">{M().turnsTitle}</h2>
        <p className="note">{M().turnsIntro}</p>
        <div className="rooms-actions">
          {turnsKept ? (
            <>
              <button type="button" className="row pixel-button main-action" onClick={resume}>
                {UI_TEXT.competition.resume}
              </button>
              <button type="button" className="row pixel-button" onClick={onTurns}>
                {M().turnsPick}
              </button>
            </>
          ) : (
            <button type="button" className="row pixel-button main-action" onClick={onTurns}>
              {M().turnsPick}
            </button>
          )}
        </div>
        <p className={message === "" ? "note" : "note error"} role="status">
          {message}
        </p>
        <h2 className="screen-subtitle">{M().subtitle}</h2>
        <p className="note">{M().intro}</p>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button" onClick={onList}>
            {M().list}
          </button>
          <button type="button" className="row pixel-button" onClick={onMake}>
            {M().make}
          </button>
          <button type="button" className="row pixel-button" onClick={onJoin}>
            {M().join}
          </button>
        </div>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
