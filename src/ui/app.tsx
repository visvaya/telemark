import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { OWN_HILLS, originalHillChoices, type HillChoice } from "../game/hill-choice";
import { MARK_FIRST_SCREEN, markOnce } from "../game/performance-marks";
import { tiltSupported } from "../game/tilt-input";
import {
  beatsRecord,
  emptySave,
  mergedSave,
  withContest,
  withJump,
  withSettings,
  type SaveData,
  type Settings,
} from "../storage/save-data";
import { detectGameFilesStore, type GameFiles, type GameFilesStore } from "../storage/game-files-store";
import { detectBackend, loadSave, saveSave, type StorageBackend } from "../storage/save-store";
import { readOriginalHills } from "../original/original-hills";
import { readOriginalSounds } from "../original/dsj-sounds";
import { UI_TEXT } from "../text/ui-text";
import { typeset } from "./typeset";
import { HillScreen } from "./hill-screen";
import { HowToScreen } from "./how-to-jump";
import { AboutScreen } from "./about-screen";
import { InstallScreen } from "./install-screen";
import type { JumpResult } from "./jump-round";
import { JumpScreen } from "./jump-screen";
import type { JumpRecording, ReplaySource } from "./jump-replay";
import type { FinishedJump } from "./jump-runs";
import type { OfflineState } from "../pwa/offline-state";
import { addVisitCounter, countsVisits } from "../pwa/visit-counter";
import type { KeepOutcome } from "./use-replay-shelf";
import { MenuScreen } from "./menu-screen";
import { OutfitScreen } from "./outfit-screen";
import { ReplaysScreen } from "./replays-screen";
import { screenTitle } from "./screen-title";
import type { OriginalSoundFiles } from "./settings-controls";
import { SettingsScreen } from "./settings-screen";
import { useOfflineState } from "./use-offline-state";
import { usePageSounds, type PageSounds } from "./use-sound-engine";
import { saveSync } from "./save-sync";
import { useRecordGhost, useReplayShelf } from "./use-replay-shelf";
import { useCompetition } from "./use-competition";
import { recordSaveOf, type RecordWrite } from "./record-save";
import type { RecordSave } from "../render/jump-view";
import { CompetitionSetupScreen } from "./competition-setup-screen";
import { CompetitionScreen } from "./competition-screen";
import { CupEndScreen, CupStandingsScreen } from "./cup-screens";
import { contestDescription, missingHillsMessage } from "./contest-description";
import type { ChosenContest } from "./competition-setup-screen";
import { CONTEST_FILE_MAX_BYTES, readContestFile } from "../storage/contest-file";
import { backMove, historyState, readHistoryState, type HistoryScreen } from "./back-history";

type Screen =
  | { kind: "menu" }
  | { kind: "hills" }
  | { kind: "outfit" }
  | { kind: "howto" }
  | { kind: "install" }
  | { kind: "about" }
  | { kind: "settings" }
  | { kind: "replays" }
  /** A jump screen; with a replay of the original, it plays that first. */
  | { kind: "jump"; hill: HillChoice; replay?: ReplaySource }
  | { kind: "contest-setup" }
  /** The board of the competition between its jumps. */
  | { kind: "contest"; hill: HillChoice }
  /** A jump of the competition. */
  | { kind: "contest-jump"; hill: HillChoice }
  /** The cup standings between two competitions of a world cup. */
  | { kind: "cup-standings" }
  /** The end of a world cup: the podium and the final standings. */
  | { kind: "cup-end" };

interface SideProps {
  kind: "howto" | "install" | "about" | "settings";
  settings: Settings;
  originalSounds: OriginalSoundFiles;
  sounds: PageSounds;
  onSettings: (change: Partial<Settings>) => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/**
 * The screens beside the game itself: the two with instructions, the one about the game and the settings; each
 * leads back to the menu.
 */
function SideScreen({ kind, settings, onSettings, onBack, focusOnEntry, originalSounds, sounds }: SideProps) {
  if (kind === "settings") {
    return (
      <SettingsScreen
        settings={settings}
        onSettings={onSettings}
        onBack={onBack}
        focusOnEntry={focusOnEntry}
        originalSounds={originalSounds}
        onTestSound={sounds.onTest}
      />
    );
  }
  if (kind === "install") return <InstallScreen onBack={onBack} focusOnEntry={focusOnEntry} />;
  if (kind === "about") return <AboutScreen onBack={onBack} focusOnEntry={focusOnEntry} />;
  // The instructions speak of the steering in use: on a touch screen, a finger or the tilt of the phone.
  return (
    <HowToScreen
      tilt={settings.leanControl === "tilt" && tiltSupported()}
      letterShortcuts={settings.letterShortcuts}
      onBack={onBack}
      focusOnEntry={focusOnEntry}
    />
  );
}

/** Screens built from a history entry alone; the ones with a hill or a run come from the one shown before. */
const SCREENS_FROM_HISTORY: Partial<Record<HistoryScreen, Screen>> = {
  menu: { kind: "menu" },
  hills: { kind: "hills" },
  outfit: { kind: "outfit" },
  howto: { kind: "howto" },
  install: { kind: "install" },
  about: { kind: "about" },
  settings: { kind: "settings" },
  replays: { kind: "replays" },
  "contest-setup": { kind: "contest-setup" },
  "cup-standings": { kind: "cup-standings" },
  "cup-end": { kind: "cup-end" },
};

function screenFromHistory(name: HistoryScreen, remembered: Partial<Record<HistoryScreen, Screen>>): Screen | null {
  if (name === "jump" || name === "contest" || name === "contest-jump") return remembered[name] ?? null;
  return SCREENS_FROM_HISTORY[name] ?? null;
}

const historyBack = (): void => window.history.back();

/**
 * The screen shown, how to show another one, and the history behind the browser's back gesture. Leaving the menu
 * for a screen adds an entry; a screen opened from another adds one more. The screen's own back goes through the
 * history, and a popstate takes the screen's back action: the jump screen toggles its menu (what Escape does), and
 * every other screen goes back to the entry behind it. The menu keeps one entry of the game's own under it.
 */
function useScreens(): {
  screen: Screen;
  navigated: boolean;
  show: (next: Screen) => void;
  back: () => void;
  setEscapeAction: (action: (() => void) | null) => void;
} {
  const [screen, setScreen] = useState<Screen>({ kind: "menu" });
  // The first screen leaves the focus where the browser put it; every later one takes it (see useEntryFocus).
  const [navigated, setNavigated] = useState(false);
  const current = useRef(screen);
  const depth = useRef(0);
  const remembered = useRef<Partial<Record<HistoryScreen, Screen>>>({});
  const pending = useRef<{ screen: Screen; depth: number } | null>(null);
  /** What Escape does on the jump screen, registered while it is shown. */
  const escapeRef = useRef<(() => void) | null>(null);
  const setEscapeAction = useCallback((action: (() => void) | null) => {
    escapeRef.current = action;
  }, []);

  const display = useCallback((next: Screen) => {
    current.current = next;
    remembered.current[next.kind] = next;
    setNavigated(true);
    setScreen(next);
  }, []);

  const show = (next: Screen) => {
    const previous = current.current;
    if (next.kind === "menu") {
      // The menu entry is already under the screens opened from it: go back to it, clearing the way to it.
      if (previous.kind !== "menu" && depth.current > 0) {
        pending.current = { screen: next, depth: 0 };
        display(next);
        window.history.go(-depth.current);
      } else {
        window.history.replaceState(historyState("menu", 0), "");
        display(next);
      }
      return;
    }
    if (next.kind === previous.kind) {
      window.history.replaceState(historyState(next.kind, depth.current), "");
      display(next);
      return;
    }
    // The board after one of its jumps or standings takes the place of the jump entry it came from.
    const returns =
      (previous.kind === "contest-jump" || previous.kind === "cup-standings") &&
      next.kind === "contest" &&
      depth.current > 1;
    if (returns) {
      pending.current = { screen: next, depth: depth.current - 1 };
      display(next);
      window.history.back();
      return;
    }
    depth.current += 1;
    window.history.pushState(historyState(next.kind, depth.current), "");
    display(next);
  };

  useEffect(() => {
    // Every screen starts at its top (below); a step through the history would bring back an old scroll position.
    window.history.scrollRestoration = "manual";
    // Start with a menu entry of the game's own under the menu, whatever state a reload left on the entry.
    window.history.replaceState(historyState("menu", 0), "");
    window.history.pushState(historyState("menu", 0), "");
    depth.current = 0;
    const onPop = (event: PopStateEvent) => {
      const waiting = pending.current;
      if (waiting !== null) {
        pending.current = null;
        depth.current = waiting.depth;
        display(waiting.screen);
        return;
      }
      const move = backMove({ screen: current.current.kind, depth: depth.current }, event.state);
      switch (move.kind) {
        case "escape":
          escapeRef.current?.();
          window.history.pushState(historyState(current.current.kind, depth.current), "");
          break;
        case "stay":
          window.history.pushState(historyState(current.current.kind, depth.current), "");
          break;
        case "stale":
          historyBack();
          break;
        case "go": {
          const next = screenFromHistory(move.screen, remembered.current);
          if (next === null) {
            historyBack();
            break;
          }
          const landed = readHistoryState(event.state);
          depth.current = landed?.depth ?? 0;
          display(next);
          break;
        }
        case "ignore":
          break;
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [display]);

  // What follows the screen: the title of the page, and the scroll position. A new screen starts at its top; the
  // page would otherwise keep the scroll position of the screen before it, so a screen opened from the end of a
  // long one would show its middle. Before the paint, so the old position never shows.
  useLayoutEffect(() => {
    document.title = screenTitle(screen.kind === "contest-jump" ? { kind: "jump", hill: screen.hill } : screen);
    window.scrollTo(0, 0);
  }, [screen]);
  useFirstScreenMark();
  useRevealFocus();
  return { screen, navigated, show, back: historyBack, setEscapeAction };
}

/** Marks when the first screen reaches the display, for whoever measures the start of the game. */
function useFirstScreenMark(): void {
  useEffect(() => {
    const raf = requestAnimationFrame(() => markOnce(MARK_FIRST_SCREEN));
    return () => cancelAnimationFrame(raf);
  }, []);
}

/**
 * Brings whatever takes the focus wholly onto the screen. Firefox does not scroll an element that is partly visible
 * when Tab moves the focus to it, so a choice at the bottom edge of the window stayed half hidden.
 */
function useRevealFocus(): void {
  useEffect(() => {
    const reveal = (event: FocusEvent): void => {
      if (event.target instanceof Element) event.target.scrollIntoView({ block: "nearest" });
    };
    document.addEventListener("focusin", reveal);
    return () => document.removeEventListener("focusin", reveal);
  }, []);
}

/** The player's game files and the hills read from them, kept for the next visit where the browser allows it. */
function useGameFiles() {
  const [originalHills, setOriginalHills] = useState<HillChoice[]>([]);
  const [gameFiles, setGameFiles] = useState<GameFiles>({});
  const [filesStore] = useState<GameFilesStore>(detectGameFilesStore);
  const [filesStoreName, setFilesStoreName] = useState(filesStore.name);

  // Game files kept from an earlier visit bring their hills back without asking again.
  useEffect(() => {
    let cancelled = false;
    void filesStore.load().then((files) => {
      setFilesStoreName(filesStore.name);
      if (cancelled || !files.exe) return;
      try {
        setOriginalHills(originalHillChoices(readOriginalHills(files.exe, files.dat)));
        setGameFiles(files);
      } catch {
        void filesStore.clear();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [filesStore]);

  const onGameFiles = (files: GameFiles) => {
    setGameFiles(files);
    void filesStore.save(files).then(() => setFilesStoreName(filesStore.name));
  };
  const onForgetFiles = () => {
    setGameFiles({});
    setOriginalHills([]);
    void filesStore.clear();
  };
  // The original's sounds, from a Dsj.dat whose samples are all there.
  const dat = gameFiles.dat;
  const originalSounds = useMemo((): OriginalSoundFiles => {
    const read = dat === undefined ? null : readOriginalSounds(dat);
    return { samples: read?.ok === true ? read.samples : null, datChosen: dat !== undefined };
  }, [dat]);
  return { originalHills, setOriginalHills, gameFiles, filesStoreName, onGameFiles, onForgetFiles, originalSounds };
}

/**
 * The save: read once, then changed through `update`, which stores every change. A write is merged with what
 * another window stored meanwhile (see mergedSave), and what it stored comes back into this window; what other
 * windows store comes in too (see saveSync).
 */
function useStoredSave() {
  const [save, setSave] = useState<SaveData>(emptySave);
  const [backend] = useState<StorageBackend>(detectBackend);
  const [saveFailed, setSaveFailed] = useState(false);
  const [sync] = useState(() => saveSync(backend, setSave));

  useEffect(() => {
    let cancelled = false;
    void loadSave(backend).then((loaded) => {
      if (cancelled) return;
      setSave(loaded);
      // Counted from the save as it was read: a change in the settings takes effect on the next load of the game.
      const visitor = { hostname: location.hostname, userAgent: navigator.userAgent, webdriver: navigator.webdriver };
      if (countsVisits(visitor, loaded.settings.countVisits)) addVisitCounter<HTMLScriptElement>(document);
    });
    const disconnect = sync.connect();
    return () => {
      cancelled = true;
      disconnect();
    };
  }, [backend, sync]);

  /** Stores the change; `onStored` hears how the write went, or that the change left the save as it was. */
  const update = (next: (current: SaveData) => SaveData, onStored?: (write: RecordWrite) => void) =>
    setSave((prev) => {
      const changed = next(prev);
      if (changed === prev) {
        // Told after this update, never inside it.
        if (onStored) void Promise.resolve().then(() => onStored("unchanged"));
        return prev;
      }
      const done = sync.saving();
      saveSave(backend, changed).then(
        (stored) => {
          done(true);
          setSave((current) => mergedSave(stored, current));
          onStored?.("stored");
        },
        () => {
          done(false);
          setSaveFailed(true);
          onStored?.("failed");
        },
      );
      return changed;
    });
  return { save, persistent: backend.name !== "memory" && !saveFailed, kept: backend.name !== "memory", update };
}

interface ContestContext {
  contest: ReturnType<typeof useCompetition>;
  save: SaveData;
  recordSave: RecordSave;
  onSettings: (change: Partial<Settings>) => void;
  onFinished: (hill: HillChoice, result: JumpResult, recording: JumpRecording, holder?: string) => void;
  keepJump: (hill: HillChoice, jump: FinishedJump) => KeepOutcome;
  hills: readonly HillChoice[];
  navigated: boolean;
  diagnostics: boolean;
  offline: OfflineState | null;
  sounds: PageSounds;
  back: () => void;
  setEscapeAction: (action: (() => void) | null) => void;
  /** The line that tells the kept competition; null when none is kept. */
  kept: string | null;
  readContest: (file: File) => Promise<ChosenContest>;
}

/** The screens of a competition: its setup, the board between its jumps, and its jumps; null for other screens. */
function contestScreen(screen: Screen, c: ContestContext): ReactElement | null {
  if (screen.kind === "contest-jump" && c.contest.jump) {
    const hill = screen.hill;
    return (
      <JumpScreen
        key={c.contest.jump.key}
        hill={hill}
        record={c.save.records[hill.id]}
        recordSave={c.recordSave}
        settings={c.save.settings}
        onSettings={c.onSettings}
        onFinished={(result, recording) => {
          // A player's competition jump counts for the hill record as a training jump does; a computer's never.
          const jump = c.contest.jump;
          if (jump === null || jump.contest.cpu !== null) return;
          c.contest.onPlayerResult(result);
          c.onFinished(hill, result, recording, jump.contest.holder);
        }}
        onKeepJump={(jump) => c.keepJump(hill, jump)}
        hills={c.hills}
        records={c.save.records}
        onPickHill={() => undefined}
        onExit={c.contest.leave}
        onOpenReplays={() => undefined}
        focusOnEntry={c.navigated}
        diagnostics={c.diagnostics}
        openingReplay={null}
        recordGhost={null}
        offline={c.offline}
        contest={c.contest.jump.contest}
        sounds={c.sounds}
        setEscapeAction={c.setEscapeAction}
      />
    );
  }
  const run = c.contest.run;
  if (screen.kind === "cup-standings" && run) {
    return (
      <CupStandingsScreen
        run={run}
        onNext={c.contest.nextCompetition}
        onLeave={c.contest.leave}
        onFinish={c.contest.finish}
        focusOnEntry={c.navigated}
      />
    );
  }
  if (screen.kind === "cup-end" && run) {
    return <CupEndScreen run={run} onAgain={c.contest.again} onMenu={c.contest.finish} focusOnEntry={c.navigated} />;
  }
  if (screen.kind === "contest" && run) {
    const state = run.cup.competition;
    return (
      <CompetitionScreen
        key={`${run.cup.index}-${state.round}-${state.position}-${run.log.length}`}
        run={run}
        record={c.save.records[run.hill.id]}
        onNext={c.contest.next}
        onAgain={c.contest.again}
        onStandings={c.contest.standings}
        onEnd={c.contest.end}
        onMenu={c.contest.finish}
        onLeave={c.contest.leave}
        onFinish={c.contest.finish}
        focusOnEntry={c.navigated}
        halfMetres={c.save.settings.halfMetreDistances}
      />
    );
  }
  if (screen.kind === "contest-setup") {
    return (
      <CompetitionSetupScreen
        hills={c.hills}
        records={c.save.records}
        settings={c.save.settings.competition}
        onChange={(competition) => c.onSettings({ competition })}
        onStart={(hills) => c.contest.start(hills, c.save.settings.competition)}
        onBack={c.back}
        focusOnEntry={c.navigated}
        kept={c.kept}
        onReadFile={c.readContest}
      />
    );
  }

  return null;
}

const refused = (message: string): ChosenContest => ({ kind: "refused", message });

/**
 * The competition being run, and the one kept in the save: the line that tells it, going on with it, and reading
 * a competition file.
 */
function useKeptContest(
  show: (next: Screen) => void,
  save: SaveData,
  update: (next: (current: SaveData) => SaveData) => void,
  allHills: readonly HillChoice[],
) {
  const contest = useCompetition(show, save.settings.outfit, (kept) => update((prev) => withContest(prev, kept)));
  const kept = save.contest === null ? null : contestDescription(save.contest, allHills);
  /** Goes on with the kept competition; a message instead when this device lacks one of its hills. */
  const resumeKept = (): string | null => {
    if (save.contest === null) return null;
    return contest.resume(save.contest, allHills) ? null : missingHillsMessage(save.contest, allHills);
  };
  /** A chosen competition file: refused with the reason, or ready to go on with as a kept one is. */
  const readContest = async (file: File): Promise<ChosenContest> => {
    if (file.size > CONTEST_FILE_MAX_BYTES) return refused(UI_TEXT.competition.fileRefused.notContest);
    const text = await file.text().catch(() => null);
    if (text === null) return refused(UI_TEXT.fileNotRead);
    const read = readContestFile(text);
    if (!read.ok) return refused(UI_TEXT.competition.fileRefused[read.refusal]);
    const missing = missingHillsMessage(read.contest, allHills);
    if (missing !== null) return refused(missing);
    return { kind: "ready", go: () => contest.resume(read.contest, allHills) };
  };
  return { contest, kept, resumeKept, readContest };
}

/**
 * What becomes of a finished jump: its replay kept, and the hill record taken when it beats it, by `holder`
 * (training: player 1); and how the write of the latest new record went.
 */
function useFinishedJumps(
  { save, kept, update }: ReturnType<typeof useStoredSave>,
  keepReplay: ReturnType<typeof useReplayShelf>["onJumpFinished"],
) {
  const [recordWrite, setRecordWrite] = useState<RecordWrite>("stored");
  const onFinished = (hill: HillChoice, result: JumpResult, recording: JumpRecording, holder?: string) => {
    const beats = beatsRecord(result, save.records[hill.id]);
    keepReplay(hill, { recording, result }, beats);
    const by = holder ?? UI_TEXT.competition.playerName(1);
    if (beats) setRecordWrite("saving");
    update((prev) => withJump(prev, hill.id, result, new Date(), by), beats ? setRecordWrite : undefined);
  };
  return { onFinished, recordSave: recordSaveOf(recordWrite, kept) };
}

interface AppProps {
  /** Whether the address of the page asked for the diagnostics of the jump loop. */
  diagnostics: boolean;
}

export function App({ diagnostics }: AppProps) {
  const { screen, navigated, show, back, setEscapeAction } = useScreens();
  const offline = useOfflineState();
  const { originalHills, ...files } = useGameFiles();
  const stored = useStoredSave();
  const { save, persistent, update } = stored;
  const replays = useReplayShelf(save.settings.replays);
  const ghost = useRecordGhost(replays.shelf, screen.kind === "jump" ? screen.hill : null, save.settings.recordGhost);
  const { onFinished, recordSave } = useFinishedJumps(stored, replays.onJumpFinished);

  const sounds = usePageSounds(screen.kind, save.settings, files.originalSounds.samples);
  const onSettings = (change: Partial<Settings>) => update((prev) => withSettings(prev, change));
  const allHills = [...OWN_HILLS, ...originalHills];
  const keptContest = useKeptContest(show, save, update, allHills);

  const contestShown = contestScreen(screen, {
    ...keptContest,
    save,
    recordSave,
    onSettings,
    onFinished,
    keepJump: replays.keepJump,
    hills: allHills,
    navigated,
    diagnostics,
    offline: offline.state,
    sounds,
    back,
    setEscapeAction,
  });
  if (contestShown) return contestShown;
  if (screen.kind === "jump") {
    return (
      <JumpScreen
        // A replay opens a screen of its own, even on the hill being jumped.
        key={screen.replay ? `${screen.hill.id}-replay` : screen.hill.id}
        hill={screen.hill}
        record={save.records[screen.hill.id]}
        recordSave={recordSave}
        settings={save.settings}
        onSettings={onSettings}
        onFinished={(result, recording) => onFinished(screen.hill, result, recording)}
        onKeepJump={(jump) => replays.keepJump(screen.hill, jump)}
        hills={[...OWN_HILLS, ...originalHills]}
        records={save.records}
        onPickHill={(picked) => show({ kind: "jump", hill: picked })}
        onExit={() => show({ kind: "menu" })}
        onOpenReplays={() => show({ kind: "replays" })}
        focusOnEntry={navigated}
        diagnostics={diagnostics}
        openingReplay={screen.replay ?? null}
        recordGhost={ghost}
        offline={offline.state}
        sounds={sounds}
        setEscapeAction={setEscapeAction}
      />
    );
  }
  const side = { settings: save.settings, onSettings, onBack: back, focusOnEntry: navigated };
  if (screen.kind === "replays") {
    return (
      <ReplaysScreen
        shelf={replays.shelf}
        hills={[...OWN_HILLS, ...originalHills]}
        onChangeShelf={replays.change}
        storeName={replays.storeName}
        originalHills={originalHills}
        onPlay={(hill, replay) => show({ kind: "jump", hill, replay })}
        {...side}
      />
    );
  }
  if (screen.kind === "howto" || screen.kind === "install" || screen.kind === "about" || screen.kind === "settings") {
    return <SideScreen kind={screen.kind} {...side} originalSounds={files.originalSounds} sounds={sounds} />;
  }
  if (screen.kind === "outfit") {
    return (
      <OutfitScreen
        outfit={save.settings.outfit}
        onChange={(outfit) => onSettings({ outfit })}
        onBack={back}
        focusOnEntry={navigated}
      />
    );
  }
  if (screen.kind === "hills") {
    return (
      <HillScreen
        hills={[...OWN_HILLS, ...originalHills]}
        records={save.records}
        onPick={(hill) => show({ kind: "jump", hill })}
        recordReplays={{
          hillIds: replays.recordHillIds,
          onWatch: (hill) => {
            const replay = replays.recordReplay(hill);
            if (replay) show({ kind: "jump", hill, replay });
            return replay ? null : typeset(UI_TEXT.replays.notTrue);
          },
        }}
        onBack={back}
        focusOnEntry={navigated}
      />
    );
  }
  return (
    <MenuScreen
      originalCount={originalHills.length}
      gameFiles={files.gameFiles}
      filesRemembered={files.filesStoreName !== "memory"}
      onGameFiles={files.onGameFiles}
      onForgetFiles={files.onForgetFiles}
      persistent={persistent}
      replaysNotStored={replays.notStored}
      offline={offline}
      diagnostics={diagnostics}
      onOpen={(kind) => show({ kind })}
      kept={keptContest.kept}
      onResume={keptContest.resumeKept}
      focusOnEntry={navigated}
      onOriginalHills={files.setOriginalHills}
    />
  );
}
