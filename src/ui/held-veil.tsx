import type { RefObject } from "react";
import { requestMouseCapture } from "../game/pointer-lock";
import type { ControlScheme } from "../render/jump-view";
import { UI_TEXT } from "../text/ui-text";

interface HeldVeilProps {
  touch: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** `byPointer` for a click or a tap; a key pressed on the button leaves the mouse where it is. */
  onGoOn: (byPointer: boolean) => void;
  /** The note is shown in the touch area, so the button only covers the screen and names it. */
  labelOnly?: boolean;
}

/** The text of the button over a waiting jump. */
export function heldNote(touch: boolean): string {
  return UI_TEXT.jumpScreen.held(touch);
}

/**
 * The button over the whole screen while the jump waits for the player: a press anywhere goes on with it and
 * reaches neither the picture nor the touch zones, so it starts no takeoff or landing.
 */
export function HeldVeil({ touch, buttonRef, onGoOn, labelOnly = false }: HeldVeilProps) {
  const label = heldNote(touch);
  return (
    <button
      type="button"
      className="held-veil"
      aria-label={labelOnly ? label : undefined}
      ref={buttonRef}
      onClick={(e) => onGoOn(e.detail > 0)}
    >
      {!labelOnly && <span className="held-note">{label}</span>}
    </button>
  );
}

/** What the ways back into a waiting jump need of the menu (`usePauseMenu`). */
interface WaitingMenu {
  menuOpen: boolean;
  held: boolean;
  release: () => void;
  closeMenu: () => void;
}

/** What the ways back need of the player's hands on the jump (`useSteering`). */
interface Hands {
  controls: ControlScheme;
  resetHands: () => void;
}

/**
 * The ways back into a jump: the press on the veil, and the menu's own button, which is such a press too. Each
 * gives the mouse back to the picture, so the player need not press the picture for it, which would be a press of
 * the game's. Each also drops what the hands did meanwhile: a finger on a zone drags on while the jump waits.
 */
export function useGoOn(menu: WaitingMenu, hands: Hands, picture: RefObject<HTMLCanvasElement | null>) {
  const takeMouse = () => {
    if (hands.controls === "mouse" && picture.current) requestMouseCapture(picture.current);
  };
  return {
    /** Whether the veil is up. */
    waiting: menu.held && !menu.menuOpen,
    goOn: (byPointer: boolean) => {
      picture.current?.focus();
      if (byPointer) takeMouse();
      hands.resetHands();
      menu.release();
    },
    resume: () => {
      if (menu.held) takeMouse();
      hands.resetHands();
      menu.closeMenu();
    },
  };
}
