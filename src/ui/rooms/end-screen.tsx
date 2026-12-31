import { useId, useRef, type ReactNode } from "react";
import type { EndReason } from "../../multiplayer/room-connection";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { canRetryEnd, endReasonText, needsNewerRelease } from "./end-reason";
const R = () => ROOMS_TEXT;

interface Props {
  reason: EndReason;
  bottom: { readonly name: string; readonly value: string };
  onBack: () => void;
  onRetry: () => void;
  updateNotice: ReactNode;
}

/** Why the room ended, with the way back and, where it makes sense, another try. */
export function EndScreen({ reason, bottom, onBack, onRetry, updateNotice }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reasonId = useId();
  useEntryFocus(headingRef, true);
  const retry = canRetryEnd(reason);
  return (
    <ScreenFrame title={UI_TEXT.menu.multiplayer} bottom={bottom}>
      <div className="rooms-stack">
        <h2 className="screen-subtitle" tabIndex={-1} ref={headingRef} aria-describedby={reasonId}>
          {R().room.endTitle}
        </h2>
        <p id={reasonId} className="note" role="status">
          {endReasonText(reason)}
        </p>
        {needsNewerRelease(reason) && updateNotice}
        <div className="rooms-actions">
          {retry && (
            <button type="button" className="row pixel-button main-action" onClick={onRetry}>
              {UI_TEXT.challenge.retry}
            </button>
          )}
          <button
            type="button"
            className={retry ? "row pixel-button" : "row pixel-button main-action"}
            onClick={onBack}
          >
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
