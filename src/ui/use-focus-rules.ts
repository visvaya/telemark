import { useEffect } from "react";
import { TOUCH_QUERY } from "./use-media-query";

/**
 * The rules for the keyboard focus that hold on every screen:
 *
 * - Whatever takes the focus is brought wholly onto the screen. Firefox does not scroll an element that is partly
 *   visible when Tab moves the focus to it, so a choice at the bottom edge of the window stayed half hidden.
 * - On a touch screen a list keeps its yellow frame after the system's list has closed (an iPhone shows it for about
 *   two seconds), so the focus is taken off it after a choice made by touch. A choice made with the keys (each arrow
 *   press on a closed list is a choice) keeps the focus, as does any choice with a mouse.
 */
export function useFocusRules(): void {
  useEffect(() => {
    // Whether the last input was a key: a touch screen may have a keyboard, and `change` does not say which made it.
    let byKey = false;
    const reveal = (event: FocusEvent): void => {
      if (event.target instanceof Element) event.target.scrollIntoView({ block: "nearest" });
    };
    const letGoOfList = (event: Event): void => {
      if (event.target instanceof HTMLSelectElement && !byKey && window.matchMedia(TOUCH_QUERY).matches) {
        event.target.blur();
      }
    };
    const keyDown = (): void => {
      byKey = true;
    };
    const pointerDown = (): void => {
      byKey = false;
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
