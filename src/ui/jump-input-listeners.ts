import { mouseButtons, type PlayerInput } from "../game/player-input";
import { lockLossAction, requestMouseCapture, takeCaptureRequest } from "../game/pointer-lock";
import { withoutTapClicks } from "./tap-clicks";

export interface PointerLockWatch {
  /** Frees the mouse when the canvas holds it, as the game's own doing (no menu follows); says whether it did. */
  release: () => boolean;
  /** Stops watching, and frees the mouse if the canvas still holds it. */
  dispose: () => void;
}

interface LockLossHandlers {
  /** The browser took the mouse from the game, whatever for: the hands are off the jump. */
  interrupted: () => void;
  /** It did so as the Escape key does, on a page that keeps the focus. */
  openMenu: () => void;
}

/**
 * Watches the capture of the mouse: it is captured during a jump and free between jumps, so the buttons around
 * the picture can be reached. A capture lost to the browser rather than to the game is told to `on`.
 */
export function watchPointerLock(canvas: PictureTarget, input: PlayerInput, on: LockLossHandlers): PointerLockWatch {
  let releasing = false;
  let held = false;
  const onLockChange = () => {
    const asked = takeCaptureRequest(canvas);
    if (document.pointerLockElement === canvas) {
      held = true;
      releasing = false;
      return;
    }
    // The change belongs to another canvas, unless this one was granted the mouse and lost it before this.
    if (!held && !(asked && document.pointerLockElement === null)) return;
    held = false;
    // A release that happened while the mouse was captured elsewhere never arrives.
    input.release("mouse");
    const loss = { releasedByGame: releasing, focused: document.hasFocus(), hidden: document.hidden };
    releasing = false;
    if (loss.releasedByGame) return;
    on.interrupted();
    if (lockLossAction(loss) === "menu") on.openMenu();
  };
  const onLockError = () => takeCaptureRequest(canvas);
  document.addEventListener("pointerlockchange", onLockChange);
  document.addEventListener("pointerlockerror", onLockError);
  return {
    release() {
      if (document.pointerLockElement !== canvas) return false;
      releasing = true;
      document.exitPointerLock();
      return true;
    },
    dispose() {
      document.removeEventListener("pointerlockchange", onLockChange);
      document.removeEventListener("pointerlockerror", onLockError);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    },
  };
}

/** What the listeners need of the picture: its events, and the capture of the mouse. */
type PictureTarget = Pick<HTMLCanvasElement, "addEventListener" | "removeEventListener" | "requestPointerLock">;

interface InputHandlers {
  /** The window lost the focus: to another one, or to a notification over the page. */
  interrupted: () => void;
  /**
   * Whether the menu is open or the jump waits for a click: the mouse then does not lean, and keys other than
   * Escape belong to the buttons.
   */
  paused: () => boolean;
  /** Whether another screen covers the jump: it then takes no key at all. */
  covered: () => boolean;
  /** Lean per mickey of vertical mouse motion. */
  mouseGain: () => number;
  /** The R key: the jump starts again. */
  restart: () => void;
  /** Whether a replay plays: a press of the picture then belongs to it, and the mouse is not captured. */
  replaying: () => boolean;
  /** A click or a touch of the picture during a replay, or the Space key. */
  replayPress: () => void;
  /** The Escape key: frees the mouse and opens the menu, closes it, or goes back from a panel of it. */
  escape: () => void;
  /** Whether a jump has ended that can be watched again and kept (what the menu offers then). */
  hasLastJump: () => boolean;
  /** The P key, as the replay key of the original: watches the last jump again. */
  watchLast: () => void;
  /** The S key: keeps the last jump on the shelf of replays. */
  keepLast: () => void;
  /** Whether the single-letter keys (R, P, S, Z, X) act; Escape, Space, the arrows and the mouse always do. */
  letterShortcuts: () => boolean;
}

/** The keys of the game that are single letters (WCAG 2.1.4), which the player can switch off. */
export const LETTER_KEYS: readonly string[] = ["R", "P", "S", "Z", "X"];
const LETTER_CODES: ReadonlySet<string> = new Set(LETTER_KEYS.map((letter) => `Key${letter}`));

/** What a key does to the input; false when the key is not one of the game's. */
function applyKey(input: PlayerInput, code: string, down: boolean, handlers: InputHandlers): boolean {
  switch (code) {
    case "KeyZ":
      input.setButton("keys", "left", down);
      return true;
    case "KeyX":
      input.setButton("keys", "right", down);
      return true;
    case "ArrowUp":
      input.setLeanKeys(down ? -1 : 0);
      return true;
    case "ArrowDown":
      input.setLeanKeys(down ? 1 : 0);
      return true;
    case "KeyR":
      if (down) handlers.restart();
      return true;
    case "KeyP":
    case "KeyS":
      // Only once there is a jump to watch or keep; before that the keys are not the game's.
      if (!handlers.hasLastJump()) return false;
      if (down) (code === "KeyP" ? handlers.watchLast : handlers.keepLast)();
      return true;
    default:
      return false;
  }
}

const onContextMenu = (e: Event) => e.preventDefault();

/** The controls that act on Space themselves; a range input does not, so Space pauses a replay from the slider too. */
const SPACE_CONTROLS = "button, a, select, input:not([type=range])";

/** Whether a key is meant for the control that has the focus. */
const meantForControl = (target: EventTarget | null): boolean =>
  typeof Element !== "undefined" && target instanceof Element && target.closest(SPACE_CONTROLS) !== null;

/** Feeds the mouse and the keyboard into `input` while the jump screen is up; returns what stops it. */
export function listenToPlayerInput(canvas: PictureTarget, input: PlayerInput, handlers: InputHandlers): () => void {
  const onPointerDown = (e: PointerEvent) => {
    if (handlers.replaying()) {
      e.preventDefault();
      handlers.replayPress();
      return;
    }
    if (e.pointerType !== "mouse") return;
    e.preventDefault();
    if (document.pointerLockElement !== canvas) requestMouseCapture(canvas);
    input.setButtons("mouse", mouseButtons(e.buttons));
  };
  const onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === "mouse") input.setButtons("mouse", mouseButtons(e.buttons));
  };
  // A second button pressed or released while one is held arrives as a move, so moves carry the buttons too.
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || handlers.paused() || handlers.replaying()) return;
    input.setButtons("mouse", mouseButtons(e.buttons));
    input.addMotion(e.movementY * handlers.mouseGain());
  };
  const releaseKeys = () => {
    input.release("keys");
    input.setLeanKeys(0);
  };
  // Key and button releases are lost while another window has the focus.
  const onBlur = () => {
    input.release("mouse");
    releaseKeys();
    handlers.interrupted();
  };
  const onKey = (e: KeyboardEvent, down: boolean) => {
    // A screen over the jump takes every key: the jump is not to act, nor is Escape meant for its menu. A key
    // held since the jump and let go there is still let go.
    if (handlers.covered()) {
      if (!down) releaseKeys();
      return;
    }
    // While the menu is open the keys belong to its buttons; Escape still closes it (or goes back from a panel), and a key let go still
    // counts, so nothing stays held.
    if (handlers.paused() && down && e.code !== "Escape") return;
    if (e.code === "Escape") {
      // Not every browser keeps Escape to itself while the mouse is captured; where the key arrives, it frees
      // the mouse and opens the menu, or closes it, in one press. The browser's own handling of the key is
      // left alone.
      if (down && !e.repeat) handlers.escape();
      return;
    }
    // A letter let go still counts, so a key held when the shortcuts went off does not stay held.
    if (down && LETTER_CODES.has(e.code) && !handlers.letterShortcuts()) return;
    if (e.code === "KeyP" || e.code === "KeyS") {
      // Ctrl+S, Ctrl+P and their Cmd and Alt forms stay the browser's; a key held down acts once.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (down && e.repeat) {
        if (handlers.hasLastJump()) e.preventDefault();
        return;
      }
    }
    // Space pauses and resumes a replay, as a press of the picture does; the key of media players.
    if (e.code === "Space" && handlers.replaying() && !meantForControl(e.target)) {
      if (down && !e.repeat) handlers.replayPress();
      e.preventDefault();
      return;
    }
    // A replay takes no hands: only R (the replay from its start) and a key let go still count.
    if (handlers.replaying() && down && e.code !== "KeyR") return;
    if (applyKey(input, e.code, down, handlers)) e.preventDefault();
  };
  const onKeyDown = (e: KeyboardEvent) => onKey(e, true);
  const onKeyUp = (e: KeyboardEvent) => onKey(e, false);

  withoutTapClicks(canvas);
  canvas.addEventListener("pointerdown", onPointerDown);
  globalThis.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("contextmenu", onContextMenu);
  globalThis.addEventListener("keydown", onKeyDown);
  globalThis.addEventListener("keyup", onKeyUp);
  globalThis.addEventListener("blur", onBlur);
  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    globalThis.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("contextmenu", onContextMenu);
    globalThis.removeEventListener("keydown", onKeyDown);
    globalThis.removeEventListener("keyup", onKeyUp);
    globalThis.removeEventListener("blur", onBlur);
  };
}
