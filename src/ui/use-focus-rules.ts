import { useEffect } from "react";
import { TOUCH_QUERY } from "./use-media-query";

/**
 * The rules for the keyboard focus that hold on every screen:
 *
 * - Whatever takes the focus is brought wholly onto the screen. Firefox does not scroll an element that is partly
 *   visible when Tab moves the focus to it, so a choice at the bottom edge of the window stayed half hidden.
 * - On a touch screen a list keeps its yellow frame after the system's list has closed (an iPhone shows it for about
 *   two seconds), so the focus is taken off it after a choice made by touch. Any other choice keeps the focus: with
 *   the keys (each arrow press on a closed list is a choice), a mouse or a pen, or a screen reader, which sends
 *   neither a key nor a pointer to the page.
 */
export function useFocusRules(): void {
  useEffect(() => {
    // Whether the last input was a finger: `change` does not say what made the choice.
    let byTouch = false;
    const reveal = (event: FocusEvent): void => {
      // A heading takes the focus as its screen opens, which starts at its top already.
      if (event.target instanceof Element && !event.target.matches("h1")) {
        event.target.scrollIntoView({ block: "nearest" });
      }
    };
    const letGoOfList = (event: Event): void => {
      if (event.target instanceof HTMLSelectElement && byTouch && globalThis.matchMedia(TOUCH_QUERY).matches) {
        event.target.blur();
      }
    };
    const keyDown = (): void => {
      byTouch = false;
    };
    const pointerDown = (event: PointerEvent): void => {
      byTouch = event.pointerType === "touch";
    };
    document.addEventListener("focusin", reveal);
    document.addEventListener("change", letGoOfList);
    document.addEventListener("keydown", keyDown);
    document.addEventListener("pointerdown", pointerDown);
    return () => {
      document.removeEventListener("focusin", reveal);
      document.removeEventListener("change", letGoOfList);
      document.removeEventListener("keydown", keyDown);
      document.removeEventListener("pointerdown", pointerDown);
    };
  }, []);
}
