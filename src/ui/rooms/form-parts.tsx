import type { RefObject } from "react";
import { UI_TEXT } from "../../text/ui-text";
import { NameEntry } from "../name-entry";

/** The line that says what is wrong with a form, or stays silent before there is anything to say. */
export function FormProblem({
  id,
  text,
  noteRef,
  role = "alert",
}: {
  id: string;
  text: string | null;
  noteRef: RefObject<HTMLParagraphElement | null>;
  role?: "alert" | "status";
}) {
  return (
    <div role={role}>
      {text !== null && (
        <p id={id} className="note error" tabIndex={-1} ref={noteRef}>
          {text}
        </p>
      )}
    </div>
  );
}

/** The submit row of a small form, with its way back. */
export function FormButtons({ busy, submit, onBack }: { busy: boolean; submit: string; onBack: () => void }) {
  return (
    <div className="rooms-actions">
      <button type="submit" className="row pixel-button main-action" aria-disabled={busy}>
        {submit}
      </button>
      <button type="button" className="row pixel-button" onClick={onBack}>
        {UI_TEXT.back}
      </button>
    </div>
  );
}

/** The name field of a room form, required unless `optional`, with the way it marks a problem and names its line. */
export function PlayerNameField({
  label,
  value,
  inputRef,
  invalid,
  describedBy,
  onType,
  optional = false,
}: {
  label: string;
  value: string;
  inputRef: RefObject<HTMLInputElement | null>;
  invalid: boolean;
  describedBy: string | undefined;
  onType: (text: string) => void;
  optional?: boolean;
}) {
  return (
    <NameEntry
      ref={inputRef}
      label={label}
      value={value}
      aria-invalid={invalid}
      aria-required={!optional}
      aria-describedby={describedBy}
      onType={onType}
    />
  );
}
