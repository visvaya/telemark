import {
  entryBytes,
  pointsRuleOf,
  sameReplay,
  type Shelf,
  type ShelfEntry,
  type ShelfKind,
} from "../storage/replay-shelf";
import { UI_TEXT } from "../text/ui-text";
import { FoldHeading } from "./fold-heading";
import { typeset } from "./typeset";
import { formatDistance, formatPoints, formatSize } from "./number-text";
import { replayHillLabel } from "./replay-hill";
import { GROUPS, groupEntries } from "./replay-order";
import { RPL_EXPORT_OFFERED, rplExportable } from "./rpl-export";

const T = () => UI_TEXT.replays;

/** The name of a replay: its hill, and the jumper's name for a file of the original. */
const replayName = (entry: ShelfEntry): string => {
  const name = replayHillLabel(entry);
  const jumper = entry.replay.kind === "original" ? entry.replay.jumperName : undefined;
  return jumper === undefined ? name : `${name}${UI_TEXT.punctuation.parts}${jumper}`;
};

/** The day and the time of a replay, to the second, so that jumps of one session are told apart. */
function whenText(dateIso: string): string {
  const when = new Date(dateIso);
  const locale = UI_TEXT.format.dateLocale;
  return T().when(when.toLocaleDateString(locale), when.toLocaleTimeString(locale));
}

/** The line under a replay's name: its result, when it was jumped and what it weighs. */
function rowText(entry: ShelfEntry): string {
  const { distanceM, points, fell } = entry.result;
  return T().row(
    T().distance(formatDistance(distanceM, false), fell),
    formatPoints(points, pointsRuleOf(entry)),
    whenText(entry.dateIso),
    formatSize(entryBytes(entry)),
  );
}

/**
 * A message framed where it belongs, like the note under the button that quits the game: in the colour of the game,
 * or in red for what did not work. A screen reader hears it from the status of the screen instead. The text is set as
 * every framed note's (`typeset`).
 */
export function FramedNote({ text, error }: { text: string; error: boolean }) {
  return (
    <p className={error ? "note framed-note error-frame" : "note framed-note"} aria-hidden="true">
      {typeset(text)}
    </p>
  );
}

interface ListProps {
  shelf: Shelf;
  selected: ReadonlySet<string>;
  /** The replay whose removal waits for a second press. */
  confirming: string | null;
  /** What the screen tells, shown under the replay it is about. */
  note: { text: string; error: boolean; at: string } | null;
  /** The groups the player folded. */
  folded: ReadonlySet<ShelfKind>;
  /** Folds a group, or opens it. */
  onFold: (kind: ShelfKind, fold: boolean) => void;
  onToggle: (entry: ShelfEntry) => void;
  onWatch: (entry: ShelfEntry) => void;
  onKeep: (entry: ShelfEntry) => void;
  onRemove: (entry: ShelfEntry) => void;
  /** Gives the replay as a file of the original game. */
  onExportRpl: (entry: ShelfEntry) => void;
}

function ReplayRow({
  entry,
  p,
  keepable,
  mainAction,
}: {
  entry: ShelfEntry;
  p: ListProps;
  keepable: boolean;
  mainAction: boolean;
}) {
  const name = replayName(entry);
  return (
    <li className="replay-row" data-replay-id={entry.id}>
      <label className="settings-check replay-row-hill">
        <input
          type="checkbox"
          aria-label={T().select(name)}
          checked={p.selected.has(entry.id)}
          onChange={() => p.onToggle(entry)}
        />
        {name}
      </label>
      <span className="replay-row-detail">{rowText(entry)}</span>
      <span className="replay-row-actions">
        <button
          type="button"
          className={mainAction ? "row pixel-button small-button main-action" : "row pixel-button small-button"}
          aria-label={T().rowAction(T().watch, name)}
          onClick={() => p.onWatch(entry)}
        >
          {T().watch}
        </button>
        {keepable && (
          <button
            type="button"
            className="row pixel-button small-button"
            aria-label={T().rowAction(entry.kind === "record" ? T().keepForGood : T().keep, name)}
            onClick={() => p.onKeep(entry)}
          >
            {/* A record's replay goes once the record is beaten; kept, it stays. */}
            {entry.kind === "record" ? T().keepForGood : T().keep}
          </button>
        )}
        {RPL_EXPORT_OFFERED && rplExportable(entry) && (
          <button
            type="button"
            className="row pixel-button small-button"
            aria-label={T().rplExportLabel(name)}
            onClick={() => p.onExportRpl(entry)}
          >
            {T().rplExport}
          </button>
        )}
        <button
          type="button"
          className="row pixel-button small-button"
          aria-label={p.confirming === entry.id ? T().confirmRemoveRow(name) : T().rowAction(T().remove, name)}
          onClick={() => p.onRemove(entry)}
        >
          {p.confirming === entry.id ? T().confirmRemove : T().remove}
        </button>
      </span>
      {p.note?.at === entry.id && <FramedNote text={p.note.text} error={p.note.error} />}
    </li>
  );
}

/**
 * The replays in groups (hill records, kept, last and read jumps, the newest first in each), each folding from its
 * heading. The heading stays a heading for a screen reader: the button is inside it.
 */
export function ReplayList(p: ListProps) {
  const kept = p.shelf.filter((e) => e.kind === "kept");
  const firstEntry = GROUPS.flatMap((kind) => groupEntries(p.shelf, kind))[0]?.id;
  return GROUPS.map((kind) => {
    const entries = groupEntries(p.shelf, kind);
    if (entries.length === 0) return null;
    const open = !p.folded.has(kind);
    const ticked = entries.filter((entry) => p.selected.has(entry.id)).length;
    const tickedId = !open && ticked > 0 ? `ticked-${kind}` : undefined;
    return (
      <section key={kind} className="replay-group" aria-label={T().groups[kind]}>
        <FoldHeading open={open} describedBy={tickedId} count={entries.length} onToggle={() => p.onFold(kind, open)}>
          {T().groups[kind]}
        </FoldHeading>
        {tickedId !== undefined && (
          <p className="note" id={tickedId}>
            {T().foldedSelected(ticked)}
          </p>
        )}
        {open && (
          <ul className="replay-list">
            {entries.map((entry) => (
              <ReplayRow
                key={entry.id}
                entry={entry}
                p={p}
                keepable={kind !== "kept" && !kept.some((k) => sameReplay(k, entry))}
                mainAction={entry.id === firstEntry}
              />
            ))}
          </ul>
        )}
      </section>
    );
  });
}
