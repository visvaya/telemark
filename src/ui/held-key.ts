/**
 * A key held down accepts nothing. A screen often opens on a press of Enter or Space with the focus on a control of
 * its own, and the key would press that control as it repeats.
 */
function ignoreHeldPress(event: Pick<KeyboardEvent, "key" | "repeat" | "preventDefault">): void {
  if (event.repeat && (event.key === "Enter" || event.key === " ")) event.preventDefault();
}

/** Guards a control that is about to take the focus without a press of its own. Headings keep the scrolling keys. */
export function guardHeldPress(element: Element | null | undefined): void {
  if (element instanceof HTMLButtonElement || element instanceof HTMLSelectElement) {
    const control: HTMLElement = element;
    control.addEventListener("keydown", ignoreHeldPress);
  }
}
