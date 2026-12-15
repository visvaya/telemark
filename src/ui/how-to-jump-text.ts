import { UI_TEXT } from "../text/ui-text";

/** The way the game is played: it decides what the instructions name. */
export type Steering = "mouse" | "touch" | "tilt";

interface Step {
  title: string;
  text: string;
}

/**
 * How to play a jump, step by step, in the words of one way of steering. Without the letter shortcuts the mouse
 * steering leaves out the letter keys.
 */
export function howToJump(steering: Steering, letterShortcuts = true): readonly Step[] {
  const texts = UI_TEXT.howTo.steps[steering];
  const withoutLetters = steering === "mouse" && !letterShortcuts ? UI_TEXT.howTo.mouseWithoutLetters : {};
  return UI_TEXT.howTo.stepTitles.map((title, index) => ({ title, text: withoutLetters[index] ?? texts[index] ?? "" }));
}
