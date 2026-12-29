import type { ReactNode } from "react";
import { REPLAY_SPEED_LABEL, type ReplayView } from "./jump-replay";
import type { ReplayPosition } from "./jump-runs";
import { UI_TEXT } from "../text/ui-text";
import { ReplayBar } from "./replay-bar";
import { splitRowText } from "./row-text";

const JS = () => UI_TEXT.jumpScreen;

interface Props {
  replay: ReplayView;
  /** Where the replay is, for the slider and its times. */
  position: () => ReplayPosition | null;
  onSeek: (frame: number) => void;
  /** Whether the slider under the picture is shown (the setting of the replays). */
  slider: boolean;
  /** Pauses the replay, or lets it play on. */
  onTogglePause: () => void;
  onSpeed: () => void;
  onFromStart: () => void;
  /** Keeps the jump of the player's replay; absent for a replay opened from the list. */
  onKeep?: (() => void) | undefined;
  /** Exports the replay; absent when there is nothing to export. */
  onExport?: (() => void) | undefined;
  /** The way off the replay: back to jumping, or back to the replays. */
  onBack: () => void;
  backLabel: string;
  /** Another way off an opened replay: jump again on its hill. */
  onJumpHere?: (() => void) | undefined;
  /** What came of an action, such as an export. */
  note: ReactNode;
  inert: boolean;
}

/** One row of the replay's controls, with the value of a choice at the end. */
function ReplayRow(p: { text: string; main?: boolean; onClick: () => void; disabled?: boolean }) {
  const { label, value } = splitRowText(p.text);
  return (
    <button
      type="button"
      className={p.main === true ? "row pixel-button replay-row main-action" : "row pixel-button replay-row"}
      aria-label={value === null ? undefined : p.text}
      aria-disabled={p.disabled === true ? true : undefined}
      onClick={p.disabled === true ? undefined : p.onClick}
    >
      <span>{label}</span>
      {value !== null && (
        <>
          {" "}
          <span className="row-value">{value}</span>
        </>
      )}
    </button>
  );
}

/**
 * The controls under the picture while a replay plays, as the replay screen shows them: the bar with its times,
 * pause, tempo, from the start, keeping and exporting the jump, and the way back.
 */
export function ReplayControls(p: Props) {
  const text = JS().replay;
  const speed = text.speed(REPLAY_SPEED_LABEL[p.replay.speed]);
  return (
    <div className="replay-controls" inert={p.inert}>
      {p.slider && <ReplayBar position={p.position} onSeek={p.onSeek} inert={p.inert} />}
      <div className="replay-actions">
        <ReplayRow
          main
          text={p.replay.paused ? UI_TEXT.competition.resume : JS().pauseTitle}
          onClick={p.onTogglePause}
        />
        <ReplayRow text={speed} onClick={p.onSpeed} />
        <ReplayRow text={text.fromStart} onClick={p.onFromStart} />
        {p.onKeep && <ReplayRow text={UI_TEXT.replays.keep} onClick={p.onKeep} />}
        {p.onExport && <ReplayRow text={UI_TEXT.replays.rplExport} onClick={p.onExport} />}
        <ReplayRow text={p.backLabel} onClick={p.onBack} />
        {p.onJumpHere && <ReplayRow text={text.jumpHere} onClick={p.onJumpHere} />}
      </div>
      {p.note}
    </div>
  );
}
