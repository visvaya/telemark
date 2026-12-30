import { useRef, useState, type ReactElement } from "react";
import type { HillChoice } from "../game/hill-choice";
import type { Screen } from "./app-screen";
import { REPLAY_LIMITS, removalsFor, shelfBytes, withKept, withoutEntries, type Shelf } from "../storage/replay-shelf";
import { UI_TEXT } from "../text/ui-text";
import { handOverFile } from "./hand-over-file";
import { formatSize } from "./number-text";
import type { KeepOutcome, useReplayShelf } from "./use-replay-shelf";
import type { FinishedJump } from "./jump-runs";
import { exportedReplaysFile } from "./replay-files";
import { ReplayDeleteScreen } from "./replays-screen";
import { ScreenFrame } from "./screen-frame";
import { useFocusRescue } from "./use-focus-rescue";
import { useFocusReturn } from "./use-focus-return";
import { keptEntry } from "./shelf-replays";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { typeset } from "./typeset";

const T = () => UI_TEXT.replays;
/** The button that opens the question before deleting old replays, which takes the focus back when it is left. */
const REMOVE_OLDEST_ID = "replay-full-remove";

interface Props {
  /** The hill of the jump that found no room. */
  hill: HillChoice;
  jump: FinishedJump;
  shelf: Shelf;
  onChangeShelf: (change: (current: Shelf) => Shelf) => void;
  /** The jump is not kept: back to the hills. */
  onDontSave: () => void;
  /** The oldest replays are removed: the jump is kept in the room they left, and the list of replays follows. */
  onDeleted: () => KeepOutcome;
  /** Whether the heading takes the focus when the screen appears. */
  focusOnEntry: boolean;
}

/** What is said when the space for replays is full and the jump asked to be kept did not fit. */
function ReplayFullScreen({ hill, jump, shelf, onChangeShelf, onDontSave, onDeleted, focusOnEntry }: Props) {
  const [note, setNote] = useState<{ text: string; error: boolean }>({ text: "", error: false });
  const [asking, setAsking] = useState<{ ids: readonly string[]; opener: string } | null>(null);
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusReturn(headingRef, focusOnEntry, returnFocus, () => setReturnFocus(null));
  const rescueFocus = useFocusRescue();
  const preferShare = useMediaQuery(TOUCH_QUERY);
  const used = formatSize(shelfBytes(shelf));
  const budget = formatSize(REPLAY_LIMITS.BUDGET_BYTES);
  const [entry] = useState(() => keptEntry(hill, jump, new Date()));
  const toRemove = removalsFor(shelf, entry);
  const fits = withKept(shelf, entry).refused === null;
  const entries = shelf.filter((item) => toRemove.includes(item.id));
  // Another window removed all that the question is about.
  if (asking !== null && !shelf.some((item) => asking.ids.includes(item.id))) {
    setReturnFocus(asking.opener);
    setAsking(null);
  }
  const keep = () => {
    const outcome = onDeleted();
    if (outcome.refused !== null) {
      const refused = outcome.refused === "notReady" ? T().notReady : T()[outcome.refused];
      setNote({ text: typeset(refused), error: true });
      rescueFocus(() => headingRef.current);
    }
  };
  if (asking !== null) {
    const gone = shelf.filter((item) => asking.ids.includes(item.id));
    return (
      <ReplayDeleteScreen
        entries={gone}
        used={used}
        budget={budget}
        headingRef={headingRef}
        onConfirm={() => {
          const ids = new Set(asking.ids);
          onChangeShelf((current) => withoutEntries(current, ids));
          setAsking(null);
          keep();
        }}
        onCancel={() => {
          setReturnFocus(asking.opener);
          setAsking(null);
        }}
      />
    );
  }
  const save = async () => {
    const outcome = await handOverFile(exportedReplaysFile([entry], new Date()), T().exportTitle, preferShare);
    setNote({ text: outcome === "cancelled" ? "" : T().exported[outcome], error: false });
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
          {fits && (
            <button type="button" className="row pixel-button main-action" onClick={keep}>
              {T().keep}
            </button>
          )}
          <button type="button" className={`row pixel-button${fits ? "" : " main-action"}`} onClick={() => void save()}>
            {UI_TEXT.competition.saveToFile}
          </button>
          <button
            type="button"
            id={REMOVE_OLDEST_ID}
            className="row pixel-button"
            aria-label={removeName}
            aria-disabled={entries.length === 0}
            onClick={entries.length === 0 ? undefined : () => setAsking({ ids: toRemove, opener: REMOVE_OLDEST_ID })}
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
        <p className={note.error ? "note error" : "note"} role="status">
          {note.text}
        </p>
      </div>
    </ScreenFrame>
  );
}

/** The jump that found no room, kept between the jump screen and the screen that asks what to do. */
export function useReplayFullScreen(
  replays: ReturnType<typeof useReplayShelf>,
  show: (next: Screen) => void,
  replace: (next: Screen) => void,
) {
  const [unsaved, setUnsaved] = useState<{ hill: HillChoice; jump: FinishedJump } | null>(null);
  const keepJump = (hill: HillChoice, jump: FinishedJump, opensFullScreen: boolean): KeepOutcome => {
    const outcome = replays.keepJump(hill, jump);
    if (outcome.refused === "budgetFull" && opensFullScreen) {
      setUnsaved({ hill, jump });
      show({ kind: "replay-full" });
    }
    return outcome;
  };
  const leaveFull = (next: Screen) => {
    setUnsaved(null);
    replace(next);
  };
  const fullScreen = (focusOnEntry: boolean): ReactElement | null =>
    unsaved === null ? null : (
      <ReplayFullScreen
        hill={unsaved.hill}
        jump={unsaved.jump}
        shelf={replays.shelf}
        onChangeShelf={replays.change}
        onDontSave={() => {
          setUnsaved(null);
          show({ kind: "hills" });
        }}
        onDeleted={() => {
          const outcome = replays.keepJump(unsaved.hill, unsaved.jump);
          if (outcome.refused === null) leaveFull({ kind: "replays" });
          return outcome;
        }}
        focusOnEntry={focusOnEntry}
      />
    );
  return { keepJump, fullScreen };
}
