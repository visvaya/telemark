import { useRef } from "react";
import { GAME_VERSION } from "../game/version";
import { UI_TEXT } from "../text/ui-text";
import { PrivacyText } from "./privacy-text";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";

interface Props {
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The whole text about the player's data, as a screen of its own opened from "More". */
export function PrivacyScreen({ onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  return (
    <ScreenFrame
      title={UI_TEXT.about.privacy.title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.version, value: GAME_VERSION }}
    >
      <PrivacyText />
      <div className="screen-actions">
        <button type="button" className="row pixel-button main-action" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
