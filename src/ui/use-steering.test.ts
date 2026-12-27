import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, type Settings, type TouchArea } from "../storage/save-data";
import { useSteering } from "./use-steering";

/** The steering as a jump screen on a touch device gets it. */
function touchSteering(settings: Settings = DEFAULT_SETTINGS) {
  const got: ReturnType<typeof useSteering>[] = [];
  function Screen() {
    got.push(useSteering(true, settings, () => undefined));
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

/** The steering with a finger, and a change of where to touch as the menu makes it before the jump goes on. */
function fingerSteering(touchArea: TouchArea) {
  const settings: Settings = { ...DEFAULT_SETTINGS, touchArea };
  const steering = touchSteering(settings);
  const input = steering.inputRef.current;
  const changeTo = (area: TouchArea) => {
    settings.touchArea = area;
    input.release("touch");
    steering.resetHands();
  };
  return { steering, input, changeTo };
}

describe("a finger that stays down while the choice of where to touch changes", () => {
  it("takes no button from another finger's zone when it lifts", () => {
    const { steering, input, changeTo } = fingerSteering("screen");
    steering.pressZone("left", 1, true, true, true);
    changeTo("zones");
    steering.pressZone("right", 2, true, true);
    steering.pressZone("left", 1, false, false);
    input.takeFrame();
    expect(input.right).toBe(true);
  });

  it("is still the first one on the whole screen, so the next one lands", () => {
    const { steering, input, changeTo } = fingerSteering("zones");
    steering.pressZone("left", 1, true, true, true);
    changeTo("screen");
    input.setInFlight(true);
    steering.pressZone("right", 2, true, true);
    expect(input.takeFrame()).toMatchObject({ left: false, right: true });
    expect(input.leans(1)).toBe(true);
  });
});
