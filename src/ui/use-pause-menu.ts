import { useCallback, useEffect, useRef, useState } from "react";

/** What the open menu shows: its buttons, or the instructions or the list of hills in their place. */
export type MenuPanel = "menu" | "help" | "hills";

/** The attribute that marks the button opening a panel (`jump-menu.tsx`), with the panel as its value. */
const PANEL_OPENER_ATTRIBUTE = "data-opens-panel";

interface MenuState {
  open: boolean;
  panel: MenuPanel;
}

/** @internal Exported for tests. What Escape does: from a panel it goes back one level, like the panel's "back" button; otherwise it opens or closes the menu. */
export function afterEscape(state: MenuState): MenuState {
  return state.open && state.panel !== "menu" ? { open: true, panel: "menu" } : { open: !state.open, panel: "menu" };
}

/**
 * The menu of the jump screen. In phone landscape its buttons sit behind a pause button; the jump stops while
 * they are open, and the focus goes into them and back to the pause button after.
 */
export function usePauseMenu() {
  const [{ open: menuOpen, panel }, setState] = useState<MenuState>({ open: false, panel: "menu" });
  /** The jump waits for a click: the mouse or the focus was taken from the player in the middle of it. */
  const [held, setHeld] = useState(false);
  /** For the jump loop, which outlives a render. */
  const pausedRef = useRef(false);
  const panelHeadingRef = useRef<HTMLHeadingElement>(null);
  const pauseButtonRef = useRef<HTMLButtonElement>(null);
  const resumeButtonRef = useRef<HTMLButtonElement>(null);
  const heldButtonRef = useRef<HTMLButtonElement>(null);
  const menuWasOpenRef = useRef(false);
  const shownPanelRef = useRef<MenuPanel>("menu");

  useEffect(() => {
    const previous = shownPanelRef.current;
    shownPanelRef.current = panel;
    if (panel !== "menu") {
      panelHeadingRef.current?.focus();
      return;
    }
    // Back from the instructions or the list of hills their "back" button is gone: the focus returns to the button
    // that opened them, or to the first of the menu when that is not there.
    if (previous === "menu") return;
    const opener = document.querySelector<HTMLElement>(`[${PANEL_OPENER_ATTRIBUTE}="${previous}"]`);
    (opener ?? resumeButtonRef.current)?.focus();
  }, [panel]);
  useEffect(() => {
    pausedRef.current = menuOpen || held;
  }, [menuOpen, held]);
  useEffect(() => {
    // The controls cover everything else, so the focus goes into them and returns to the pause button after; a
    // jump that waits has one thing to press, which takes it.
    if (menuOpen) resumeButtonRef.current?.focus();
    else if (held) heldButtonRef.current?.focus();
    else if (menuWasOpenRef.current) pauseButtonRef.current?.focus();
    menuWasOpenRef.current = menuOpen;
  }, [menuOpen, held]);

  const setPanel = useCallback((next: MenuPanel) => setState((state) => ({ ...state, panel: next })), []);
  const openMenu = useCallback(() => setState({ open: true, panel: "menu" }), []);
  const openPanel = useCallback((next: MenuPanel) => setState({ open: true, panel: next }), []);
  const escapeMenu = useCallback(() => setState(afterEscape), []);
  /** At once, so no frame of the jump runs without the player's hands on it. */
  const hold = useCallback(() => {
    pausedRef.current = true;
    setHeld(true);
  }, []);
  const release = () => setHeld(false);
  /** Closes the menu by one of its own buttons, which also ends the waiting; Escape leaves the jump waiting. */
  const closeMenu = () => {
    setState({ open: false, panel: "menu" });
    release();
  };

  return {
    menuOpen,
    panel,
    setPanel,
    openMenu,
    openPanel,
    escapeMenu,
    closeMenu,
    held,
    hold,
    release,
    heldButtonRef,
    pausedRef,
    panelHeadingRef,
    pauseButtonRef,
    resumeButtonRef,
  };
}
