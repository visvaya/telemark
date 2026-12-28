import { useRef } from "react";
import type { Outfit } from "../game/outfit";
import { UI_TEXT } from "../text/ui-text";
import { OutfitEditor } from "./outfit-editor";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";

interface Props {
  outfit: Outfit;
  onChange: (outfit: Outfit) => void;
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

export function OutfitScreen({ outfit, onChange, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  return (
    <ScreenFrame
      title={UI_TEXT.outfit.title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.jumper, value: UI_TEXT.competition.playerName(1) }}
    >
      <OutfitEditor outfit={outfit} onChange={onChange} mainAction note={UI_TEXT.outfit.savedNote} />
      <div className="screen-actions">
        <button type="button" className="row pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
