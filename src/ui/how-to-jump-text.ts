import type { ControlScheme } from "../render/jump-view";
import type { TouchArea } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";

/** The way the game is played: it decides what the instructions name. */
export type Steering = ControlScheme;

/** What the player steers with: the mouse, or on a touch screen the tilted phone, else a finger where the setting has it. */
export function steeringOf(touch: boolean, tilt: boolean, area: TouchArea): Steering {
  if (!touch) return "mouse";
  if (tilt) return "tilt";
  return area === "screen" ? "screen" : "touch";
}

/** The steps of one way of steering. The whole screen differs from the tilted phone in the flight and the telemark. */
function stepTexts(steering: Steering, letterShortcuts: boolean): readonly string[] {
  const { steps, mouseWithoutLetters, wholeScreen } = UI_TEXT.howTo;
  if (steering === "screen") {
    return [...steps.tilt.slice(0, 2), wholeScreen.flight, wholeScreen.telemark, ...steps.tilt.slice(4)];
  }
  return steering === "mouse" && !letterShortcuts ? mouseWithoutLetters : steps[steering];
}

interface Step {
  title: string;
  text: string;
}

/**
 * How to play a jump, step by step, in the words of one way of steering. Without the letter shortcuts the mouse
 * steering leaves out the letter keys.
 */
export function howToJump(steering: Steering, letterShortcuts = true): readonly Step[] {
  const texts = stepTexts(steering, letterShortcuts);
  return UI_TEXT.howTo.stepTitles.map((title, index) => ({ title, text: texts[index] ?? "" }));
}
