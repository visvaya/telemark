import { useEffect, useState, type RefObject } from "react";
import { guardHeldPress } from "./held-key";
import { useEntryFocus } from "./use-entry-focus";

/**
 * The focus of a screen that can return to a control of another screen: its heading takes the focus when it opens
 * on its own, and the named control takes it when the screen returns from a child. The entry focus runs only for
 * the first drawing, so clearing the returned id never gives the heading the focus back.
 */
export function useFocusReturn(
  heading: RefObject<HTMLElement | null>,
  focusOnEntry: boolean,
  focusId: string | null,
  onFocusReturned: (() => void) | undefined,
): void {
  const [entryFocus] = useState(() => focusOnEntry && focusId === null);
  useEntryFocus(heading, entryFocus);
  useEffect(() => {
    if (focusId === null) return;
    const target = document.querySelector<HTMLElement>(`[id="${focusId}"]`) ?? heading.current;
    guardHeldPress(target);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
    onFocusReturned?.();
  }, [focusId, heading, onFocusReturned]);
}
