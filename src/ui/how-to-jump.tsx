import { useRef, useState } from "react";
import type { TouchArea } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { howToJump, steeringOf, type Steering } from "./how-to-jump-text";
import { ChoiceList } from "./settings-controls";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";

const STEERINGS: readonly Steering[] = ["mouse", "touch", "screen", "tilt"];

/** The steps of a jump in the words of one way of steering. */
export function HowToJump({ steering, letterShortcuts }: { steering: Steering; letterShortcuts: boolean }) {
  return (
    <dl className="how-to">
      {howToJump(steering, letterShortcuts).map((step) => (
        <div key={step.title} className="how-to-step">
          <dt>{step.title}</dt>
          <dd>{step.text}</dd>
        </div>
      ))}
    </dl>
  );
}

interface Props {
  /** Whether a touch screen is steered by tilting the phone rather than with a finger. */
  tilt: boolean;
  /** Where the finger steers otherwise. */
  touchArea: TouchArea;
  /** Whether the single-letter keys act; the instructions name them only if they do. */
  letterShortcuts: boolean;
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

/** The instructions as a screen of their own, opened from the main menu. */
export function HowToScreen({ tilt, touchArea, letterShortcuts, onBack, focusOnEntry }: Props) {
  // The instructions open with what the player has in hand; the other ways of steering can be read too.
  const touch = useMediaQuery(TOUCH_QUERY);
  const [chosen, setChosen] = useState<Steering | null>(null);
  const steering: Steering = chosen ?? steeringOf(touch, tilt, touchArea);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  return (
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {UI_TEXT.howTo.title}
      </h1>
      <hr className="rule" />
      <ChoiceList
        label={UI_TEXT.howTo.steering}
        choices={STEERINGS}
        names={UI_TEXT.howTo.steeringName}
        value={steering}
        onChange={setChosen}
      />
      <HowToJump steering={steering} letterShortcuts={letterShortcuts} />
      <h2 className="hill-section-title">{UI_TEXT.howTo.competitionTitle}</h2>
      <dl className="how-to">
        {UI_TEXT.howTo.competition.map((rule) => (
          <div key={rule.title} className="how-to-step">
            <dt>{rule.title}</dt>
            <dd>{rule.text}</dd>
          </div>
        ))}
      </dl>
      <div>
        <button type="button" className="pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </main>
  );
}
