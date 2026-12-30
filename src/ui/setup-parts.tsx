import type { ReactNode } from "react";
import type { Outfit } from "../game/outfit";
import { OUTFIT_SWATCHES } from "../render/palette";
import { UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import { hyphenateName } from "./name-hyphens";

const T = () => UI_TEXT.competition;

/** The sections of a competition setup that fold. */
export type SetupSection = "hills" | "players" | "rivals" | "rules" | "teams";

/** The long lists of a competition setup that show a part and open the rest. */
type SetupExpanded = "hills" | "rivals";

/** What the setup screens remember while the game stays open: folded sections and opened lists. */
export interface SetupFolds {
  folded: Readonly<Record<string, boolean>>;
  expanded: Readonly<Record<string, boolean>>;
  onFold: (section: SetupSection) => void;
  onExpand: (list: SetupExpanded) => void;
}

/** A list with one item changed; the rest keep their places. */
export const replaced = <T,>(list: readonly T[], index: number, value: T): T[] =>
  list.map((item, i) => (i === index ? value : item));

/** A section of the setup under a heading that folds it, with what it holds at the right end of the heading. */
export function FoldSection({
  id,
  title,
  count,
  view,
  className,
  children,
}: {
  id: SetupSection;
  title: string;
  count?: ReactNode;
  view: SetupFolds;
  className?: string;
  children: ReactNode;
}) {
  const open = view.folded[id] !== true;
  const titleId = `${id}-title`;
  return (
    <section
      className={className === undefined ? "settings-group" : `settings-group ${className}`}
      aria-labelledby={titleId}
    >
      <FoldHeading open={open} onToggle={() => view.onFold(id)} count={count}>
        <span id={titleId}>{title}</span>
      </FoldHeading>
      {open && children}
    </section>
  );
}

/** A row of a list of competitors or teams: its box takes part, the rest of the row opens its editor. */
export function EntryRow({
  id,
  name,
  checked,
  onChange,
  onOpen,
  value,
  leading,
  lockedBy,
}: {
  id: string;
  /** The name the row shows and its box is named after. */
  name: string;
  checked: boolean;
  onChange: (on: boolean) => void;
  onOpen: () => void;
  value?: ReactNode;
  leading?: ReactNode;
  /** The id of the note that says why the box cannot be changed; when there is one. */
  lockedBy?: string | undefined;
}) {
  const locked = lockedBy === undefined ? {} : { "aria-disabled": true, "aria-describedby": lockedBy };
  return (
    <li className="contest-entry">
      <label className="contest-entry-check">
        <input
          type="checkbox"
          aria-label={T().takesPart(name)}
          checked={checked}
          onChange={(e) => onChange(e.currentTarget.checked)}
          {...locked}
        />
      </label>
      <button type="button" id={id} className="row pixel-button contest-entry-open" onClick={onOpen}>
        <span className="row-main">
          {leading}
          <span className="contest-entry-name">{hyphenateName(name)}</span>
        </span>
        {value !== undefined && <span className="row-value">{value}</span>}
      </button>
    </li>
  );
}

/** The row of a long list that opens the rest, with how many are left out. */
export function RemainingRow({ label, count, onClick }: { label: string; count: number; onClick: () => void }) {
  return (
    <button type="button" className="row pixel-button contest-remaining" onClick={onClick}>
      <span className="row-main">{label}</span>
      <span className="row-value">{count}</span>
    </button>
  );
}

/** The colours of a team as a small square, the way its jumpers wear its trousers. */
export function OutfitSwatch({ outfit }: { outfit: Outfit }) {
  const rgb = OUTFIT_SWATCHES[outfit.pants];
  return (
    <span
      className="contest-outfit-swatch"
      style={rgb === undefined ? undefined : { background: `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})` }}
      aria-hidden="true"
    />
  );
}
