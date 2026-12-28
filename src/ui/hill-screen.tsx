import type { HillChoice } from "../game/hill-choice";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { FlagIcon } from "./flag-icon";
import { formatDistance } from "./number-text";
import { RecordText } from "./record-text";

type ListProps = {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  onPick: (hill: HillChoice) => void;
  /** The hills whose record can be watched again, and what watching one does. */
  recordReplays?: { hillIds: ReadonlySet<string>; onWatch: (hill: HillChoice) => void };
  /** The hill whose row carries the screen's cursor frame. */
  mainActionId?: string | undefined;
};

/** A hill's row: the hill to pick and, when its record can be watched again, the button for that in the record's line. */
function HillRow({
  hill,
  records,
  onPick,
  recordReplays,
  mainAction,
}: Omit<ListProps, "hills"> & { hill: HillChoice; mainAction: boolean }) {
  const record = records[hill.id];
  const watchable = recordReplays?.hillIds.has(hill.id) === true;
  return (
    <li className="hill-row">
      <button type="button" className={mainAction ? "hill-item main-action" : "hill-item"} onClick={() => onPick(hill)}>
        <FlagIcon country={hill.country} />
        <span className="hill-item-name">{hill.name}</span>
        <span className="hill-item-k">{UI_TEXT.hills.kPoint(hill.kPointM)}</span>
        {record ? (
          <span className="hill-item-record">
            <RecordText distance={formatDistance(record.distanceM, false)} />
          </span>
        ) : null}
      </button>
      {watchable && (
        <button
          type="button"
          className="row pixel-button small-button hill-replay"
          aria-label={UI_TEXT.hills.watchRecordLabel(UI_TEXT.hillLabel(hill.name, hill.kPointM))}
          onClick={() => recordReplays.onWatch(hill)}
        >
          {UI_TEXT.hills.watchRecord}
        </button>
      )}
    </li>
  );
}

/** A list of hills, as wide as its longest row; nothing when it has none. */
function HillColumn({ hills, mainActionId, ...rest }: ListProps) {
  if (hills.length === 0) return null;
  return (
    <ul className="hill-grid">
      {hills.map((hill) => (
        <HillRow key={hill.id} hill={hill} mainAction={hill.id === mainActionId} {...rest} />
      ))}
    </ul>
  );
}

/**
 * The hills in two lists side by side, the first half down the first. Each list is as wide as its longest row, so
 * no name is cut; the second goes under the first when the two do not fit next to each other.
 */
function HillList({ title, hills, ...rest }: ListProps & { title: string }) {
  if (hills.length === 0) return null;
  const half = Math.ceil(hills.length / 2);
  return (
    <section className="hill-section" aria-label={title}>
      <h2 className="hill-section-title">{title}</h2>
      <div className="hill-columns">
        <HillColumn hills={hills.slice(0, half)} {...rest} />
        <HillColumn hills={hills.slice(half)} {...rest} />
      </div>
    </section>
  );
}

/** The hills to choose from: the game's own, then the original's when the player has loaded them. */
export function HillLists({ hills, ...rest }: ListProps) {
  return (
    <>
      <HillList title={UI_TEXT.hills.own} hills={hills.filter((h) => h.source === "own")} {...rest} />
      <HillList title={UI_TEXT.hills.original} hills={hills.filter((h) => h.source === "original")} {...rest} />
    </>
  );
}
