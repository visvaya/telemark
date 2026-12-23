import { useRef } from "react";
import type { Outfit } from "../game/outfit";
import { UI_TEXT } from "../text/ui-text";
import { OutfitEditor } from "./outfit-editor";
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
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {UI_TEXT.outfit.title}
      </h1>
      <hr className="rule" />
      <OutfitEditor outfit={outfit} onChange={onChange} />
      <div>
        <button type="button" className="pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </main>
  );
}
