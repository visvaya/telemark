import type { RefObject } from "react";

/** A row of the question screens whose second line tells what the choice does. */
export function ChoiceRow({
  label,
  note,
  main,
  buttonRef,
  onClick,
}: {
  label: string;
  /** The second line under the label, when there is one. */
  note?: string;
  /** Whether this is the safe answer, which carries the cursor frame. */
  main?: boolean;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={main === true ? "row pixel-button main-action" : "row pixel-button"}
      ref={buttonRef}
      onClick={onClick}
    >
      <span className="row-text">
        <span>{label}</span>
        {note !== undefined && <span className="row-second">{note}</span>}
      </span>
    </button>
  );
}
