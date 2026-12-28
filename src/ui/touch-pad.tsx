import { Fragment, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { UI_TEXT } from "../text/ui-text";
import { withoutTapClicks } from "./tap-clicks";

/** What a touch zone does after a jump: a yellow action in place of the steering hint. */
export interface PadAction {
  label: string;
  /** The main action of the screen, with the cursor frame. */
  main?: boolean;
  disabled?: boolean;
  onActivate: () => void;
}

interface TouchPadProps {
  side: "left" | "right";
  /** Accessible name; it starts with the name of the button the zone stands for. */
  label: string;
  /** What the zone does, the first line its name over the calm hint under it. */
  hints: readonly string[];
  /** Out of reach of the pointer and the keyboard while the pause controls cover the zone. */
  inert: boolean;
  /** Kept in its place but not shown, and touches go through it. */
  idle: boolean;
  /** After a jump, the zone shows this action in place of the steering hint. */
  action?: PadAction | undefined;
  /** The look of a hint that is not yet the main action: greyed, or the start with the cursor frame. */
  look?: "quiet" | "start" | undefined;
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

/** The four corner marks of a zone, in the yellow of the choices. */
function Corners() {
  const mark = (
    <svg viewBox="0 0 8 8" width="24" height="24" shapeRendering="crispEdges" aria-hidden="true">
      <path fill="currentColor" d="M0 0h8v1H1v7H0z" />
    </svg>
  );
  return (
    <span className="touch-pad-corners" aria-hidden="true">
      <span className="touch-pad-corner touch-pad-corner-tl">{mark}</span>
      <span className="touch-pad-corner touch-pad-corner-tr">{mark}</span>
      <span className="touch-pad-corner touch-pad-corner-br">{mark}</span>
      <span className="touch-pad-corner touch-pad-corner-bl">{mark}</span>
    </span>
  );
}

/**
 * A touch zone standing in for a mouse button; dragging in it leans like the mouse. In flight the left button only
 * leans and the right one lands (`leftTouchLeansOnly`). After a jump it becomes the yellow action of the area.
 */
export function TouchPad({ side, label, hints, inert, idle, action, look, onPress, onDrag }: TouchPadProps) {
  /** Where each finger on the zone was last, and how the screen was turned then. */
  const fingers = useRef(new Map<number, { y: number; turn: string }>());
  const release = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (fingers.current.delete(e.pointerId)) onPress(e.pointerId, false, fingers.current.size > 0);
  };
  const [title, ...rest] = hints;
  const className = [
    "touch-pad",
    `touch-pad-${side}`,
    idle && "touch-pad-idle",
    action && "touch-pad-action",
    action?.main === true && "main-action",
    look !== undefined && `touch-pad-${look}`,
  ]
    .filter(Boolean)
    .join(" ");
  const name = action ? action.label : UI_TEXT.jumpScreen.padName(label, [UI_TEXT.jumpScreen.padKey[side], ...hints]);
  return (
    <button
      type="button"
      className={className}
      inert={inert}
      aria-disabled={action?.disabled === true ? true : undefined}
      ref={withoutTapClicks}
      aria-label={name}
      onPointerDown={(e) => {
        if (action) {
          e.preventDefault();
          if (action.disabled !== true) action.onActivate();
          return;
        }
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
        if (action) return;
        const prev = fingers.current.get(e.pointerId);
        if (prev === undefined) return;
        const next = place(e);
        fingers.current.set(e.pointerId, next);
        // A screen turned under the finger puts it elsewhere with no motion of its own.
        if (next.turn === prev.turn) onDrag(e.pointerId, next.y - prev.y);
      }}
      onPointerUp={(e) => {
        if (!action) release(e);
      }}
      onPointerCancel={(e) => {
        if (!action) release(e);
      }}
      // A capture lost with the finger still down: its release would reach another element.
      onLostPointerCapture={(e) => {
        if (!action) release(e);
      }}
      onClick={(e) => {
        // A keyboard press is a click without a pointer; a pointer press acted as it went down.
        if (action && e.detail === 0 && action.disabled !== true) action.onActivate();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Corners />
      {action ? (
        <span className="touch-pad-action-label">{action.label}</span>
      ) : (
        <>
          {title !== undefined && <span className="touch-pad-title">{title}</span>}
          {rest.map((hint) => (
            <Fragment key={hint}>
              {" "}
              <span className="touch-pad-hint">{hint}</span>
            </Fragment>
          ))}
        </>
      )}
    </button>
  );
}
