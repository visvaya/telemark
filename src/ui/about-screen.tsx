import { useRef, useState } from "react";
import { UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import { PrivacyText } from "./privacy-text";
import { typeset } from "./typeset";
import { GAME_VERSION } from "../game/version";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";

interface Props {
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

// Folded or not is remembered while the game is open.
let privacyFoldedBefore = false;

/** The section about the player's data, the longest of the screen, so it folds. */
function PrivacySection() {
  const [folded, setFolded] = useState(privacyFoldedBefore);
  const onToggle = () => {
    privacyFoldedBefore = !folded;
    setFolded(!folded);
  };
  return (
    <section className="how-to">
      <FoldHeading open={!folded} onToggle={onToggle}>
        {UI_TEXT.about.privacy.title}
      </FoldHeading>
      {!folded && <PrivacyText />}
    </section>
  );
}

/** What the game is, whose game it follows and who made both, opened from the main menu. */
export function AboutScreen({ onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  return (
    <ScreenFrame
      title={UI_TEXT.about.title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.version, value: GAME_VERSION }}
    >
      <dl className="how-to">
        {UI_TEXT.about.sections.map((section) => (
          <div key={section.title} className="how-to-step">
            <dt>{section.title}</dt>
            <dd>{typeset(section.text)}</dd>
          </div>
        ))}
      </dl>
      <PrivacySection />
      <div>
        <button type="button" className="row pixel-button main-action" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
