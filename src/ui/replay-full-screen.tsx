import { useRef, useState, type ReactElement } from "react";
import type { HillChoice } from "../game/hill-choice";
import type { Screen } from "./app-screen";
import { REPLAY_LIMITS, entryBytes, shelfBytes, withoutEntries, type Shelf } from "../storage/replay-shelf";
import { UI_TEXT } from "../text/ui-text";
import { handOverFile } from "./hand-over-file";
import { formatSize } from "./number-text";
import type { KeepOutcome, useReplayShelf } from "./use-replay-shelf";
import type { FinishedJump } from "./jump-runs";
import { exportedReplaysFile } from "./replay-files";
import { ReplayDeleteScreen } from "./replays-screen";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";
import { ownEntry } from "./shelf-replays";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";

const T = () => UI_TEXT.replays;

interface Props {
  /** The hill of the jump that found no room. */
  hill: HillChoice;
  jump: FinishedJump;
  shelf: Shelf;
  onChangeShelf: (change: (current: Shelf) => Shelf) => void;
  /** The jump is not kept: back to the hills. */
  onDontSave: () => void;
  /** The oldest replays are removed: the jump is kept in the room they left, and the list of replays follows. */
  onDeleted: () => void;
  /** Whether the heading takes the focus when the screen appears. */
  focusOnEntry: boolean;
}

/** The oldest replays to remove so that this jump fits in the space for them; none when it cannot fit. */
function removalsFor(shelf: Shelf, entry: ReturnType<typeof ownEntry>): string[] {
  const removable = shelf
    .filter((item) => item.kind !== "record")
    .toSorted((a, b) => a.dateIso.localeCompare(b.dateIso));
  const ids: string[] = [];
  for (const item of removable) {
    const left = withoutEntries(shelf, new Set(ids));
    if (shelfBytes(left) + entryBytes(entry) + 1 <= REPLAY_LIMITS.BUDGET_BYTES) break;
    ids.push(item.id);
  }
  return ids;
}

/** What is said when the space for replays is full and the jump asked to be kept did not fit. */
function ReplayFullScreen({ hill, jump, shelf, onChangeShelf, onDontSave, onDeleted, focusOnEntry }: Props) {
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<readonly string[] | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const rescueFocus = useFocusRescue();
  const preferShare = useMediaQuery(TOUCH_QUERY);
  const used = formatSize(shelfBytes(shelf));
  const budget = formatSize(REPLAY_LIMITS.BUDGET_BYTES);
  const [entry] = useState(() => ownEntry("kept", hill, jump, new Date()));
  const toRemove = removalsFor(shelf, entry);
  const entries = shelf.filter((item) => toRemove.includes(item.id));
  if (asking !== null) {
    const gone = shelf.filter((item) => asking.includes(item.id));
    return (
      <ReplayDeleteScreen
        entries={gone}
        used={used}
        budget={budget}
        headingRef={headingRef}
        onConfirm={() => {
          const ids = new Set(asking);
          onChangeShelf((current) => withoutEntries(current, ids));
          setAsking(null);
          onDeleted();
        }}
        onCancel={() => {
          setAsking(null);
          rescueFocus(() => headingRef.current);
        }}
      />
    );
  }
  const save = async () => {
    const outcome = await handOverFile(exportedReplaysFile([entry], new Date()), T().exportTitle, preferShare);
    setNote(outcome === "cancelled" ? "" : T().exported[outcome]);
  };
  const removeName = [T().removeOldest, T().oldestSummary(entries.length)].join(", ");
  return (
    <ScreenFrame
      title={T().title}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.used, value: UI_TEXT.screenBar.usedOf(used, budget) }}
    >
      <div className="replay-full">
        <h2 className="screen-subtitle">{T().noSpaceTitle}</h2>
        <p className="note">{T().noSpaceNote(used, budget)}</p>
        <div className="replay-actions">
          <button type="button" className="row pixel-button main-action" onClick={() => void save()}>
            {UI_TEXT.competition.saveToFile}
          </button>
          <button
            type="button"
            className="row pixel-button"
            aria-label={removeName}
            aria-disabled={entries.length === 0}
            onClick={entries.length === 0 ? undefined : () => setAsking(toRemove)}
          >
            <span className="row-text" aria-hidden="true">
              <span>{T().removeOldest}</span>
              <span className="row-second">{T().oldestSummary(entries.length)}</span>
            </span>
          </button>
          <button type="button" className="row pixel-button" onClick={onDontSave}>
            {T().dontSave}
          </button>
        </div>
        <p className="note" role="status">
          {note}
        </p>
      </div>
    </ScreenFrame>
  );
}

/** The jump that found no room, kept between the jump screen and the screen that asks what to do. */
export function useReplayFullScreen(replays: ReturnType<typeof useReplayShelf>, show: (next: Screen) => void) {
  const [unsaved, setUnsaved] = useState<{ hill: HillChoice; jump: FinishedJump } | null>(null);
  const keepJump = (hill: HillChoice, jump: FinishedJump): KeepOutcome => {
    const outcome = replays.keepJump(hill, jump);
    if (outcome.refused === "budgetFull") {
      setUnsaved({ hill, jump });
      show({ kind: "replay-full" });
    }
    return outcome;
  };
  const fullScreen = (focusOnEntry: boolean): ReactElement | null =>
    unsaved === null ? null : (
      <ReplayFullScreen
        hill={unsaved.hill}
        jump={unsaved.jump}
        shelf={replays.shelf}
        onChangeShelf={replays.change}
        onDontSave={() => show({ kind: "hills" })}
        onDeleted={() => {
          replays.keepJump(unsaved.hill, unsaved.jump);
          show({ kind: "replays" });
        }}
        focusOnEntry={focusOnEntry}
      />
    );
  return { keepJump, fullScreen };
}
