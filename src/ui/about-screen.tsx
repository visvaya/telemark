import { useRef } from "react";
import { GAME_VERSION } from "../game/version";
import { UI_TEXT } from "../text/ui-text";
import { ScreenFrame } from "./screen-frame";
import { typeset } from "./typeset";
import { useEntryFocus } from "./use-entry-focus";

interface Props {
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

/** What the game is, whose game it follows and who made both, opened from "More". */
export function AboutScreen({ onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  return (
    <ScreenFrame
      title={UI_TEXT.about.title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.version, value: GAME_VERSION }}
    >
      <dl className="info-list">
        {UI_TEXT.about.sections.map((section) => (
          <div key={section.title} className="info-entry">
            <dt>{section.title}</dt>
            <dd>{typeset(section.text)}</dd>
          </div>
        ))}
      </dl>
      <div className="screen-actions">
        <button type="button" className="row pixel-button main-action" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
