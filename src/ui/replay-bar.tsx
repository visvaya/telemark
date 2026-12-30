import { useEffect, useRef, type RefObject } from "react";
import { UI_TEXT } from "../text/ui-text";
import type { ReplayPosition } from "./jump-runs";
import { formatDecimal } from "./number-text";

/** Simulation frames per second, for the time a moment of a replay is told in. */
const FRAMES_PER_S = 70;
/** How far an arrow key moves the slider: a second, where one frame would show nothing while the replay plays. */
const KEY_STEP_FRAMES = FRAMES_PER_S;
const secondsOf = (frame: number): string => formatDecimal(frame / FRAMES_PER_S, 1);

interface Props {
  /** Where the replay being watched is; null before it has started. */
  position: () => ReplayPosition | null;
  /** Goes to a moment of the replay. */
  onSeek: (frame: number) => void;
  /** Out of reach of the keyboard and the pointer: the menu is open over the replay. */
  inert: boolean;
}

/** @internal Exported for tests. The moment an arrow key moves the slider to, or null for any other key. */
export function frameAfterKey(key: string, frame: number, length: number): number | null {
  if (key === "ArrowRight" || key === "ArrowUp") return Math.min(length, frame + KEY_STEP_FRAMES);
  if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(1, frame - KEY_STEP_FRAMES);
  return null;
}

/** Puts a moment of the replay on the slider and its time at both ends. */
function show(
  inputRef: RefObject<HTMLInputElement | null>,
  startRef: RefObject<HTMLSpanElement | null>,
  endRef: RefObject<HTMLSpanElement | null>,
  at: ReplayPosition,
  text: typeof UI_TEXT.jumpScreen.replay,
): void {
  const input = inputRef.current;
  if (input === null) return;
  input.max = String(at.length);
  input.value = String(at.frame);
  const fill = at.length > 0 ? Math.min(100, Math.max(0, (at.frame / at.length) * 100)) : 0;
  input.style.setProperty("--replay-fill", `${fill}%`);
  input.setAttribute("aria-valuetext", text.positionValue(secondsOf(at.frame), secondsOf(at.length)));
  const start = startRef.current;
  const end = endRef.current;
  if (start) start.textContent = text.positionAt(secondsOf(at.frame));
  if (end) end.textContent = text.positionAt(secondsOf(at.length));
}

/**
 * A slider under the picture of a replay. It follows the replay as it plays, straight on the page rather than
 * through a render per frame, and stands still under the finger; moving it goes to that moment.
 */
export function ReplayBar({ position, onSeek, inert }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLSpanElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);
  const held = useRef(false);
  const text = UI_TEXT.jumpScreen.replay;
  useEffect(() => {
    let frameId = 0;
    let shown: ReplayPosition | null = null;
    const follow = () => {
      const at = position();
      const moved = at !== null && (shown === null || at.frame !== shown.frame || at.length !== shown.length);
      if (at !== null && moved && !held.current) {
        shown = at;
        show(inputRef, startRef, endRef, at, text);
      }
      frameId = requestAnimationFrame(follow);
    };
    frameId = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frameId);
  }, [position, text]);
  const release = () => {
    held.current = false;
  };
  const seek = (frame: number, length: number) => {
    onSeek(frame);
    show(inputRef, startRef, endRef, { frame, length }, text);
  };
  return (
    <div className="replay-bar" inert={inert}>
      <span className="replay-bar-time replay-bar-start" aria-hidden="true" ref={startRef} />
      <input
        ref={inputRef}
        type="range"
        min={1}
        max={1}
        defaultValue={1}
        aria-label={text.position}
        onPointerDown={() => {
          held.current = true;
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onBlur={release}
        onKeyDown={(e) => {
          const slider = e.currentTarget;
          const length = Number(slider.max);
          const frame = frameAfterKey(e.key, Number(slider.value), length);
          if (frame === null) return;
          e.preventDefault();
          seek(frame, length);
        }}
        onChange={(e) => seek(Number(e.currentTarget.value), Number(e.currentTarget.max))}
      />
      <span className="replay-bar-time replay-bar-end" aria-hidden="true" ref={endRef} />
    </div>
  );
}
