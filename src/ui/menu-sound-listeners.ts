import type { MenuSounds } from "./menu-sounds";

/** What a menu offers; a button that can go no further (the end of a stepper) is not an item. */
const ITEMS = "a[href], select, input:not(:disabled), button:not(:disabled, [aria-disabled='true'])";
/** The screens of the game and the menu of the jump screen; its picture, touch zones and slider make no menu sound. */
const MENUS = "main, .game-toolbar";

/** The menu item an event happened on, or null. A field inside its label is one item with it. */
function menuItemOf(target: EventTarget | null): Element | null {
  if (!(target instanceof Element) || !target.closest(MENUS)) return null;
  const label = target.closest("label");
  if (label?.querySelector("input")) return label;
  return target.closest(ITEMS);
}

/**
 * Plays the menu sounds for a pointer: over an item (a mouse only, a finger does not hover) and on a click. Keys are
 * silent, as in the original: a click made with the keyboard counts no presses. Returns what ends it.
 */
export function listenToMenus(page: Document, sounds: Pick<MenuSounds, "hover" | "click">): () => void {
  const onOver = (e: PointerEvent) => {
    if (e.pointerType === "mouse") sounds.hover(menuItemOf(e.target));
  };
  const onClick = (e: MouseEvent) => {
    if (e.detail > 0 && menuItemOf(e.target)) sounds.click();
  };
  // Before the game acts on the click, which may take the item off the screen or play the volume test.
  page.addEventListener("pointerover", onOver, { capture: true });
  page.addEventListener("click", onClick, { capture: true });
  return () => {
    page.removeEventListener("pointerover", onOver, { capture: true });
    page.removeEventListener("click", onClick, { capture: true });
  };
}
