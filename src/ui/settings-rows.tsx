import type { ReactNode } from "react";
import { UI_TEXT } from "../text/ui-text";
import { splitRowText } from "./row-text";
import { useCleanupDraft, type CleanupRuleSpec } from "./cleanup-draft";

/** The value of a text shaped "label: value", for a row that shows its label at the left and this at the right. */
export function rowValue(text: string): string {
  return splitRowText(text).value ?? text;
}

/** The label of a text shaped "label: value". */
export function rowLabel(text: string): string {
  return splitRowText(text).label;
}

/** A yes or no setting: a row with its value at the right end and a real switch for the assistive technology. */
export function ToggleRow({
  label,
  checked,
  value,
  onChange,
  describedBy,
}: {
  label: string;
  checked: boolean;
  value: string;
  onChange: (checked: boolean) => void;
  describedBy?: string | undefined;
}) {
  return (
    <label className="row row-toggle">
      <span className="row-select-label">{label}</span>
      <span className="row-value" aria-hidden="true">
        {value}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        className="row-toggle-input"
        aria-label={label}
        aria-describedby={describedBy}
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </label>
  );
}

/** A number with a button on each side that lowers or raises it by a step. */
export function StepperRow(p: {
  group: string;
  downLabel: string;
  upLabel: string;
  text: string;
  atMin: boolean;
  atMax: boolean;
  onStep: (by: -1 | 1) => void;
}) {
  return (
    <div className="stepper settings-stepper" role="group" aria-label={p.group}>
      <button
        type="button"
        className="row pixel-button"
        aria-label={p.downLabel}
        aria-disabled={p.atMin}
        onClick={() => p.onStep(-1)}
      >
        -
      </button>
      <span className="stepper-value" role="status">
        {p.text}
      </span>
      <button
        type="button"
        className="row pixel-button"
        aria-label={p.upLabel}
        aria-disabled={p.atMax}
        onClick={() => p.onStep(1)}
      >
        +
      </button>
    </div>
  );
}

/** The note under a setting, named by it as its description. */
export function SettingNote({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p className="note" id={id}>
      {children}
    </p>
  );
}

/** A clean-up rule: a switch in its row and, when on, the number it keeps to; "never" when it is off. */
export function CleanupRow(p: CleanupRuleSpec & { label: string; unit: string }) {
  const on = p.value !== null;
  const { draft, setDraft, box, take } = useCleanupDraft(p);
  const inputLabel = `${p.label} (${p.unit})`;
  return (
    <div className={`row setting-cleanup${on ? " is-on" : ""}`}>
      <label className="setting-cleanup-toggle" onPointerDown={() => setDraft(null)}>
        <span className="row-select-label">{p.label}</span>
        {!on && (
          <span className="row-value" aria-hidden="true">
            {UI_TEXT.settings.never}
          </span>
        )}
        <input
          ref={box}
          type="checkbox"
          role="switch"
          aria-checked={on}
          className="row-toggle-input"
          aria-label={p.label}
          checked={on}
          onChange={(event) => p.onChange(event.currentTarget.checked ? p.fallback : null)}
        />
      </label>
      {on && (
        <span className="setting-cleanup-field">
          <input
            type="number"
            aria-label={inputLabel}
            min={p.min}
            max={p.max}
            step={p.step}
            value={draft ?? String(p.shown(p.value ?? p.fallback))}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onBlur={(event) => (event.relatedTarget === box.current ? setDraft(null) : take())}
            onKeyDown={(event) => {
              if (event.key === "Enter") take();
            }}
          />
          <span className="setting-cleanup-unit" aria-hidden="true">
            {p.unit}
          </span>
        </span>
      )}
    </div>
  );
}
