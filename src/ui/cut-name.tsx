import type { ReactNode } from "react";
import { NUMBERED_NAME } from "./competition-names";
import { Fitted } from "./fitted";

/**
 * A name on one line, cut with an ellipsis where it has no room. A number it ends with stays whole after the ellipsis,
 * as it can be all that tells two names apart. The children are the flag before it.
 */
export function CutName({ name, className, children }: { name: string; className: string; children?: ReactNode }) {
  const [, head, number] = NUMBERED_NAME.exec(name) ?? [];
  if (head === undefined) {
    return (
      <span className={className} data-ellipsis="">
        {children}
        <span>{name}</span>
      </span>
    );
  }
  return (
    <span className={`${className} contest-numbered`}>
      {children}
      <span className="contest-numbered-head" data-ellipsis="">
        <span>{head}</span>
      </span>
      <span className="contest-numbered-number">{number}</span>
    </span>
  );
}

/**
 * A name in a table, after its flag: the full one, and where the screen is narrow the short one in its place. The full
 * form stays in the row's name for screen readers.
 */
export function NameInTable({ full, short, children }: { full: string; short: string; children?: ReactNode }) {
  if (short === full) {
    return (
      <CutName name={full} className="contest-who">
        {children}
      </CutName>
    );
  }
  return (
    <span className="contest-who" data-ellipsis="">
      {children}
      <Fitted long={full} short={short} />
    </span>
  );
}
