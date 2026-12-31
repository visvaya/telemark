import type { ReactNode } from "react";
import type { Outfit } from "../game/outfit";
import { OUTFIT_SWATCHES } from "../render/palette";
import { UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import { hyphenateName } from "./name-hyphens";

const T = () => UI_TEXT.competition;

/** The sections of a competition setup that fold. */
export type SetupSection = "hills" | "players" | "rivals" | "rules" | "teams" | "turns-players";

/** The long lists of a competition setup that show a part and open the rest. */
type SetupExpanded = "hills" | "rivals";

/** A set of folded sections and the way a heading folds one; a screen may have sections of its own. */
export interface FoldView<Id extends string = SetupSection> {
  readonly folded: Readonly<Record<string, boolean>>;
  readonly onFold: (section: Id) => void;
}

/** What the setup screens remember while the game stays open: folded sections and opened lists. */
export interface SetupFolds extends FoldView {
  readonly expanded: Readonly<Record<string, boolean>>;
  onExpand: (list: SetupExpanded) => void;
}

/** A list with one item changed; the rest keep their places. */
export const replaced = <T,>(list: readonly T[], index: number, value: T): T[] =>
  list.map((item, i) => (i === index ? value : item));

/** A section of the setup under a heading that folds it, with what it holds at the right end of the heading. */
export function FoldSection<Id extends string = SetupSection>({
  id,
  title,
  count,
  view,
  className,
  children,
}: {
  id: Id;
  title: string;
  count?: ReactNode;
  view: FoldView<Id>;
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

/** A row of a list of competitors, teams or players: its box takes part, the rest of the row opens its editor. */
export function EntryRow({
  id,
  name,
  drawnName,
  checked = false,
  onChange,
  onOpen,
  value,
  leading,
  lockedBy,
  rowClassName,
}: {
  id: string;
  /** The name the row shows and its box is named after. */
  name: string;
  /** The name as the row shows it, for a screen that divides names its own way. */
  drawnName?: ReactNode;
  checked?: boolean;
  /** Without it the row has no box, as a row of players that is only opened. */
  onChange?: ((on: boolean) => void) | undefined;
  /** Without it the row is plain text, as the player's own row. */
  onOpen?: (() => void) | undefined;
  value?: ReactNode;
  leading?: ReactNode;
  /** The id of the note that says why the box cannot be changed; when there is one. */
  lockedBy?: string | undefined;
  /** An extra class of the row itself, such as marking the player's own row. */
  rowClassName?: string | undefined;
}) {
  const locked = lockedBy === undefined ? {} : { "aria-disabled": true, "aria-describedby": lockedBy };
  const content = (
    <>
      <span className="row-main">
        {leading}
        <span className="contest-entry-name">{drawnName ?? hyphenateName(name)}</span>
      </span>
      {value !== undefined && <span className="row-value">{value}</span>}
    </>
  );
  const className = rowClassName === undefined ? "row contest-entry-open" : `row contest-entry-open ${rowClassName}`;
  return (
    <li className="contest-entry">
      {onChange !== undefined && (
        <label className="contest-entry-check">
          <input
            type="checkbox"
            aria-label={T().takesPart(name)}
            checked={checked}
            onChange={(e) => onChange(e.currentTarget.checked)}
            {...locked}
          />
        </label>
      )}
      {onOpen === undefined ? (
        <span id={id} className={className}>
          {content}
        </span>
      ) : (
        <button type="button" id={id} className={`${className} pixel-button`} onClick={onOpen}>
          {content}
        </button>
      )}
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
