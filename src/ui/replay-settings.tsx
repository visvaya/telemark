import { useId, useRef, useState } from "react";
import { REPLAY_SETTING_RANGES, type ReplaySettings, type Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { typedPositive } from "./typed-number";
import { RowLabel } from "./row-label";

const T = () => UI_TEXT.settings.replays;
const R = REPLAY_SETTING_RANGES;
const KB_PER_MB = 1000;
/** What a clean-up starts at when the player switches it on. */
const DEFAULT_MAX_AGE_DAYS = 30;
const DEFAULT_MAX_SIZE_KB = 2000;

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

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/**
 * A clean-up rule: a box that switches it on, and the number it keeps to. The number is taken when the field is
 * left or Enter is pressed, not on each key: a clean-up deletes replays, and "30" typed over to "365" passes "3".
 * Going to the box instead of leaving the field drops what was typed: it is the box that is being used then.
 */
function CleanupRule(p: {
  label: string;
  value: number | null;
  shown: (value: number) => number;
  fallback: number;
  min: number;
  max: number;
  step: number;
  stored: (shown: number) => number;
  onChange: (value: number | null) => void;
}) {
  const on = p.value !== null;
  // What is typed in the field until it is taken; null while the field shows the number that is kept.
  const [draft, setDraft] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const take = () => {
    const typed = typedPositive(draft ?? "");
    if (typed !== null) p.onChange(p.stored(clamp(typed, p.min, p.max)));
    setDraft(null);
  };
  return (
    <div className="settings-rule">
      {/* A press on the label comes before the field is left, so it drops the draft before the blur could take it. */}
      <label className="settings-check" onPointerDown={() => setDraft(null)}>
        <input
          ref={box}
          type="checkbox"
          checked={on}
          onChange={(e) => p.onChange(e.currentTarget.checked ? p.fallback : null)}
        />
        {p.label}
      </label>
      <input
        type="number"
        disabled={!on}
        min={p.min}
        max={p.max}
        step={p.step}
        value={draft ?? p.shown(p.value ?? p.fallback)}
        onChange={(e) => setDraft(e.currentTarget.value)}
        onBlur={(e) => (e.relatedTarget === box.current ? setDraft(null) : take())}
        onKeyDown={(e) => {
          if (e.key === "Enter") take();
        }}
      />
    </div>
  );
}

/** Shows or hides the slider under the picture of a replay, with a note that says what the slider does (unless `note` is false). */
export function ReplaySliderToggle({ replays, onSettings, note = true, rows = false }: Props & NoteProps) {
  const noteId = useId();
  return (
    <>
      <button
        type="button"
        className="row pixel-button"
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

/** What is kept of the replays besides the hill records, what goes on its own, and the slider of a replay. */
export function ReplaySettingsControls({ replays, onSettings }: Props) {
  const set = (change: Partial<ReplaySettings>) => onSettings({ replays: { ...replays, ...change } });
  const counts: readonly number[] = R.RECENT_COUNTS;
  const next = counts[(counts.indexOf(replays.recentCount) + 1) % counts.length] ?? 0;
  return (
    <section className="settings-group" aria-label={T().group}>
      <h2 className="hill-section-title">{T().group}</h2>
      <button type="button" className="row pixel-button" onClick={() => set({ recentCount: next })}>
        {T().recent(replays.recentCount)}
      </button>
      <ReplaySliderToggle replays={replays} onSettings={onSettings} />
      <CleanupRule
        label={T().maxAge}
        value={replays.maxAgeDays}
        shown={(days) => days}
        stored={(days) => Math.round(days)}
        fallback={DEFAULT_MAX_AGE_DAYS}
        min={R.MAX_AGE_DAYS_MIN}
        max={R.MAX_AGE_DAYS_MAX}
        step={1}
        onChange={(maxAgeDays) => set({ maxAgeDays })}
      />
      <CleanupRule
        label={T().maxSize}
        value={replays.maxSizeKb}
        shown={(kb) => kb / KB_PER_MB}
        stored={(mb) => Math.round(mb * KB_PER_MB)}
        fallback={DEFAULT_MAX_SIZE_KB}
        min={R.MAX_SIZE_KB_MIN / KB_PER_MB}
        max={R.MAX_SIZE_KB_MAX / KB_PER_MB}
        step={0.1}
        onChange={(maxSizeKb) => set({ maxSizeKb })}
      />
      <p className="note">{T().recordsStay}</p>
    </section>
  );
}
