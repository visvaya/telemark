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

const T = () => UI_TEXT.replays;

/** The name of a replay: its hill, and the jumper's name for a file of the original. */
export const replayName = (entry: ShelfEntry): string => {
  const name = replayHillLabel(entry);
  const jumper = entry.replay.kind === "original" ? entry.replay.jumperName : undefined;
  return jumper === undefined ? name : `${name}${UI_TEXT.punctuation.parts}${jumper}`;
};

/** The day and the time of a replay, short and on one line. */
export function whenText(dateIso: string): string {
  const at = new Date(dateIso);
  const day = new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { dateStyle: "short" }).format(at);
  const time = new Intl.DateTimeFormat(UI_TEXT.format.dateLocale, { timeStyle: "short" }).format(at);
  return T().when(day, time);
}

/** The name of a replay as its controls name it: its name, and the day and time it was jumped. */
const replaySpokenName = (entry: ShelfEntry): string =>
  [replayName(entry), whenText(entry.dateIso)].join(UI_TEXT.punctuation.list);

/** The second line of a replay's row: its distance, points, day and time, and its size. */
function resultLine(entry: ShelfEntry): string {
  const { distanceM, points, fell } = entry.result;
  const distance = UI_TEXT.replays.distance(formatDistance(distanceM, false), fell);
  return T().row(
    distance,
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
  /** What the screen tells, shown under the replay it is about. */
  note: { text: string; error: boolean; at: string } | null;
  /** The groups the player folded. */
  folded: ReadonlySet<ShelfKind>;
  /** Folds a group, or opens it. */
  onFold: (kind: ShelfKind, fold: boolean) => void;
  onToggle: (entry: ShelfEntry) => void;
  onWatch: (entry: ShelfEntry) => void;
  onKeep: (entry: ShelfEntry) => void;
}

function ReplayRow({
  entry,
  p,
  mainAction,
  keepable,
}: {
  entry: ShelfEntry;
  p: ListProps;
  mainAction: boolean;
  keepable: boolean;
}) {
  const name = replayName(entry);
  const spoken = replaySpokenName(entry);
  const result = resultLine(entry);
  return (
    <li className="replay-row" data-replay-id={entry.id}>
      <label className="settings-check replay-check">
        <input
          type="checkbox"
          aria-label={T().select(spoken)}
          checked={p.selected.has(entry.id)}
          onChange={() => p.onToggle(entry)}
        />
      </label>
      <button
        type="button"
        className={mainAction ? "replay-open main-action" : "replay-open"}
        onClick={() => p.onWatch(entry)}
      >
        <span className="sr-only">{`${T().watch}: `}</span>
        <span className="replay-open-name">{name}</span>
        <span className="replay-open-result">{result}</span>
      </button>
      {keepable && (
        <button
          type="button"
          className="row pixel-button small-button replay-keep"
          aria-label={T().rowAction(entry.kind === "record" ? T().keepForGood : T().keep, spoken)}
          onClick={() => p.onKeep(entry)}
        >
          {entry.kind === "record" ? T().keepForGood : T().keep}
        </button>
      )}
      {p.note?.at === entry.id && <FramedNote text={p.note.text} error={p.note.error} />}
    </li>
  );
}

/**
 * The replays in groups (hill records, kept, last and read jumps, the newest first in each), each folding from its
 * heading. The heading stays a heading for a screen reader: the button is inside it.
 */
export function ReplayList(p: ListProps) {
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
                mainAction={entry.id === firstEntry}
                keepable={kind !== "kept" && !p.shelf.some((k) => k.kind === "kept" && sameReplay(k, entry))}
              />
            ))}
          </ul>
        )}
      </section>
    );
  });
}
