import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPlayerInput } from "../game/player-input";
import { requestMouseCapture } from "../game/pointer-lock";
import { listenToPlayerInput, watchPointerLock } from "./jump-input-listeners";

/** The document as the listeners see it: what holds the mouse, and whether the page has the focus and is seen. */
type FakeDocument = EventTarget & {
  pointerLockElement: object | null;
  hidden: boolean;
  focused: boolean;
  hasFocus: () => boolean;
  exitPointerLock: () => void;
};

/** The page as the listeners see it, without a browser: a window and a document that pass events on. */
let page: { window: EventTarget; document: FakeDocument };

beforeEach(() => {
  const document: FakeDocument = Object.assign(new EventTarget(), {
    pointerLockElement: null,
    hidden: false,
    focused: true,
    hasFocus: (): boolean => document.focused,
    // The browser lets the mouse go and reports it.
    exitPointerLock: (): void => {
      document.pointerLockElement = null;
      document.dispatchEvent(new Event("pointerlockchange"));
    },
  });
  page = { window: new EventTarget(), document };
  vi.stubGlobal("window", page.window);
  vi.stubGlobal("addEventListener", page.window.addEventListener.bind(page.window));
  vi.stubGlobal("removeEventListener", page.window.removeEventListener.bind(page.window));
  vi.stubGlobal("document", page.document);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A key pressed or let go, as the browser reports it to the window. */
function key(type: "keydown" | "keyup", code: string, extra: Partial<KeyboardEvent> = {}): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...extra,
  });
  page.window.dispatchEvent(event);
  return event;
}

/** A stand-in for the browser's element that has the focus: `closest` finds a control or nothing. */
const element = (control: boolean) => ({ closest: () => (control ? {} : null) });

/** Space pressed with `target` as the element that has the focus. */
const spaceOn = (target: object): Event => {
  const event = Object.assign(new Event("keydown", { cancelable: true }), { code: "Space", repeat: false });
  Object.defineProperty(event, "target", { value: target });
  page.window.dispatchEvent(event);
  return event;
};

function setUp(
  replaying: boolean,
  lastJump = false,
  letterShortcuts: () => boolean = () => true,
  paused: () => boolean = () => false,
  covered: () => boolean = () => false,
) {
  let captured = 0;
  const picture = Object.assign(new EventTarget(), {
    requestPointerLock: () => {
      captured++;
      return Promise.resolve();
    },
  });
  const input = createPlayerInput();
  const calls = { restart: 0, escape: 0, replayPress: 0, watchLast: 0, keepLast: 0, interrupted: 0 };
  const stop = listenToPlayerInput(picture, input, {
    paused,
    covered,
    mouseGain: () => 1,
    restart: () => calls.restart++,
    escape: () => calls.escape++,
    replaying: () => replaying,
    replayPress: () => calls.replayPress++,
    hasLastJump: () => lastJump,
    watchLast: () => calls.watchLast++,
    keepLast: () => calls.keepLast++,
    letterShortcuts,
    interrupted: () => calls.interrupted++,
  });
  const pointer = (type: "pointerdown" | "pointermove", extra: Record<string, number>): void => {
    picture.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { pointerType: "mouse", ...extra }));
  };
  return { input, calls, stop, pointer, captured: () => captured };
}

describe("player input on the jump screen", () => {
  it("takes the keys of the game while jumping", () => {
    const t = setUp(false);
    expect(key("keydown", "KeyZ").defaultPrevented).toBe(true);
    expect(t.input.left).toBe(true);
    key("keyup", "KeyZ");
    expect(t.input.left).toBe(false);
    key("keydown", "KeyR");
    expect(t.calls.restart).toBe(1);
    t.stop();
  });

  it("lets go of a key held since the jump when it is released on the screen over it", () => {
    let covered = false;
    const t = setUp(
      false,
      false,
      () => true,
      () => covered,
      () => covered,
    );
    key("keydown", "KeyZ");
    expect(t.input.left).toBe(true);
    covered = true;
    key("keyup", "KeyZ");
    expect(t.input.left).toBe(false);
    t.stop();
  });

  it("takes no key at all while another screen covers the jump, Escape and the arrows included", () => {
    const t = setUp(
      false,
      true,
      () => true,
      () => true,
      () => true,
    );
    for (const code of ["KeyR", "KeyP", "KeyS", "KeyZ", "KeyX", "ArrowUp", "ArrowDown", "Escape"]) {
      expect(key("keydown", code).defaultPrevented).toBe(false);
      expect(key("keyup", code).defaultPrevented).toBe(false);
    }
    expect(t.calls).toMatchObject({ restart: 0, escape: 0, watchLast: 0, keepLast: 0, replayPress: 0 });
    expect(t.input.left).toBe(false);
    expect(t.input.right).toBe(false);
    expect(t.input.takeFrame().dy).toBe(0);
    t.stop();
  });

  it("leaves the keys of the game alone while the menu is open", () => {
    const t = setUp(false, false, undefined, () => true);
    expect(key("keydown", "ArrowDown").defaultPrevented).toBe(false);
    expect(t.input.takeFrame().dy).toBe(0);
    expect(key("keydown", "KeyR").defaultPrevented).toBe(false);
    expect(t.calls.restart).toBe(0);
    t.stop();
  });

  it("after a jump P watches it again and S keeps it", () => {
    const t = setUp(false, true);
    expect(key("keydown", "KeyP").defaultPrevented).toBe(true);
    expect(t.calls.watchLast).toBe(1);
    expect(key("keydown", "KeyS").defaultPrevented).toBe(true);
    expect(t.calls.keepLast).toBe(1);
    key("keyup", "KeyS");
    expect(t.calls.keepLast).toBe(1);
    t.stop();
  });

  it("leaves Ctrl+S, Ctrl+P and their Cmd forms to the browser, and acts once for a held key", () => {
    const t = setUp(false, true);
    for (const code of ["KeyP", "KeyS"]) {
      expect(key("keydown", code, { ctrlKey: true }).defaultPrevented).toBe(false);
      expect(key("keydown", code, { metaKey: true }).defaultPrevented).toBe(false);
    }
    expect(t.calls).toMatchObject({ watchLast: 0, keepLast: 0 });
    key("keydown", "KeyS");
    expect(key("keydown", "KeyS", { repeat: true }).defaultPrevented).toBe(true);
    expect(t.calls.keepLast).toBe(1);
    t.stop();
  });

  it("without a finished jump P and S do nothing", () => {
    const t = setUp(false, false);
    expect(key("keydown", "KeyP").defaultPrevented).toBe(false);
    expect(key("keydown", "KeyS").defaultPrevented).toBe(false);
    expect(t.calls).toMatchObject({ watchLast: 0, keepLast: 0 });
    t.stop();
  });

  it("with the letter shortcuts off R, P, S, Z and X do nothing and are left to the browser", () => {
    const t = setUp(false, true, () => false);
    for (const code of ["KeyR", "KeyP", "KeyS", "KeyZ", "KeyX"]) {
      expect(key("keydown", code).defaultPrevented).toBe(false);
    }
    expect(t.calls).toMatchObject({ restart: 0, watchLast: 0, keepLast: 0 });
    expect(t.input.left).toBe(false);
    expect(t.input.right).toBe(false);
    // Escape and the arrows stay the game's.
    key("keydown", "Escape");
    expect(t.calls.escape).toBe(1);
    expect(key("keydown", "ArrowDown").defaultPrevented).toBe(true);
    expect(t.input.takeFrame().dy).not.toBe(0);
    t.stop();
  });

  it("with the letter shortcuts off a key held when they were switched off is still let go", () => {
    let letters = true;
    const t = setUp(false, false, () => letters);
    key("keydown", "KeyZ");
    expect(t.input.left).toBe(true);
    letters = false;
    key("keyup", "KeyZ");
    expect(t.input.left).toBe(false);
    t.stop();
  });

  it("with the letter shortcuts off a replay still takes Space, and R does not restart it", () => {
    const t = setUp(true, true, () => false);
    key("keydown", "Space");
    expect(t.calls.replayPress).toBe(1);
    key("keydown", "KeyR");
    expect(t.calls.restart).toBe(0);
    t.stop();
  });

  it("in a replay takes no hands: only R, Escape and keys let go still count", () => {
    const t = setUp(true);
    const z = key("keydown", "KeyZ");
    expect(z.defaultPrevented).toBe(false);
    expect(t.input.left).toBe(false);
    key("keydown", "ArrowDown");
    expect(t.input.takeFrame().dy).toBe(0);
    key("keydown", "KeyR");
    expect(t.calls.restart).toBe(1);
    key("keydown", "Escape");
    expect(t.calls.escape).toBe(1);
    key("keydown", "KeyP");
    key("keydown", "KeyS");
    expect(t.calls).toMatchObject({ watchLast: 0, keepLast: 0 });
    t.stop();
  });

  it("acts once for a held Escape", () => {
    const t = setUp(false);
    key("keydown", "Escape");
    key("keydown", "Escape", { repeat: true });
    expect(t.calls.escape).toBe(1);
    key("keyup", "Escape");
    expect(t.calls.escape).toBe(1);
    key("keydown", "Escape");
    expect(t.calls.escape).toBe(2);
    t.stop();
  });

  it("in a replay Space pauses and resumes it, once for a held key, and leaves the page from scrolling", () => {
    const t = setUp(true);
    expect(key("keydown", "Space").defaultPrevented).toBe(true);
    expect(t.calls.replayPress).toBe(1);
    key("keydown", "Space", { repeat: true });
    key("keyup", "Space");
    expect(t.calls.replayPress).toBe(1);
    key("keydown", "Space");
    expect(t.calls.replayPress).toBe(2);
    t.stop();
  });

  it("outside a replay Space is not a key of the game", () => {
    const t = setUp(false);
    expect(key("keydown", "Space").defaultPrevented).toBe(false);
    expect(t.calls.replayPress).toBe(0);
    t.stop();
  });

  it("Space is left to the control that has the focus, and works anywhere else", () => {
    // A stand-in for the browser's element: anything with `closest` is one, and `closest` finds a control or nothing.
    vi.stubGlobal("Element", { [Symbol.hasInstance]: (value: object) => "closest" in value });
    const t = setUp(true);
    expect(spaceOn(element(true)).defaultPrevented).toBe(false);
    expect(t.calls.replayPress).toBe(0);
    expect(spaceOn(element(false)).defaultPrevented).toBe(true);
    expect(t.calls.replayPress).toBe(1);
    t.stop();
  });

  it("in a replay a press of the picture goes to the replay, and the mouse neither leans nor is captured", () => {
    const t = setUp(true);
    t.pointer("pointerdown", { buttons: 1 });
    expect(t.calls.replayPress).toBe(1);
    expect(t.captured()).toBe(0);
    expect(t.input.left).toBe(false);
    t.pointer("pointermove", { buttons: 0, movementY: 20 });
    expect(t.input.takeFrame().dy).toBe(0);
    t.stop();
  });

  it("while jumping a press captures the mouse and holds the button", () => {
    const t = setUp(false);
    t.pointer("pointerdown", { buttons: 1 });
    expect(t.captured()).toBe(1);
    expect(t.input.left).toBe(true);
    t.stop();
  });

  it("a window that loses the focus interrupts the jump and lets go of the keys and the mouse", () => {
    const t = setUp(false);
    t.pointer("pointerdown", { buttons: 1 });
    key("keydown", "KeyX");
    key("keydown", "ArrowDown");
    page.window.dispatchEvent(new Event("blur"));
    expect(t.calls.interrupted).toBe(1);
    expect(t.input.takeFrame()).toMatchObject({ dy: 0 });
    expect(t.input.left).toBe(false);
    expect(t.input.right).toBe(false);
    t.stop();
    page.window.dispatchEvent(new Event("blur"));
    expect(t.calls.interrupted).toBe(1);
  });
});

/** A picture watched for the capture of the mouse, and what the game is told about it. */
function watchedPicture() {
  const canvas = Object.assign(new EventTarget(), { requestPointerLock: () => Promise.resolve() });
  const calls = { menu: 0, interrupted: 0 };
  const watch = watchPointerLock(canvas, createPlayerInput(), {
    openMenu: () => calls.menu++,
    interrupted: () => calls.interrupted++,
  });
  return { canvas, calls, watch };
}

/** A picture that holds the mouse. */
function capturedPicture() {
  const { canvas, calls, watch } = watchedPicture();
  page.document.pointerLockElement = canvas;
  page.document.dispatchEvent(new Event("pointerlockchange"));
  return { calls, watch };
}

/** Another canvas takes the mouse and lets it go. */
const captureElsewhere = (): void => {
  page.document.pointerLockElement = {};
  page.document.dispatchEvent(new Event("pointerlockchange"));
  page.document.pointerLockElement = null;
  page.document.dispatchEvent(new Event("pointerlockchange"));
};

describe("the capture of the mouse during a jump", () => {
  it("tells nothing when the mouse changes while this canvas never held it", () => {
    const t = watchedPicture();
    captureElsewhere();
    expect(t.calls).toEqual({ menu: 0, interrupted: 0 });
    t.watch.dispose();
  });

  it("granted and taken back before the first change is handled still interrupts the jump", () => {
    const t = watchedPicture();
    requestMouseCapture(t.canvas);
    // The browser reports both changes once the mouse is free again.
    page.document.dispatchEvent(new Event("pointerlockchange"));
    page.document.dispatchEvent(new Event("pointerlockchange"));
    expect(t.calls).toEqual({ menu: 1, interrupted: 1 });
    t.watch.dispose();
  });

  it("refused tells nothing, then or when another canvas changes the mouse", () => {
    const t = watchedPicture();
    requestMouseCapture(t.canvas);
    page.document.dispatchEvent(new Event("pointerlockerror"));
    // The refused request must not stay open: this change would then read as a capture taken back.
    page.document.dispatchEvent(new Event("pointerlockchange"));
    captureElsewhere();
    expect(t.calls).toEqual({ menu: 0, interrupted: 0 });
    t.watch.dispose();
  });

  it("taken away while the page keeps the focus interrupts the jump and opens the menu, as Escape does", () => {
    const t = capturedPicture();
    page.document.exitPointerLock();
    expect(t.calls).toEqual({ menu: 1, interrupted: 1 });
    t.watch.dispose();
  });

  it("taken away with the focus interrupts the jump", () => {
    const t = capturedPicture();
    page.document.focused = false;
    page.document.exitPointerLock();
    expect(t.calls).toEqual({ menu: 0, interrupted: 1 });
    t.watch.dispose();
  });

  it("let go by the game interrupts nothing", () => {
    const t = capturedPicture();
    expect(t.watch.release()).toBe(true);
    expect(t.watch.release()).toBe(false);
    expect(page.document.pointerLockElement).toBeNull();
    expect(t.calls).toEqual({ menu: 0, interrupted: 0 });
    t.watch.dispose();
  });
});
