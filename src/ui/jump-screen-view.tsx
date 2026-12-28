import type { ComponentProps, ReactNode, RefObject } from "react";
import { UI_TEXT } from "../text/ui-text";
import { JumpMenu } from "./jump-menu";
import { TouchPad, type PadAction } from "./touch-pad";
import type { useSteering } from "./use-steering";

const JUMP_TEXT = () => UI_TEXT.jumpScreen;

/** What the touch zones of a jump say at the moment of its phase. */
export type PadPhase = "gate" | "takeoff" | "flight" | "after";

/** The hint of one zone in the current phase and how it is toned. */
function zoneHints(phase: PadPhase, side: "left" | "right"): { hints: readonly string[]; look?: "quiet" | "start" } {
  if (phase === "gate")
    return side === "left"
      ? { hints: [JUMP_TEXT().leftPadHints[0], JUMP_TEXT().gatePadHint], look: "quiet" }
      : { hints: [JUMP_TEXT().startPad], look: "start" };
  if (phase === "takeoff") return { hints: [UI_TEXT.hud.prompts.touch.takeoff] };
  return { hints: JUMP_TEXT()[side === "left" ? "leftPadHints" : "rightPadHints"] };
}

/** One touch zone of the screen, a half of it for each hand; unseen where the whole screen steers. */
function Zone(p: {
  side: "left" | "right";
  steering: ReturnType<typeof useSteering>;
  inert: boolean;
  replaying: boolean;
  phase: PadPhase;
  action?: PadAction | undefined;
}) {
  const { side, steering, phase } = p;
  const zones = steering.controls === "touch";
  const shown = zones ? zoneHints(phase, side) : { hints: [] };
  return (
    <TouchPad
      side={side}
      inert={p.inert || p.replaying}
      idle={p.replaying}
      action={p.action}
      look={shown.look}
      hints={shown.hints}
      label={zones ? JUMP_TEXT()[`${side}Pad`] : JUMP_TEXT()[`${side}PadTilt`]}
      onPress={(finger, down, held, alone) => steering.pressZone(side, finger, down, held, alone)}
      onDrag={(finger, dy) => steering.dragZone(side, finger, dy)}
    />
  );
}

/** The button that skips a watched computer jump: the jump is computed already, so it only moves on. */
export function SkipButton({ onSkip, touch }: { onSkip: () => void; touch: boolean }) {
  return (
    <button type="button" className="row pixel-button skip-button" onClick={onSkip}>
      {UI_TEXT.competition.skip}
      {touch ? "" : UI_TEXT.competition.skipKey}
    </button>
  );
}

/** The button that opens the menu: a pause sign, a row on an upright phone, or with a mouse the key that does the same. */
export function PauseButton(props: {
  touch: boolean;
  menuOpen: boolean;
  replayMenu?: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onPause: () => void;
}) {
  const { touch, menuOpen, replayMenu = false } = props;
  const rowLabel = replayMenu ? UI_TEXT.competition.menu : JUMP_TEXT().pauseTitle;
  const label = replayMenu ? UI_TEXT.competition.menu : touch ? JUMP_TEXT().pause : JUMP_TEXT().pauseKeyName;
  return (
    <button
      type="button"
      className="pause-button"
      aria-label={label}
      aria-expanded={menuOpen}
      inert={menuOpen}
      ref={props.buttonRef}
      onClick={props.onPause}
    >
      {touch ? (
        <>
          <svg
            className="pause-icon"
            viewBox="0 0 6 6"
            width="18"
            height="18"
            shapeRendering="crispEdges"
            aria-hidden="true"
          >
            <rect x="0" y="0" width="2" height="6" fill="currentColor" />
            <rect x="4" y="0" width="2" height="6" fill="currentColor" />
          </svg>
          <span className="pause-row-label">{rowLabel}</span>
        </>
      ) : (
        <span className="pause-key-label" aria-hidden="true">
          {JUMP_TEXT().pauseKey}
        </span>
      )}
    </button>
  );
}

/** A short note over the picture: what became of a jump kept with the S key. */
export function KeepNote({ text }: { text: string }) {
  return (
    <p className="keep-note" role="status">
      {text}
    </p>
  );
}

/** The picture with the band and hints over it, and the notes at its top. */
export function ScreenPicture(p: {
  stageRef: RefObject<HTMLDivElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  diagnosticsRef: RefObject<HTMLPreElement | null>;
  label: string;
  inert: boolean;
  overlays: ReactNode;
  keepNote: ReactNode;
  skip: ReactNode;
  diagnostics: boolean;
}) {
  return (
    <div className="game-stage" ref={p.stageRef} inert={p.inert}>
      <div className="jump-picture">
        <canvas ref={p.canvasRef} tabIndex={-1} role="img" aria-label={p.label} />
        {p.overlays}
      </div>
      {p.keepNote}
      {p.skip}
      {p.diagnostics && <pre className="jump-diagnostics" aria-hidden="true" ref={p.diagnosticsRef} />}
    </div>
  );
}

/** The touch areas under the picture (or over it on a phone held sideways) and their after-jump actions. */
export function ScreenTouchArea(p: {
  steering: ReturnType<typeof useSteering>;
  inert: boolean;
  replaying: boolean;
  leftAction?: PadAction | undefined;
  rightAction?: PadAction | undefined;
  afterJump: boolean;
  phase: PadPhase;
  zones: boolean;
  landscape: boolean;
  competing: boolean;
  onChangeHill: () => void;
  notes: ReactNode;
}) {
  const hasExtra = p.afterJump && p.zones && !p.landscape && !p.competing;
  return (
    <div className={hasExtra ? "touch-area has-extra" : "touch-area"}>
      <div className="screen-notes">{p.notes}</div>
      <div className="touch-pads">
        <Zone
          side="left"
          steering={p.steering}
          inert={p.inert}
          replaying={p.replaying}
          phase={p.phase}
          action={p.leftAction}
        />
        <Zone
          side="right"
          steering={p.steering}
          inert={p.inert}
          replaying={p.replaying}
          phase={p.phase}
          action={p.rightAction}
        />
      </div>
      {hasExtra && (
        <button type="button" className="touch-extra-button" onClick={p.onChangeHill}>
          {JUMP_TEXT().changeHill}
        </button>
      )}
    </div>
  );
}

/** The open pause menu covers the screen: it is a dialog with a name, and what is behind it is inert. */
export function ScreenMenu({ menuOpen, ...spec }: ComponentProps<typeof JumpMenu>) {
  const dialog = menuOpen ? { role: "dialog", "aria-modal": true, "aria-label": JUMP_TEXT().menuName } : {};
  return (
    <div className="game-toolbar" {...dialog}>
      <JumpMenu menuOpen={menuOpen} {...spec} />
    </div>
  );
}
