import type { ReactNode } from "react";

interface Props {
  open: boolean;
  onToggle: () => void;
  describedBy?: string | undefined;
  /** What the section holds, at the right end of its heading. */
  count?: ReactNode;
  children: ReactNode;
}

/** The heading of a long section, which is the button that folds it. It stays a heading for a screen reader. */
export function FoldHeading({ open, onToggle, describedBy, count, children }: Props) {
  return (
    <h2 className="fold-heading hill-section-title replay-group-title">
      <button
        type="button"
        className="row pixel-button fold-heading-button"
        aria-expanded={open}
        aria-describedby={describedBy}
        onClick={onToggle}
      >
        <span className="fold-heading-label">
          <svg
            className="fold-marker"
            aria-hidden="true"
            width="21"
            height="21"
            viewBox="0 0 7 7"
            shapeRendering="crispEdges"
          >
            <path
              fill="currentColor"
              d={open ? "M0 2h7v1H0zM1 3h5v1H1zM2 4h3v1H2zM3 5h1v1H3z" : "M2 0h1v7H2zM3 1h1v5H3zM4 2h1v3H4zM5 3h1v1H5z"}
            />
          </svg>
          <span className="fold-heading-title">{children} </span>
        </span>
        {count !== undefined && <span className="row-value">{count}</span>}
      </button>
    </h2>
  );
}
