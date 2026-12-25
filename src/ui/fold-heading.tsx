import type { ReactNode } from "react";

interface Props {
  open: boolean;
  onToggle: () => void;
  describedBy?: string | undefined;
  children: ReactNode;
}

/** The heading of a long section, which is the button that folds it. It stays a heading for a screen reader. */
export function FoldHeading({ open, onToggle, describedBy, children }: Props) {
  return (
    <h2 className="hill-section-title replay-group-title">
      <button
        type="button"
        className="pixel-button"
        aria-expanded={open}
        aria-describedby={describedBy}
        onClick={onToggle}
      >
        <span className="fold-marker" aria-hidden="true" />
        {children}
      </button>
    </h2>
  );
}
