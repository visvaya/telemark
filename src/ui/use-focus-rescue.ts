import { useEffect, useRef } from "react";
import { guardHeldPress } from "./held-key";

/**
 * For a control that goes away once it has done its job (a button that is replaced, a row that is removed): without
 * help the focus falls to the page body, so a keyboard user starts again from the top and a screen reader says
 * nothing. `rescue(find)` is called by the press; if after the screen has been drawn again the focus is on the body,
 * it goes to what `find` returns. A control that kept the focus is left alone, and so is a focus the player has
 * moved since, by key or pointer.
 */
export function useFocusRescue(): (find: () => HTMLElement | null) => void {
  const pending = useRef<(() => HTMLElement | null) | null>(null);
  useEffect(() => {
    const drop = () => (pending.current = null);
    document.addEventListener("focusin", drop);
    document.addEventListener("pointerdown", drop);
    return () => {
      document.removeEventListener("focusin", drop);
      document.removeEventListener("pointerdown", drop);
    };
  }, []);
  // After every drawing of the screen, as the control may go at any time after the press.
  useEffect(() => {
    const find = pending.current;
    if (find === null || (document.activeElement !== null && document.activeElement !== document.body)) return;
    pending.current = null;
    const target = find();
    guardHeldPress(target);
    target?.focus();
  });
  return (find) => {
    pending.current = find;
  };
}
