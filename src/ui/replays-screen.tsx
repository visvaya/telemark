import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from "react";
import type { HillChoice } from "../game/hill-choice";
import { REPLAY_FILE_MAX_BYTES } from "../storage/replay-file";
import {
  REPLAY_LIMITS,
  addedAfterCleanup,
  keepResult,
  oldestRemovable,
  removedByCleanup,
  shelfBytes,
  withKept,
  withLoaded,
  withoutEntries,
  type Shelf,
  type ShelfCleanup,
  type ShelfEntry,
  type ShelfKind,
} from "../storage/replay-shelf";
import type { Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { typeset } from "./typeset";
import { handOverFile } from "./hand-over-file";
import { handOverManyRpl, type Say } from "./rpl-handover";
import type { ReplaySource } from "./jump-replay";
import { formatDistance, formatSize } from "./number-text";
import { exportedReplaysFile, readChosenFile } from "./replay-files";
import { FramedNote, ReplayList, replayName, whenText } from "./replay-list";
import { checkAgainst, importedShelf, placeOriginal, type ImportOutcome } from "./replay-import";
import { RPL_EXPORT_OFFERED, rplExportable } from "./rpl-export";
import { missingHillNote } from "./replay-hill";
import { entryPlaysTrue, sourceOfEntry } from "./shelf-replays";
import { typedCount } from "./typed-number";
import { ScreenFrame } from "./screen-frame";
import { useFocusRescue } from "./use-focus-rescue";
import { useFocusReturn } from "./use-focus-return";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { useLatest } from "./use-latest";
import { useOnScreen } from "./use-on-screen";
import { useNote } from "./use-note";
import { cleanupOf, type useReplayShelf } from "./use-replay-shelf";

const T = () => UI_TEXT.replays;
/** How many of the oldest replays the clean-up offers to remove at first. */
const REMOVE_OLDEST_DEFAULT = 10;
/** The bottom bar that tells the room the replays take. */
const usedBar = (used: string, budget: string) => ({
  name: UI_TEXT.screenBar.used,
  value: UI_TEXT.screenBar.usedOf(used, budget),
});

interface Props {
  shelf: Shelf;
  /** The list as it is now, which may be ahead of the drawn one: what is put on it is checked against this. */
  currentShelf: () => Shelf;
  /** Every hill of the game; a replay plays on the hill it was jumped on. */
  hills: readonly HillChoice[];
  /** The hills read from the player's Dsj.exe; a replay of the original plays on one of them. */
  originalHills: readonly HillChoice[];
  /** Plays a replay; a note, when given, is shown over the jump screen as it opens. */
  onPlay: (hill: HillChoice, source: ReplaySource, note?: string) => void;
  onChangeShelf: ReturnType<typeof useReplayShelf>["change"];
  /** The groups of the list that are folded; kept by the game while it is open. */
  folded: ReadonlySet<ShelfKind>;
  onFold: (kind: ShelfKind, fold: boolean) => void;
  /** The player's settings: what is kept of the replays, what goes on its own, the slider of a replay. */
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  /** Opens the settings screen, where the replay clean-up rules are. */
  onOpenSettings: () => void;
  /** Where the replays are kept: "memory" means only until the page closes. */
  storeName: string;
  /** Whether the stored replays have been read in; until then nothing is put on the shelf. */
  loaded: boolean;
  onBack: () => void;
  /** Opens the hills for a training jump, from the empty screen. */
  onTrain: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

/**
 * What the screen tells the player, and next to what: a replay's id, the selected ones, the clean-up or the file
 * that was read. It shows there, where the press was; a screen reader hears it from one place for all.
 */
type Message = { text: string; error: boolean; at: string } | null;
const AT_SELECTION = "selection";
const AT_CLEANUP = "cleanup";
const AT_FILE = "file";
/** The buttons that open the question before deleting replays, which take the focus back when it is left. */
const REMOVE_SELECTED_ID = "replay-remove-selected";
const REMOVE_OLDEST_ID = "replay-remove-oldest";

/** Frees room in one go: how many of the oldest replays that are not hill records to remove. */
function RemoveOldest(p: {
  /** Kept as typed, so the field can be cleared to type another number; it is a count only when it is a whole one. */
  typed: string;
  onTyped: (text: string) => void;
  onRemove: (count: number) => void;
  /** How many replays the clean-up can remove at all. */
  removable: number;
}) {
  const asked = typedCount(p.typed);
  const none = asked === null || p.removable === 0;
  return (
    <div className="replay-remove-oldest">
      <label>
        {T().removeOldestCount}
        <input
          type="number"
          min={1}
          max={REPLAY_LIMITS.KEPT_MAX_COUNT + REPLAY_LIMITS.RECENT_MAX_COUNT + REPLAY_LIMITS.LOADED_MAX_COUNT}
          value={p.typed}
          onChange={(e) => p.onTyped(e.currentTarget.value)}
        />
      </label>
      <button
        type="button"
        id={REMOVE_OLDEST_ID}
        className="row pixel-button"
        aria-disabled={none}
        onClick={none ? undefined : () => p.onRemove(Math.min(asked, p.removable))}
      >
        {T().removeOldest}
      </button>
    </div>
  );
}

/** The checkbox of a replay's row, which takes the focus when the button that had it is gone with its row. */
const rowBox = (id: string): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>("[data-replay-id]")]
    .find((row) => row.dataset["replayId"] === id)
    ?.querySelector("input") ?? null;

/**
 * What the player is told of the replays of a file: how many are on the list now, and why the others are not. What the
 * clean-up of the settings removes at once is told apart, so the import is not a clean success then, and so are the
 * older replays of the shelf `before` that it removes to make room.
 */
function importNote(
  say: Say,
  read: { unreadable: number; skipped: number; unplaceable: readonly string[] },
  outcome: ImportOutcome,
  { before, rules, now }: { before: Shelf; rules: ShelfCleanup; now: Date },
) {
  const onList = addedAfterCleanup(before, outcome.shelf, rules, now);
  const olderRemoved = removedByCleanup(before, outcome.shelf, rules, now);
  const cleanedAway = outcome.cleanedAway + outcome.added - onList;
  const lines = [T().imported(onList, outcome.alreadyKept)];
  if (read.unreadable > 0) lines.push(T().importUnreadable(read.unreadable));
  if (read.skipped > 0) lines.push(T().importSkipped(read.skipped));
  if (read.unplaceable.length > 0)
    lines.push(T().importUnplaceable(read.unplaceable.length, [...new Set(read.unplaceable)]));
  if (outcome.untrue > 0) lines.push(T().importUntrue(outcome.untrue));
  if (cleanedAway > 0) lines.push(T().importCleanedAway(cleanedAway));
  if (olderRemoved > 0) lines.push(T().olderRemoved(olderRemoved));
  if (outcome.refused !== null) lines.push(T()[outcome.refused]);
  const error =
    outcome.refused !== null ||
    read.unreadable + read.skipped + read.unplaceable.length + outcome.untrue + cleanedAway > 0;
  return say(lines.join(UI_TEXT.punctuation.sentenceGap), error);
}

/** Notes under a row or a part of the screen, and the long check of .rpl files that ends in one. */
function useNotes(setMessage: (message: Message) => void) {
  /** A check of a .rpl file is running; another press waits for it. */
  const checking = useRef(false);
  const sayAt =
    (at: string): Say =>
    (text, error = false) =>
      setMessage(text === "" ? null : { text, error, at });
  /** A long check of .rpl files, one at a time; a failure of the game's own is told, not left unsaid. */
  const checkRpl = async (at: string, run: (say: Say) => Promise<void>) => {
    if (checking.current) return;
    checking.current = true;
    try {
      await run(sayAt(at));
    } catch {
      sayAt(at)(T().notTrue, true);
    } finally {
      checking.current = false;
    }
  };
  return { sayAt, checkRpl };
}

type Asking = {
  ids: readonly string[];
  at: typeof AT_SELECTION | typeof AT_CLEANUP;
  /** The button that opened the question, which takes the focus back when it is left. */
  opener: string;
} | null;

/** The selection and the question before removing replays, with the focus they go back to. */
function useReplayRemoval(
  p: Props,
  setMessage: (message: Message) => void,
  heading: RefObject<HTMLElement | null>,
  rescueFocus: ReturnType<typeof useFocusRescue>,
) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [asking, setAsking] = useState<Asking>(null);
  const [typed, setTyped] = useState(String(REMOVE_OLDEST_DEFAULT));
  const [returnFocus, setReturnFocus] = useState<string | null>(null);
  useFocusReturn(heading, p.focusOnEntry, returnFocus, () => setReturnFocus(null));
  const chosen = p.shelf.filter((e) => selected.has(e.id));
  if (asking !== null && !p.shelf.some((entry) => asking.ids.includes(entry.id))) {
    setReturnFocus(asking.opener);
    setAsking(null);
  }
  const remove = (ids: ReadonlySet<string>) => {
    rescueFocus(() => heading.current);
    p.onChangeShelf((current) => withoutEntries(current, ids));
    setSelected((current) => new Set([...current].filter((id) => !ids.has(id))));
  };
  const askRemove = (ids: readonly string[], at: typeof AT_SELECTION | typeof AT_CLEANUP, opener: string) => {
    if (ids.length === 0) return;
    setAsking({ ids, at, opener });
  };
  const confirmRemove = () => {
    if (asking === null) return;
    const ids = new Set(asking.ids);
    const count = p.shelf.filter((entry) => ids.has(entry.id)).length;
    const at = asking.at;
    remove(ids);
    setAsking(null);
    setMessage({ text: T().removed(count), error: false, at });
  };
  const cancelRemove = () => {
    if (asking === null) return;
    setReturnFocus(asking.opener);
    setAsking(null);
  };
  return {
    selected,
    chosen,
    asking,
    typed,
    setTyped,
    askRemove,
    confirmRemove,
    cancelRemove,
    toggle: (entry: ShelfEntry) => {
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(entry.id)) next.add(entry.id);
        return next;
      });
    },
    selectAll: () => setSelected(new Set(p.currentShelf().map((e) => e.id))),
    selectNone: () => setSelected(new Set()),
  };
}

/** What the replay screen does with the replays and with a chosen file. */
function useReplayActions(p: Props, setMessage: (message: Message) => void, heading: RefObject<HTMLElement | null>) {
  const { hills, originalHills, onPlay, onChangeShelf } = p;
  const rescueFocus = useFocusRescue();
  const removal = useReplayRemoval(p, setMessage, heading, rescueFocus);
  const preferShare = useMediaQuery(TOUCH_QUERY);
  const onScreen = useOnScreen();
  const latest = useLatest(p);
  const { sayAt, checkRpl } = useNotes(setMessage);
  return {
    ...removal,
    watch: (entry: ShelfEntry) => {
      const hill = hills.find((h) => h.id === entry.hill.id);
      if (!hill) return sayAt(entry.id)(missingHillNote(entry), true);
      const source = sourceOfEntry(entry);
      if (!source || !entryPlaysTrue(entry, source, hill)) return sayAt(entry.id)(T().notTrue, true);
      // Opened here, the replay leads back here.
      return onPlay(hill, { ...source, origin: "original" });
    },
    keep: (entry: ShelfEntry) => {
      const copy = { ...entry, id: `kept:${entry.id}` };
      const kept = keepResult(p.currentShelf(), copy, cleanupOf(p.settings.replays), new Date());
      if (kept.refused !== null) return sayAt(entry.id)(T()[kept.refused], true);
      onChangeShelf((current) => withKept(current, copy).shelf);
      p.onFold("kept", false);
      // The button of a kept replay is gone: the focus stays on its row, or goes to the copy's if the clean-up took it.
      const row = kept.shelf.some((e) => e.id === entry.id) ? entry.id : copy.id;
      rescueFocus(() => rowBox(row));
      const done = kept.removed === 0 ? [T().keptDone] : [T().keptDone, T().olderRemoved(kept.removed)];
      return sayAt(row)(done.join(UI_TEXT.punctuation.sentenceGap));
    },
    exportSelected: async () => {
      const now = new Date();
      const file = exportedReplaysFile(removal.chosen, now);
      const outcome = await handOverFile(file, T().exportTitle, preferShare);
      sayAt(AT_SELECTION)(outcome === "cancelled" ? "" : T().exported[outcome]);
    },
    exportSelectedRpl: () => {
      if (!RPL_EXPORT_OFFERED) return;
      void checkRpl(AT_SELECTION, (say) => handOverManyRpl(removal.chosen, hills, preferShare, say));
    },
    readFile: async (file: File) => {
      const say = sayAt(AT_FILE);
      if (!latest.current.loaded) return say(T().notReady, true);
      // Nothing larger than a full shelf is read at all: it is not a file of this game.
      if (file.size > REPLAY_FILE_MAX_BYTES) return say(T().notReplayFile, true);
      const buffer = await file.arrayBuffer().catch(() => null);
      if (buffer === null) return say(UI_TEXT.fileNotRead, true);
      const read = await readChosenFile(new Uint8Array(buffer), originalHills, new Date());
      if (read.kind === "refused") return say(read.message, true);
      if (read.kind === "original") {
        const { entry } = read;
        let note: string | undefined;
        if (entry) {
          const here = latest.current;
          const placed = placeOriginal(here.currentShelf(), entry, cleanupOf(here.settings.replays), new Date());
          if (placed === "added") {
            onChangeShelf((current) => withLoaded(current, entry).shelf);
            latest.current.onFold("loaded", false);
          }
          if (placed === "cleanedAway") note = T().cleanedAway;
          else if (placed === "loadedFull" || placed === "budgetFull") note = T()[placed];
        }
        // The file may have been slow to read: a player who has left the screen is not taken back to a replay.
        return onScreen.current ? onPlay(read.hill, read.source, note) : undefined;
      }
      // The file took its time: the message tells of the shelf and the settings of now. The change gets both anew, for
      // a player who left the screen and changed the settings since.
      const here = latest.current;
      const now = new Date();
      const check = checkAgainst(here.hills);
      const rules = cleanupOf(here.settings.replays);
      const before = here.currentShelf();
      const outcome = importedShelf(before, read.entries, now, check, rules);
      onChangeShelf((current, cleanup) => importedShelf(current, read.entries, now, check, cleanup).shelf);
      if (outcome.added > 0) latest.current.onFold("loaded", false);
      return importNote(say, read, outcome, { before, rules, now });
    },
  };
}

/** The note of the screen at one place, when that is where the message belongs. */
const noteAt = (message: Message, at: string) =>
  message?.at === at ? <FramedNote text={message.text} error={message.error} /> : null;

/** One replay in the list of the question: its name, the distance of its jump and when it was jumped. */
function removeLine(entry: ShelfEntry): string {
  return [
    replayName(entry),
    UI_TEXT.replays.distance(formatDistance(entry.result.distanceM, false), entry.result.fell),
    whenText(entry.dateIso),
  ].join(UI_TEXT.punctuation.list);
}

/** The label over the unseen file input, which loads replays from a file. */
function ReplayFileRow({ onFile }: { onFile: (event: ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="row pixel-button file-label">
      {T().load}
      {/* No accept filter: a phone may not know .rpl and grey such files out. The file is checked instead. */}
      <input type="file" onChange={onFile} />
    </label>
  );
}

/** The question before removing chosen replays, on a whole screen of its own: they cannot be recovered. */
export function ReplayDeleteScreen(p: {
  entries: readonly ShelfEntry[];
  used: string;
  budget: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const safeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    safeRef.current?.focus({ preventScroll: true });
  }, []);
  const recordsOnly = p.entries.every((entry) => entry.kind === "record");
  return (
    <ScreenFrame title={T().title} headingRef={p.headingRef} bottom={usedBar(p.used, p.budget)}>
      <div
        className="replay-delete"
        role="group"
        aria-labelledby="replay-delete-title"
        aria-describedby="replay-delete-note"
      >
        <h2 id="replay-delete-title" className="screen-subtitle replay-delete-title">
          {T().deleteTitle(p.entries.length, recordsOnly)}
        </h2>
        <p id="replay-delete-note" className="note">
          {T().deleteNote}
        </p>
        <ul className="replay-delete-list" aria-label={T().toDelete}>
          {p.entries.map((entry) => (
            <li key={entry.id}>{removeLine(entry)}</li>
          ))}
        </ul>
        <div className="replay-delete-actions">
          <button type="button" className="row pixel-button" onClick={p.onConfirm}>
            {T().remove}
          </button>
          <button type="button" className="row pixel-button main-action" ref={safeRef} onClick={p.onCancel}>
            {T().leave}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** What the replays screen says when there is no replay on the shelf yet. */
function ReplaysEmpty(p: {
  shown: Message;
  originalHills: Props["originalHills"];
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onTrain: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <h2 className="screen-subtitle">{T().empty}</h2>
      <p className="note">{T().emptyNote}</p>
      <div className="replay-actions">
        <button type="button" className="row pixel-button main-action" onClick={p.onTrain}>
          {UI_TEXT.challenge.jump}
        </button>
        <ReplayFileRow onFile={p.onFile} />
        <button type="button" className="row pixel-button" onClick={p.onBack}>
          {UI_TEXT.back}
        </button>
      </div>
      {noteAt(p.shown, AT_FILE)}
      {p.originalHills.length === 0 && <p className="note">{typeset(T().needsGame)}</p>}
    </>
  );
}

type Actions = ReturnType<typeof useReplayActions>;

/** What is done with the ticked replays. */
function ReplaySelection(p: { a: Actions; shown: Message }) {
  const { a } = p;
  const none = a.chosen.length === 0;
  const rplCount = a.chosen.filter(rplExportable).length;
  return (
    <section className="replay-selection">
      <h2 className="replay-section-title">{T().foldedSelected(a.chosen.length)}</h2>
      <div className="replay-actions">
        <button
          type="button"
          className="row pixel-button"
          aria-disabled={none}
          onClick={none ? undefined : () => void a.exportSelected()}
        >
          {T().exportSelected}
        </button>
        {RPL_EXPORT_OFFERED && (
          <button
            type="button"
            className="row pixel-button"
            aria-disabled={rplCount === 0}
            onClick={rplCount === 0 ? undefined : () => a.exportSelectedRpl()}
          >
            {T().rplExport}
          </button>
        )}
        <button
          type="button"
          id={REMOVE_SELECTED_ID}
          className="row pixel-button"
          aria-disabled={none}
          onClick={
            none
              ? undefined
              : () =>
                  a.askRemove(
                    a.chosen.map((entry) => entry.id),
                    AT_SELECTION,
                    REMOVE_SELECTED_ID,
                  )
          }
        >
          {T().remove}
        </button>
      </div>
      {noteAt(p.shown, AT_SELECTION)}
    </section>
  );
}

/** The list of files and the ways to fill the shelf: load, select all or none, and the clean-up. */
function ReplayListSection(p: {
  a: Actions;
  shelf: Shelf;
  shown: Message;
  originalHills: Props["originalHills"];
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onOpenSettings: () => void;
  onBack: () => void;
}) {
  const { a } = p;
  return (
    <section className="replay-list-section">
      <h2 className="replay-section-title">{T().listTitle}</h2>
      <div className="replay-actions">
        <ReplayFileRow onFile={p.onFile} />
        <button type="button" className="row pixel-button" onClick={() => a.selectAll()}>
          {T().selectAll}
        </button>
        <button type="button" className="row pixel-button" onClick={() => a.selectNone()}>
          {T().selectNone}
        </button>
        <button type="button" className="row pixel-button" onClick={p.onOpenSettings}>
          {T().tidy}
        </button>
      </div>
      <RemoveOldest
        typed={a.typed}
        onTyped={a.setTyped}
        onRemove={(count) => a.askRemove([...oldestRemovable(p.shelf, count)], AT_CLEANUP, REMOVE_OLDEST_ID)}
        removable={p.shelf.filter((e) => e.kind !== "record").length}
      />
      {noteAt(p.shown, AT_CLEANUP)}
      <div className="replay-actions">
        <button type="button" className="row pixel-button" onClick={p.onBack}>
          {UI_TEXT.back}
        </button>
      </div>
      {noteAt(p.shown, AT_FILE)}
      {p.originalHills.length === 0 && <p className="note">{typeset(T().needsGame)}</p>}
    </section>
  );
}

/** The replays: hill records, kept, last and read jumps, to watch, keep, export or remove; and files to read. */
export function ReplaysScreen(props: Props) {
  const { shelf, originalHills, storeName, onBack, onTrain } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [message, setMessage] = useNote<Message>(null);
  const a = useReplayActions(props, setMessage, headingRef);
  const shown = message;
  const used = formatSize(shelfBytes(shelf));
  const budget = formatSize(REPLAY_LIMITS.BUDGET_BYTES);
  // A note under a replay of a group goes when the group is folded.
  const inGroup = (id: string | null | undefined, kind: ShelfKind) => shelf.find((e) => e.id === id)?.kind === kind;
  const onFold = (kind: ShelfKind, fold: boolean) => {
    if (fold && inGroup(message?.at, kind)) setMessage(null);
    props.onFold(kind, fold);
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // The same file chosen again must still raise a change.
    input.value = "";
    if (file) void a.readFile(file);
  };
  const asking = a.asking;
  const entries = asking === null ? [] : shelf.filter((entry) => asking.ids.includes(entry.id));
  const empty = shelf.length === 0;
  return (
    <>
      {entries.length > 0 ? (
        <ReplayDeleteScreen
          entries={entries}
          used={used}
          budget={budget}
          headingRef={headingRef}
          onConfirm={a.confirmRemove}
          onCancel={a.cancelRemove}
        />
      ) : (
        <ScreenFrame
          title={T().title}
          headingRef={headingRef}
          className="replays-screen"
          bottom={empty ? { name: UI_TEXT.screenBar.replays, value: "0" } : usedBar(used, budget)}
        >
          {storeName === "memory" && <p className="note error">{T().onlyForVisit}</p>}
          {empty ? (
            <ReplaysEmpty
              shown={shown}
              originalHills={originalHills}
              onFile={onFile}
              onTrain={onTrain}
              onBack={onBack}
            />
          ) : (
            <>
              <ReplayList
                shelf={shelf}
                selected={a.selected}
                note={shown}
                folded={props.folded}
                onFold={onFold}
                onToggle={a.toggle}
                onWatch={a.watch}
                onKeep={a.keep}
              />
              <ReplaySelection a={a} shown={shown} />
              <ReplayListSection
                a={a}
                shelf={shelf}
                shown={shown}
                originalHills={originalHills}
                onFile={onFile}
                onOpenSettings={props.onOpenSettings}
                onBack={onBack}
              />
            </>
          )}
        </ScreenFrame>
      )}
      {/* Always there, also across the question, so a screen reader hears each message as it changes. */}
      <p className="sr-only" role="status">
        {typeset(shown?.text ?? "")}
      </p>
    </>
  );
}
