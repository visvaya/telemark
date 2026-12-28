import { useId } from "react";
import type { ReplaySettings, Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { RowLabel } from "./row-label";

const T = () => UI_TEXT.settings.replays;

interface Props {
  replays: ReplaySettings;
  onSettings: (change: Partial<Settings>) => void;
}

/** The two switches with a note: the jump menu leaves the note out, because it takes much room there. */
interface NoteProps {
  note?: boolean;
  /** A row of the pause menu, with its value at the right end. */
  rows?: boolean;
}

/** Shows or hides the slider under the picture of a replay, with a note that says what the slider does (unless `note` is false). */
export function ReplaySliderToggle({ replays, onSettings, note = true, rows = false }: Props & NoteProps) {
  const noteId = useId();
  return (
    <>
      <button
        type="button"
        className="row pixel-button"
        aria-label={replays.slider ? T().sliderOn : T().sliderOff}
        aria-describedby={note ? noteId : undefined}
        onClick={() => onSettings({ replays: { ...replays, slider: !replays.slider } })}
      >
        <RowLabel text={replays.slider ? T().sliderOn : T().sliderOff} rows={rows} />
      </button>
      {note && (
        <p className="note" id={noteId}>
          {T().sliderNote}
        </p>
      )}
    </>
  );
}

/** Whether the hill's record runs beside each training jump as a ghost: a setting of the jumps, not of the list. */
export function RecordGhostToggle({
  recordGhost,
  onSettings,
  note = true,
  rows = false,
}: { recordGhost: boolean } & Pick<Props, "onSettings"> & NoteProps) {
  const noteId = useId();
  return (
    <>
      <button
        type="button"
        className="row pixel-button"
        aria-label={recordGhost ? T().ghostOn : T().ghostOff}
        aria-describedby={note ? noteId : undefined}
        onClick={() => onSettings({ recordGhost: !recordGhost })}
      >
        <RowLabel text={recordGhost ? T().ghostOn : T().ghostOff} rows={rows} />
      </button>
      {note && (
        <p className="note" id={noteId}>
          {T().ghostNote}
        </p>
      )}
    </>
  );
}
