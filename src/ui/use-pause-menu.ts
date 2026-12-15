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
  /** For the jump loop, which outlives a render. */
  const pausedRef = useRef(false);
  const panelHeadingRef = useRef<HTMLHeadingElement>(null);
  const pauseButtonRef = useRef<HTMLButtonElement>(null);
  const resumeButtonRef = useRef<HTMLButtonElement>(null);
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
    pausedRef.current = menuOpen;
    // The controls cover everything else, so the focus goes into them and returns to the pause button after.
    if (menuOpen) resumeButtonRef.current?.focus();
    else if (menuWasOpenRef.current) pauseButtonRef.current?.focus();
    menuWasOpenRef.current = menuOpen;
  }, [menuOpen]);

  const setPanel = useCallback((next: MenuPanel) => setState((state) => ({ ...state, panel: next })), []);
  const openMenu = useCallback(() => setState({ open: true, panel: "menu" }), []);
  const escapeMenu = useCallback(() => setState(afterEscape), []);
  const closeMenu = () => setState({ open: false, panel: "menu" });

  return {
    menuOpen,
    panel,
    setPanel,
    openMenu,
    escapeMenu,
    closeMenu,
    pausedRef,
    panelHeadingRef,
    pauseButtonRef,
    resumeButtonRef,
  };
}
