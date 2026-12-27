import { Fragment, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { UI_TEXT } from "../text/ui-text";

interface TouchPadProps {
  side: "left" | "right";
  /** Accessible name; it starts with the name of the button the zone stands for. */
  label: string;
  /** What the zone does, one line each, under its letter. */
  hints: readonly string[];
  /** Out of reach of the pointer and the keyboard while the pause controls cover the zone. */
  inert: boolean;
  /** Kept in its place but not shown, and touches go through it. */
  idle: boolean;
  /** A finger on or off the zone; `held` while the zone still has one, `alone` when no other touch is on the screen. */
  onPress: (finger: number, down: boolean, held: boolean, alone?: boolean) => void;
  onDrag: (finger: number, dy: number) => void;
}

/** Where a finger is, and how the screen is turned: its width, and its angle for a turn that keeps the width. */
const place = (e: ReactPointerEvent<HTMLButtonElement>) => ({
  y: e.clientY,
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- screen.orientation is missing in Safari before 16.4
  turn: `${window.innerWidth} ${screen.orientation?.angle}`,
});

const preventDefault = (e: Event) => e.preventDefault();

/**
 * Keeps the browser from making a click of a touch once the finger lifts. A touch on a zone may leave the jump at
 * once, and the click would press whatever the next screen has in that place. React's own listener is passive and
 * could not do it.
 */
function withoutClicks(zone: HTMLButtonElement | null): void {
  zone?.addEventListener("touchstart", preventDefault, { passive: false });
}

/**
 * A touch zone standing in for a mouse button; dragging in it leans like the mouse. In flight the left button only
 * leans and the right one lands (`leftTouchLeansOnly`).
 */
export function TouchPad({ side, label, hints, inert, idle, onPress, onDrag }: TouchPadProps) {
  /** Where each finger on the zone was last, and how the screen was turned then. */
  const fingers = useRef(new Map<number, { y: number; turn: string }>());
  const release = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (fingers.current.delete(e.pointerId)) onPress(e.pointerId, false, fingers.current.size > 0);
  };
  return (
    <button
      type="button"
      className={`touch-pad touch-pad-${side}${idle ? " touch-pad-idle" : ""}`}
      inert={inert}
      ref={withoutClicks}
      aria-label={UI_TEXT.jumpScreen.padName(label, [UI_TEXT.jumpScreen.padKey[side], ...hints])}
      onPointerDown={(e) => {
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // The pointer is already gone; the press still counts.
        }
        fingers.current.set(e.pointerId, place(e));
        // A mouse or a pen is primary beside any number of fingers.
        onPress(e.pointerId, true, true, e.isPrimary && e.pointerType === "touch");
      }}
      onPointerMove={(e) => {
        const prev = fingers.current.get(e.pointerId);
        if (prev === undefined) return;
        const next = place(e);
        fingers.current.set(e.pointerId, next);
        // A screen turned under the finger puts it elsewhere with no motion of its own.
        if (next.turn === prev.turn) onDrag(e.pointerId, next.y - prev.y);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      // A capture lost with the finger still down: its release would reach another element.
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="touch-pad-key">{UI_TEXT.jumpScreen.padKey[side]}</span>
      {/* Spaces between the parts keep the visible text in words, as the name repeats it (label in name). */}
      {hints.map((hint) => (
        <Fragment key={hint}>
          {" "}
          <span className="touch-pad-hint">{hint}</span>
        </Fragment>
      ))}
    </button>
  );
}
