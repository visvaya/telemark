import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../storage/save-data";
import { useSteering } from "./use-steering";

/** The steering as a jump screen on a touch device gets it. */
function touchSteering() {
  const got: ReturnType<typeof useSteering>[] = [];
  function Screen() {
    got.push(useSteering(true, DEFAULT_SETTINGS, () => undefined));
    return null;
  }
  renderToStaticMarkup(createElement(Screen));
  const [steering] = got;
  if (!steering) throw new Error("the screen did not render");
  return steering;
}

describe("letting go of the hands in the middle of a jump", () => {
  it("keeps what the phase of the jump asks of the touch zones", () => {
    const steering = touchSteering();
    const input = steering.inputRef.current;
    // In flight the left zone only leans; while a telemark is prepared a touch of the right one is both buttons.
    input.setLeftTouchLeansOnly(true);
    steering.resetHands();
    steering.pressZone("left", 1, true, true);
    expect(input.takeFrame()).toMatchObject({ left: false, right: false });
    steering.pressZone("left", 1, false, false);
    input.setRightTouchIsBothButtons(true);
    steering.resetHands();
    steering.pressZone("right", 2, true, true);
    expect(input.takeFrame()).toMatchObject({ left: true, right: true });
  });

  it("does not press a zone again when one of its two fingers lifts after a wait", () => {
    const steering = touchSteering();
    const input = steering.inputRef.current;
    steering.pressZone("right", 1, true, true);
    steering.pressZone("right", 2, true, true);
    steering.resetHands();
    steering.pressZone("right", 1, false, true);
    expect(input.takeFrame()).toMatchObject({ left: false, right: false });
  });
});
