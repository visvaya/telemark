import { useRef, useState } from "react";
import type { TouchArea } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { FoldHeading } from "./fold-heading";
import { howToJump, steeringOf, type Steering } from "./how-to-jump-text";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";

const STEERINGS: readonly Steering[] = ["mouse", "touch", "screen", "tilt"];

/** The steps of a jump in the words of one way of steering, as the menu of the jump screen lists them. */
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
  /** Opens a jump to try what the instructions say, where the screen offers it. */
  onTry?: (() => void) | undefined;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

/** The instructions as a screen of their own, opened from the main menu. */
export function HowToScreen({ tilt, touchArea, letterShortcuts, onBack, onTry, focusOnEntry }: Props) {
  // The instructions open with what the player has in hand; the other ways of steering can be read too.
  const touch = useMediaQuery(TOUCH_QUERY);
  const [chosen, setChosen] = useState<Steering | null>(null);
  const [openRules, setOpenRules] = useState<Readonly<Record<string, boolean>>>({});
  const steering: Steering = chosen ?? steeringOf(touch, tilt, touchArea);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const steps = howToJump(steering, letterShortcuts);
  const toggleRule = (title: string) => setOpenRules((now) => ({ ...now, [title]: now[title] !== true }));
  return (
    <ScreenFrame
      title={UI_TEXT.howTo.title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.howTo.steering, value: UI_TEXT.howTo.steeringName[steering] }}
    >
      <div className="how-to-content">
        <div className="how-to-main">
          <label className="row row-select">
            <span className="row-select-label">{UI_TEXT.howTo.steering}</span>
            <span className="row-value">{UI_TEXT.howTo.steeringName[steering]}</span>
            <ChoiceSelect
              className="pixel-select row-select-native"
              label={UI_TEXT.howTo.steering}
              choices={STEERINGS}
              names={UI_TEXT.howTo.steeringName}
              value={steering}
              onChange={setChosen}
            />
          </label>
          <ol className="how-to how-to-steps">
            {steps.slice(0, 3).map((step, index) => (
              <li key={step.title} className="how-to-step">
                <h2>{`${index + 1}. ${step.title}`}</h2>
                <p className="note">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="how-to-side">
          <ol className="how-to how-to-steps how-to-steps-rest">
            {steps.slice(3).map((step, index) => (
              <li key={step.title} className="how-to-step">
                <h2>{`${index + 4}. ${step.title}`}</h2>
                <p className="note">{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="how-to-folds">
            {UI_TEXT.howTo.competition.map((rule) => (
              <section key={rule.title} className="how-to-section">
                <FoldHeading open={openRules[rule.title] === true} onToggle={() => toggleRule(rule.title)}>
                  {rule.title}
                </FoldHeading>
                {openRules[rule.title] === true && <p className="note">{rule.text}</p>}
              </section>
            ))}
          </div>
        </div>
      </div>
      <div className="screen-actions">
        {onTry !== undefined && (
          <button type="button" className="row pixel-button main-action" onClick={onTry}>
            {UI_TEXT.howTo.try}
          </button>
        )}
        <button
          type="button"
          className={onTry === undefined ? "row pixel-button main-action" : "row pixel-button"}
          onClick={onBack}
        >
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}
