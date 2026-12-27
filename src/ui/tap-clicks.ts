// A finger that was dragged ends in an event that cannot be canceled; it makes no click either.
const preventDefault = (e: Event) => {
  if (e.cancelable) e.preventDefault();
};

/**
 * Keeps the browser from making a click of a tap on `target`, which the game answers as the finger comes down. The
 * screen may change under the finger, and the click would press whatever the next one has in that place. The listener
 * is the element's own and is never taken off: the finger may lift after the element has left the page, where neither
 * React nor a listener of the document would hear of it.
 */
export function withoutTapClicks(target: Pick<HTMLElement, "addEventListener"> | null): void {
  target?.addEventListener("touchend", preventDefault);
}
