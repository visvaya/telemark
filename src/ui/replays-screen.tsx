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
import { handOverManyRpl, handOverRpl, type Say } from "./rpl-handover";
import type { ReplaySource } from "./jump-replay";
import { formatSize } from "./number-text";
import { exportedReplaysFile, readChosenFile } from "./replay-files";
import { FramedNote, ReplayList } from "./replay-list";
import { ReplaySettingsControls } from "./replay-settings";
import { checkAgainst, importedShelf, placeOriginal, type ImportOutcome } from "./replay-import";
import { RPL_EXPORT_OFFERED, rplExportable } from "./rpl-export";
import { missingHillNote } from "./replay-hill";
import { entryPlaysTrue, sourceOfEntry } from "./shelf-replays";
import { replayAfterRemoval } from "./replay-order";
import { typedCount } from "./typed-number";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { useLatest } from "./use-latest";
import { useOnScreen } from "./use-on-screen";
import { useNote } from "./use-note";
import { cleanupOf, type useReplayShelf } from "./use-replay-shelf";

const T = () => UI_TEXT.replays;
/** How long a first press of "remove" waits for the second. */
const CONFIRM_MS = 5000;
/** How many of the oldest replays the clean-up offers to remove at first. */
const REMOVE_OLDEST_DEFAULT = 10;
/** The removal of the selected replays, as it waits for its second press. */
const SELECTED = "selected";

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
  /** Where the replays are kept: "memory" means only until the page closes. */
  storeName: string;
  /** Whether the stored replays have been read in; until then nothing is put on the shelf. */
  loaded: boolean;
  onBack: () => void;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
}

/**
 * What the screen tells the player, and next to what: a replay's id, the selected ones, the clean-up or the file
 * that was read. It shows there, where the press was; a screen reader hears it from one place for all. `asks`: the
 * note asks for the second press of a removal.
 */
type Message = { text: string; error: boolean; at: string; asks: boolean } | null;
const AT_SELECTION = "selection";
const AT_CLEANUP = "cleanup";
const AT_FILE = "file";

/**
 * Frees room in one go: the oldest replays that are not hill records, after a second press. An empty or zero count
 * is no count: the button does nothing then.
 */
function RemoveOldest(p: {
  onRemove: (count: number) => void;
  /** Called when the count is typed over: a question asked for another count is dropped. */
  onCountChange: () => void;
  /** Whether the first press for this count has been made and waits for the second. */
  armed: (count: number) => boolean;
  /** How many replays the clean-up can remove at all. */
  removable: number;
}) {
  // Kept as typed, so the field can be cleared to type another number; it is a count only when it is a whole one.
  const [typed, setTyped] = useState(String(REMOVE_OLDEST_DEFAULT));
  const asked = typedCount(typed);
  const none = asked === null || p.removable === 0;
  return (
    <div className="replay-remove-oldest">
      <label>
        {T().removeOldestCount}
        <input
          type="number"
          min={1}
          max={REPLAY_LIMITS.KEPT_MAX_COUNT + REPLAY_LIMITS.RECENT_MAX_COUNT + REPLAY_LIMITS.LOADED_MAX_COUNT}
          value={typed}
          onChange={(e) => {
            p.onCountChange();
            setTyped(e.currentTarget.value);
          }}
        />
      </label>
      <button
        type="button"
        className="pixel-button small-button"
        aria-disabled={none}
        onClick={none ? undefined : () => p.onRemove(asked)}
      >
        {!none && p.armed(asked) ? T().confirmRemoveSelected(Math.min(asked, p.removable)) : T().removeOldest}
      </button>
    </div>
  );
}

/** A removal asked for once and confirmed by a second press, forgotten after a while. */
function useConfirm() {
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => {
    if (confirming === null) return undefined;
    const timer = setTimeout(() => setConfirming(null), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirming]);
  /** True on the second press for `key`; the first only arms it. */
  const confirmed = (key: string): boolean => {
    if (confirming === key) {
      setConfirming(null);
      return true;
    }
    setConfirming(key);
    return false;
  };
  return { confirming, confirmed, disarm: () => setConfirming(null) };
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
      setMessage(text === "" ? null : { text, error, at, asks: text === T().removeArmed });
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

/** What the replay screen does with the replays and with a chosen file. */
function useReplayActions(p: Props, setMessage: (message: Message) => void, heading: RefObject<HTMLElement | null>) {
  const { shelf, hills, originalHills, onPlay, onChangeShelf } = p;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const confirm = useConfirm();
  const rescueFocus = useFocusRescue();
  const preferShare = useMediaQuery(TOUCH_QUERY);
  const onScreen = useOnScreen();
  const latest = useLatest(p);
  const { sayAt, checkRpl } = useNotes(setMessage);
  /** `from` is the replay whose own button was pressed: the focus goes to its neighbour, else to the heading. */
  const remove = (ids: ReadonlySet<string>, from?: string) => {
    const next = from === undefined ? null : replayAfterRemoval(shelf, ids, from, p.folded);
    rescueFocus(() => (next === null ? null : rowBox(next)) ?? heading.current);
    onChangeShelf((current) => withoutEntries(current, ids));
    setSelected((current) => new Set([...current].filter((id) => !ids.has(id))));
  };
  const chosen = shelf.filter((e) => selected.has(e.id));
  const selectedKey = `${SELECTED}:${chosen.map((e) => e.id).join(",")}`;
  // Keyed on the replays it would remove, as the selection is: if they change between the presses, it asks again.
  const oldestKey = (count: number) => `oldest:${[...oldestRemovable(shelf, count)].join(",")}`;
  return {
    selected,
    chosen,
    confirming: confirm.confirming,
    selectedArmed: confirm.confirming === selectedKey,
    /** Whatever else the player does first, the question of a removal is dropped with its note. */
    disarm: confirm.disarm,
    toggle: (entry: ShelfEntry) => {
      confirm.disarm();
      setSelected((current) => {
        const next = new Set(current);
        if (!next.delete(entry.id)) next.add(entry.id);
        return next;
      });
    },
    allSelected: shelf.every((e) => selected.has(e.id)),
    selectAll: () => {
      confirm.disarm();
      setSelected(new Set(shelf.map((e) => e.id)));
    },
    selectNone: () => {
      confirm.disarm();
      setSelected(new Set());
    },
    watch: (entry: ShelfEntry) => {
      const hill = hills.find((h) => h.id === entry.hill.id);
      if (!hill) return sayAt(entry.id)(missingHillNote(entry), true);
      const source = sourceOfEntry(entry);
      if (!source || !entryPlaysTrue(entry, source, hill)) return sayAt(entry.id)(T().notTrue, true);
      // Opened here, the replay leads back here.
      return onPlay(hill, { ...source, origin: "original" });
    },
    keep: (entry: ShelfEntry) => {
      confirm.disarm();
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
    removeOne: (entry: ShelfEntry) => {
      if (!confirm.confirmed(entry.id)) return sayAt(entry.id)(T().removeArmed);
      remove(new Set([entry.id]), entry.id);
      return sayAt(AT_SELECTION)(T().removed(1));
    },
    removeSelected: () => {
      // The second press confirms these replays only: another selection asks again.
      if (!confirm.confirmed(selectedKey)) return sayAt(AT_SELECTION)(T().removeArmed);
      remove(new Set(chosen.map((e) => e.id)));
      return sayAt(AT_SELECTION)(T().removed(chosen.length));
    },
    oldestArmed: (count: number) => confirm.confirming === oldestKey(count),
    removeOldest: (count: number) => {
      if (!confirm.confirmed(oldestKey(count))) return sayAt(AT_CLEANUP)(T().removeArmed);
      const ids = oldestRemovable(shelf, count);
      remove(ids);
      return sayAt(AT_CLEANUP)(T().removed(ids.size));
    },
    exportSelected: async () => {
      const now = new Date();
      const file = exportedReplaysFile(chosen, now);
      const outcome = await handOverFile(file, T().exportTitle, preferShare);
      sayAt(AT_SELECTION)(outcome === "cancelled" ? "" : T().exported[outcome]);
    },
    exportSelectedRpl: () => checkRpl(AT_SELECTION, (say) => handOverManyRpl(chosen, hills, preferShare, say)),
    exportRpl: (entry: ShelfEntry) => checkRpl(entry.id, (say) => handOverRpl(entry, hills, preferShare, say)),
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
            p.onFold("loaded", false);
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
      if (outcome.added > 0) p.onFold("loaded", false);
      return importNote(say, read, outcome, { before, rules, now });
    },
  };
}

/** The note of the screen at one place, when that is where the message belongs. */
const noteAt = (message: Message, at: string) =>
  message?.at === at ? <FramedNote text={message.text} error={message.error} /> : null;

/** What is done with the selected replays at once. */
function SelectionActions({ a, message }: { a: ReturnType<typeof useReplayActions>; message: Message }) {
  const none = a.chosen.length === 0;
  const rplCount = a.chosen.filter(rplExportable).length;
  return (
    <>
      <div className="replay-row-actions">
        <button
          type="button"
          className="pixel-button small-button"
          onClick={a.allSelected ? a.selectNone : a.selectAll}
        >
          {a.allSelected ? T().selectNone : T().selectAll}
        </button>
        <button
          type="button"
          className="pixel-button small-button"
          aria-disabled={none}
          onClick={none ? undefined : () => void a.exportSelected()}
        >
          {T().exportSelected(a.chosen.length)}
        </button>
        {RPL_EXPORT_OFFERED && (
          <button
            type="button"
            className="pixel-button small-button"
            aria-disabled={rplCount === 0}
            onClick={rplCount === 0 ? undefined : () => void a.exportSelectedRpl()}
          >
            {T().rplExportSelected(rplCount)}
          </button>
        )}
        <button
          type="button"
          className="pixel-button small-button"
          aria-disabled={none}
          onClick={none ? undefined : a.removeSelected}
        >
          {a.selectedArmed ? T().confirmRemoveSelected(a.chosen.length) : T().removeSelected(a.chosen.length)}
        </button>
      </div>
      {noteAt(message, AT_SELECTION)}
    </>
  );
}

/** The replays: hill records, kept, last and read jumps, to watch, keep, export or remove; and files to read. */
export function ReplaysScreen(props: Props) {
  const { shelf, originalHills, storeName, onBack, focusOnEntry } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const [message, setMessage] = useNote<Message>(null);
  const a = useReplayActions(props, setMessage, headingRef);
  // The note that asks for the second press goes when the question does: after it timed out the remove button reads as before.
  const shown = a.confirming === null && message?.asks === true ? null : message;
  // A note under a replay of a group goes when the group is folded. So does any armed removal: that of the selection
  // or of the oldest ones may take rows of this group.
  const inGroup = (id: string | null | undefined, kind: ShelfKind) => shelf.find((e) => e.id === id)?.kind === kind;
  const onFold = (kind: ShelfKind, fold: boolean) => {
    if (fold && inGroup(message?.at, kind)) setMessage(null);
    if (fold) a.disarm();
    props.onFold(kind, fold);
  };
  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    // The same file chosen again must still raise a change.
    input.value = "";
    if (file) void a.readFile(file);
  };

  return (
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {T().title}
      </h1>
      <hr className="rule" />
      <p className="note">{T().intro}</p>
      {storeName === "memory" && <p className="note error">{T().onlyForVisit}</p>}
      {shelf.length === 0 && <p className="note">{T().empty}</p>}
      <ReplayList
        shelf={shelf}
        selected={a.selected}
        confirming={a.confirming}
        note={shown}
        folded={props.folded}
        onFold={onFold}
        onToggle={a.toggle}
        onWatch={a.watch}
        onKeep={a.keep}
        onRemove={a.removeOne}
        onExportRpl={(entry) => void a.exportRpl(entry)}
      />
      {shelf.length > 0 && <SelectionActions a={a} message={shown} />}
      {shelf.length > 0 && (
        <>
          <p className="note">
            {T().usage(shelf.length, formatSize(shelfBytes(shelf)), formatSize(REPLAY_LIMITS.BUDGET_BYTES))}
          </p>
          <RemoveOldest
            onRemove={a.removeOldest}
            onCountChange={a.disarm}
            armed={a.oldestArmed}
            removable={shelf.filter((e) => e.kind !== "record").length}
          />
          {noteAt(shown, AT_CLEANUP)}
        </>
      )}
      {originalHills.length === 0 && <p className="note">{typeset(T().needsGame)}</p>}
      <div className="menu">
        <label className="pixel-button file-label">
          {T().load}
          {/* No accept filter: a phone may not know .rpl and grey such files out. The file is checked instead. */}
          <input type="file" onChange={onFile} />
        </label>
        {noteAt(shown, AT_FILE)}
      </div>
      <div className="settings-list">
        <ReplaySettingsControls replays={props.settings.replays} onSettings={props.onSettings} />
      </div>
      <div className="menu">
        <button type="button" className="pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
      {/* Always there, so a screen reader hears each message as it changes; the eye reads it where it shows. */}
      <p className="sr-only" role="status">
        {typeset(shown?.text ?? "")}
      </p>
    </main>
  );
}
