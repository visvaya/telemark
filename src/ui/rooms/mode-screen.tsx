import { useRef } from "react";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
const M = () => ROOMS_TEXT.mode;
const R = () => ROOMS_TEXT;

interface Props {
  onList: () => void;
  onMake: () => void;
  onJoin: () => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The ways into an online room, where everyone jumps at the same time on a device of their own. */
export function ModeScreen({ onList, onMake, onJoin, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: R().players, value: M().barValue }}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle">{M().subtitle}</h2>
        <p className="note">{M().intro}</p>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button main-action" onClick={onList}>
            {M().list}
          </button>
          <button type="button" className="row pixel-button" onClick={onMake}>
            {M().make}
          </button>
          <button type="button" className="row pixel-button" onClick={onJoin}>
            {M().join}
          </button>
        </div>
        <p className="note">{M().oneDevice}</p>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
