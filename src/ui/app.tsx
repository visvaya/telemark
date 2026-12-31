import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { OWN_HILLS, type HillChoice } from "../game/hill-choice";
import { MARK_FIRST_SCREEN, markOnce } from "../game/performance-marks";
import { tiltSupported } from "../game/tilt-input";
import { COMPETITION_KINDS, type CompetitionKind } from "../game/competition";
import {
  beatsRecord,
  emptySave,
  withContest,
  withJump,
  withSettings,
  type SaveData,
  type Settings,
} from "../storage/save-data";
import type { ConsentStore } from "../storage/consent-store";
import { detectGameFilesStore, type GameFiles, type GameFilesStore } from "../storage/game-files-store";
import { detectBackend, openSave, type StorageBackend } from "../storage/save-store";
import { readOriginalSounds } from "../original/dsj-sounds";
import { UI_TEXT } from "../text/ui-text";
import { useTrainingRoute } from "./training-route";
import { HowToScreen } from "./how-to-jump";
import { AboutScreen } from "./about-screen";
import { MoreScreen } from "./more-screen";
import { PrivacyScreen } from "./privacy-screen";
import { InstallScreen } from "./install-screen";
import type { JumpResult } from "./jump-round";
import { JumpScreen } from "./jump-screen";
import type { BackAction } from "./back-action";
import type { JumpRecording, ReplaySource } from "./jump-replay";
import type { FinishedJump } from "./jump-runs";
import type { OfflineState } from "../pwa/offline-state";
import type { KeepOutcome } from "./use-replay-shelf";
import type { Privacy } from "./start-privacy";
import { useConsent } from "./use-consent";
import { MenuScreen, type MenuScreenTarget } from "./menu-screen";
import { OutfitScreen } from "./outfit-screen";
import type { SetupFolds } from "./setup-parts";
import { ReplaysScreen } from "./replays-screen";
import { useReplayFullScreen } from "./replay-full-screen";
import { ChallengeRoute } from "./challenge-route";
import { useChallenge } from "./use-challenge";
import { screenTitle } from "./screen-title";
import type { OriginalSoundFiles } from "./settings-controls";
import { SettingsScreen } from "./settings-screen";
import { setFold } from "./folds";
import type { SettingsSection } from "./settings-folds";
import { useOfflineState } from "./use-offline-state";
import type { UpdateControls } from "./use-offline-state";
import { usePageSounds, type PageSounds } from "./use-sound-engine";
import { saveSync } from "./save-sync";
import { useFocusRules } from "./use-focus-rules";
import { useLanguage } from "./use-language";
import { useRecordGhost, useReplayShelf } from "./use-replay-shelf";
import { importGameFiles, restoreGameFiles } from "./game-files-startup";
import { useCompetition } from "./use-competition";
import { recordSaveOf, type RecordWrite } from "./record-save";
import type { RecordSave } from "../render/jump-view";
import { CompetitionScreen } from "./competition-screen";
import { CupEndScreen, CupStandingsScreen } from "./cup-screens";
import { contestDescription, contestMenuLine, missingHillsMessage } from "./contest-description";
import type { ChosenContest } from "./competition-setup-screen";
import { extraContestScreen, type ExtraContext } from "./contest-extra-screens";
import { contestJumpScreen } from "./contest-jump-screen";
import { useContestFlow } from "./use-contest-flow";
import type { Screen } from "./app-screen";
import { CONTEST_FILE_MAX_BYTES, readContestFile } from "../storage/contest-file";
import {
  BASE_ENTRY,
  backMove,
  hillsDepthBelow,
  historyState,
  readHistoryState,
  showMove,
  type HistoryScreen,
} from "./back-history";

interface SideProps {
  kind: "howto" | "install" | "about" | "settings";
  privacy: Privacy;
  settings: Settings;
  originalSounds: OriginalSoundFiles;
  sounds: PageSounds;
  /** The chosen language could not be fetched. */
  languageFailed: boolean;
  /** Whether the browser keeps the save across visits. */
  saveKept: boolean;
  onSettings: (change: Partial<Settings>) => void;
  onBack: () => void;
  onTry: () => void;
  focusOnEntry: boolean;
  settingsFolded: ReadonlySet<SettingsSection>;
  onSettingsFold: (section: SettingsSection, fold: boolean) => void;
}

/**
 * The screens beside the game itself: the two with instructions, the one about the game and the settings; each
 * leads back to the menu.
 */
function SideScreen(props: SideProps) {
  const { kind, settings, onSettings, onBack, focusOnEntry, originalSounds, sounds, languageFailed } = props;
  if (kind === "settings") {
    return (
      <SettingsScreen
        privacy={props.privacy}
        settings={settings}
        onSettings={onSettings}
        onBack={onBack}
        focusOnEntry={focusOnEntry}
        originalSounds={originalSounds}
        onTestSound={sounds.onTest}
        languageFailed={languageFailed}
        saveKept={props.saveKept}
        folded={props.settingsFolded}
        onFold={props.onSettingsFold}
      />
    );
  }
  if (kind === "install") return <InstallScreen onBack={onBack} focusOnEntry={focusOnEntry} />;
  if (kind === "about") return <AboutScreen onBack={onBack} focusOnEntry={focusOnEntry} />;
  // The instructions speak of the steering in use: on a touch screen, a finger or the tilt of the phone.
  return (
    <HowToScreen
      tilt={settings.leanControl === "tilt" && tiltSupported()}
      touchArea={settings.touchArea}
      letterShortcuts={settings.letterShortcuts}
      onBack={onBack}
      onTry={props.onTry}
      focusOnEntry={focusOnEntry}
    />
  );
}

const MENU: Screen = { kind: "menu" };

const historyBack = (): void => globalThis.history.back();

/**
 * The history behind the browser's back gesture. Leaving the menu for a screen adds an entry; a screen opened from
 * another adds one more. The screen's own back goes through the history, and a popstate takes the screen's back
 * action: the jump screen opens or closes its menu, and every other screen goes back to the entry behind it. The
 * menu keeps one entry of the game's own under it.
 *
 * No entry is added inside a popstate: without a tap or key since, Chromium would then pass over every entry of the
 * game on the next back. The entry is owed until the next activation; a further back lands one entry lower.
 */
function useBackHistory(display: (next: Screen) => void) {
  const current = useRef(MENU);
  const depth = useRef(0);
  /** Whether the page is one entry below the one of the screen shown, to be added at the next activation. */
  const owed = useRef(false);
  /** The screen of the entry at each depth, as this page wrote it. */
  const entries = useRef<HistoryScreen[]>([]);
  /** Set by a step through the history of the game's own: the depth it lands at. Its popstate does nothing else. */
  const pending = useRef<number | null>(null);
  const remembered = useRef<Partial<Record<HistoryScreen, Screen>>>({ menu: MENU });
  /** What the back gesture does on the jump screen, registered while it is shown. */
  const escapeRef = useRef<BackAction | null>(null);
  const setEscapeAction = useCallback((action: BackAction | null) => {
    escapeRef.current = action;
  }, []);

  const turnTo = useCallback(
    (next: Screen) => {
      current.current = next;
      remembered.current[next.kind] = next;
      display(next);
    },
    [display],
  );

  const settle = useCallback(() => {
    if (!owed.current) return;
    owed.current = false;
    entries.current[depth.current] = current.current.kind;
    globalThis.history.pushState(historyState(current.current.kind, depth.current), "");
  }, []);

  const show = (next: Screen, replaceEntry = false) => {
    settle();
    // Not keeping a jump that found no room goes back to the hills list, stepping over the finished jump: the list
    // under it when there is one, or the screen just under the jump when there is none.
    if (!replaceEntry && current.current.kind === "replay-full" && next.kind === "hills") {
      const target = hillsDepthBelow(entries.current, depth.current);
      if (target >= 0 && target < depth.current) {
        entries.current[target] = next.kind;
        pending.current = target;
        globalThis.history.go(target - depth.current);
        turnTo(next);
        return;
      }
    }
    const move = replaceEntry
      ? { kind: "replace" as const, depth: depth.current }
      : showMove(current.current.kind, next.kind, depth.current, entries.current[depth.current - 1]);
    entries.current[move.depth] = next.kind;
    if (move.kind === "return") {
      pending.current = move.depth;
      globalThis.history.go(move.depth - depth.current);
    } else {
      depth.current = move.depth;
      const write = move.kind === "push" ? "pushState" : "replaceState";
      globalThis.history[write](historyState(next.kind, move.depth), "");
    }
    turnTo(next);
  };

  useEffect(() => {
    // Every screen starts at its top (below); a step through the history would bring back an old scroll position.
    globalThis.history.scrollRestoration = "manual";
    const entry = readHistoryState(globalThis.history.state);
    if (entry === null) {
      // A first load: the entry under the menu, then the menu's own.
      globalThis.history.replaceState(BASE_ENTRY, "");
      globalThis.history.pushState(historyState("menu", 0), "");
    } else if (entry.depth > 0 && pending.current === null) {
      // A reload deeper in the game starts on the menu again: go back to its entry.
      pending.current = 0;
      globalThis.history.go(-entry.depth);
    } else {
      owed.current = entry.depth === BASE_ENTRY.depth;
      // A back over several entries can leave the menu's entry under the name of a screen since left.
      if (entry.depth === 0) globalThis.history.replaceState(historyState("menu", 0), "");
    }
    const onPop = (event: PopStateEvent) => {
      if (pending.current !== null) {
        depth.current = pending.current;
        pending.current = null;
        // The entry at this depth may name another screen, left there after a back over several entries.
        if (!owed.current) globalThis.history.replaceState(historyState(current.current.kind, depth.current), "");
        return;
      }
      const move = backMove({ screen: current.current.kind, depth: depth.current }, event.state);
      switch (move.kind) {
        case "escape":
          // A second back before any activation keeps the menu open, whatever the first one did.
          escapeRef.current?.(owed.current);
          depth.current = move.depth;
          owed.current = true;
          break;
        case "stay":
          depth.current = 0;
          owed.current = true;
          if (current.current.kind !== "menu") turnTo(MENU);
          break;
        case "stale":
          pending.current = depth.current;
          globalThis.history.go(-Math.max(1, move.ahead + Number(owed.current)));
          break;
        case "go": {
          const next = remembered.current[move.screen];
          if (next === undefined) {
            historyBack();
            break;
          }
          depth.current = move.depth;
          turnTo(next);
          break;
        }
        case "ignore":
          owed.current = false;
          break;
      }
    };
    const onActivation = (event: Event) => {
      // Escape and the browser's shortcuts give a page no activation.
      if (event instanceof KeyboardEvent && (event.key === "Escape" || event.altKey || event.ctrlKey || event.metaKey))
        return;
      settle();
    };
    globalThis.addEventListener("popstate", onPop);
    globalThis.addEventListener("pointerup", onActivation, true);
    globalThis.addEventListener("keydown", onActivation, true);
    return () => {
      globalThis.removeEventListener("popstate", onPop);
      globalThis.removeEventListener("pointerup", onActivation, true);
      globalThis.removeEventListener("keydown", onActivation, true);
    };
  }, [turnTo, settle]);

  return { show, back: historyBack, setEscapeAction };
}

/** The sections of the settings the player folded: kept while the game is open, all open at first. */
function useSettingsFolds() {
  const [folded, setFolded] = useState<ReadonlySet<SettingsSection>>(new Set());
  const onFold = useCallback(
    (section: SettingsSection, fold: boolean) => setFolded((now) => setFold(now, section, fold)),
    [],
  );
  return { folded, onFold };
}

/** The screen shown, and the ways to another one; `onLeaveMenu` hears that the menu is being left. */
function useScreens(onLeaveMenu: () => void) {
  const [screen, setScreen] = useState(MENU);
  // The first screen leaves the focus where the browser put it; every later one takes it (see useEntryFocus).
  const [navigated, setNavigated] = useState(false);
  const display = useCallback((next: Screen) => {
    setNavigated(true);
    setScreen(next);
  }, []);
  const backHistory = useBackHistory(display);

  // What follows the screen: the title of the page, and the scroll position. A new screen starts at its top; the
  // page would otherwise keep the scroll position of the screen before it, so a screen opened from the end of a
  // long one would show its middle. Before the paint, so the old position never shows.
  const competing = screen.kind === "contest-jump" || screen.kind === "challenge-jump";
  const title = screenTitle(competing ? { kind: "jump", hill: screen.hill } : screen);
  // The screen last brought to its top: another language changes the title and leaves the page where it is.
  const atTop = useRef<Screen | null>(null);
  useLayoutEffect(() => {
    document.title = title;
    if (atTop.current === screen) return;
    atTop.current = screen;
    window.scrollTo(0, 0);
    const scroller = document.querySelector<HTMLElement>(".screen-frame .screen");
    if (scroller) scroller.scrollTop = 0;
  }, [screen, title]);
  useFirstScreenMark();
  const leaveMenu = (next: Screen) => {
    // The startup note of the game files stays for "More", where it belongs; other screens drop it.
    if (next.kind !== "menu" && next.kind !== "more") onLeaveMenu();
  };
  const show = (next: Screen) => {
    leaveMenu(next);
    backHistory.show(next);
  };
  const replace = (next: Screen) => {
    leaveMenu(next);
    backHistory.show(next, true);
  };
  return { screen, navigated, ...backHistory, show, replace };
}

/** Marks when the first screen reaches the display, for whoever measures the start of the game. */
function useFirstScreenMark(): void {
  useEffect(() => {
    const raf = requestAnimationFrame(() => markOnce(MARK_FIRST_SCREEN));
    return () => cancelAnimationFrame(raf);
  }, []);
}

/** The player's game files and the hills read from them, kept for the next visit where the browser allows it. */
function useGameFiles() {
  const [originalHills, setOriginalHills] = useState<HillChoice[]>([]);
  const [gameFiles, setGameFiles] = useState<GameFiles>({});
  // Whether to say that the kept files were dropped; the words are those of the language shown.
  const [filesDropped, setFilesDropped] = useState(false);
  const [filesStore] = useState<GameFilesStore>(detectGameFilesStore);
  const [filesStoreName, setFilesStoreName] = useState(filesStore.name);
  // A startup restore that settles late gives way: to files the player chose or forgot meanwhile, and its note to
  // a menu already left or acted in (the note belongs to the first menu only).
  const filesChosen = useRef(false);
  const noteOutdated = useRef(false);
  // How many times the files were removed: an import begun before a removal brings nothing back.
  const removals = useRef(0);

  // Game files kept from an earlier visit bring their hills back without asking again; an unreadable Dsj.exe is
  // dropped and the player is told so as at a failed import.
  useEffect(() => {
    let cancelled = false;
    void restoreGameFiles(filesStore, () => !cancelled).then((restored) => {
      if (cancelled) return;
      setFilesStoreName(filesStore.name);
      if (restored.kind !== "none" && !filesChosen.current) {
        setOriginalHills(restored.kind === "loaded" ? restored.hills : []);
        setGameFiles(restored.files);
      }
      if (restored.kind === "dropped" && !noteOutdated.current) {
        setFilesDropped(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [filesStore]);
  /** The startup note no longer holds: the menu has been left, or the player has since acted on the files. */
  const clearFilesMessage = () => {
    noteOutdated.current = true;
    setFilesDropped(false);
  };

  /** Takes in the chosen files; gives back what to tell the player, or null when they were removed meanwhile. */
  const onChooseFiles = async (chosen: GameFiles) => {
    clearFilesMessage();
    const removed = removals.current;
    const taken = await importGameFiles(filesStore, chosen, gameFiles, () => removals.current === removed);
    setFilesStoreName(filesStore.name);
    if (taken === null) return null;
    if (taken.files) {
      filesChosen.current = true;
      setGameFiles(taken.files);
      // None without a Dsj.exe, as after another window forgot the one this window read.
      setOriginalHills(taken.hills ?? []);
    }
    return taken.message;
  };
  /** Removes the files; false when the browser would not remove the stored ones. */
  const onForgetFiles = () => {
    clearFilesMessage();
    filesChosen.current = true;
    removals.current += 1;
    setGameFiles({});
    setOriginalHills([]);
    return filesStore.clear();
  };
  // The original's sounds, from a Dsj.dat whose samples are all there.
  const dat = gameFiles.dat;
  const originalSounds = useMemo((): OriginalSoundFiles => {
    const read = dat === undefined ? null : readOriginalSounds(dat);
    return { samples: read?.ok === true ? read.samples : null, datChosen: dat !== undefined };
  }, [dat]);
  return {
    originalHills,
    gameFiles,
    filesStoreName,
    filesMessage: filesDropped ? { text: UI_TEXT.gameFiles.unreadable, error: true } : null,
    clearFilesMessage,
    onChooseFiles,
    onForgetFiles,
    originalSounds,
  };
}

/** The save: read once, then changed through `update`, which stores every change (see saveSync). */
function useStoredSave() {
  const [save, setSave] = useState<SaveData>(emptySave);
  const [backend] = useState<StorageBackend>(detectBackend);
  const [saveFailed, setSaveFailed] = useState(false);
  const [sync] = useState(() => saveSync(backend, setSave));

  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void openSave(backend).then((read) => {
      if (cancelled) return;
      // openSave reads an unreadable save as a "no" to visits. If this window writes it later, that "no" is
      // stored and beats a stored "yes": accepted, as the error is on the side of not counting.
      sync.loaded(read);
      setLoaded(true);
    });
    const disconnect = sync.connect();
    return () => {
      cancelled = true;
      disconnect();
    };
  }, [backend, sync]);

  /** Stores the change; `onStored` hears how the write went, or that the change left the save as it was. */
  const update = (next: (current: SaveData) => SaveData, onStored?: (write: RecordWrite) => void) =>
    sync.update({
      next,
      onStored: (write) => {
        if (write === "failed") setSaveFailed(true);
        onStored?.(write);
      },
    });
  const persistent = backend.name !== "memory" && !saveFailed;
  const kept = backend.name !== "memory";
  return { save, loaded, persistent, kept, saveKept: kept && persistent, update };
}

/**
 * The change of a setting, and the chosen language and font put on the screen; the language may fail, and the menu
 * offers it too.
 */
function useSettings({ language, signFont }: Settings, update: ReturnType<typeof useStoredSave>["update"]) {
  const onSettings = (change: Partial<Settings>) => update((prev) => withSettings(prev, change));
  const failed = useLanguage(language, signFont);
  const choice = { value: language, failed, onChange: (next: Settings["language"]) => onSettings({ language: next }) };
  return { onSettings, languageChoice: choice };
}

/** What the screens with a jump, and those of a competition and the challenge, take from the application. */
export interface PlayContext extends ExtraContext {
  recordSave: RecordSave;
  onFinished: (hill: HillChoice, result: JumpResult, recording: JumpRecording, holder?: string | number) => void;
  keepJump: (hill: HillChoice, jump: FinishedJump, opensFullScreen: boolean) => KeepOutcome;
  diagnostics: boolean;
  offline: OfflineState | null;
  sounds: PageSounds;
  setEscapeAction: (action: BackAction | null) => void;
}

/** The screens of a competition: its setup, the board between its jumps, and its jumps; null for other screens. */
function contestScreen(screen: Screen, c: PlayContext): ReactElement | null {
  const jump = contestJumpScreen(screen, c);
  if (jump) return jump;
  const extra = extraContestScreen(screen, c);
  if (extra) return extra;
  const run = c.contest.run;
  if (screen.kind === "cup-standings" && run) {
    return (
      <CupStandingsScreen
        run={run}
        onNext={c.contest.nextCompetition}
        onEnd={c.contest.end}
        onLeave={c.askLeave}
        onFinish={c.contest.finish}
        focusOnEntry={c.navigated}
      />
    );
  }
  if (screen.kind === "cup-end" && run) {
    return (
      <CupEndScreen
        run={run}
        onAgain={() => c.contest.again(c.save.settings.pointsRule)}
        onStandings={c.contest.standings}
        onMenu={c.askLeave}
        focusOnEntry={c.navigated}
      />
    );
  }
  if (screen.kind === "contest" && run) {
    const state = run.cup.competition;
    return (
      <CompetitionScreen
        key={`${run.cup.index}-${state.round}-${state.position}-${run.log.length}`}
        run={run}
        record={c.save.records[run.hill.id]}
        onNext={c.contest.next}
        onAgain={() => c.contest.again(c.save.settings.pointsRule)}
        onStandings={c.contest.standings}
        onMenu={() => c.askLeave("contest", "contest-leave")}
        onLeave={() => c.askLeave("contest", "contest-leave")}
        focusOnEntry={c.navigated}
        halfMetres={c.save.settings.halfMetreDistances}
        focusId={c.returnFocus["contest"] ?? null}
        onFocusReturned={() => c.focusReturned("contest")}
      />
    );
  }
  return null;
}

/** A jump screen outside a competition: training, or a replay opened on another screen. */
function jumpScreen(
  screen: Extract<Screen, { kind: "jump" }>,
  c: PlayContext,
  ghost: ReplaySource | null,
  show: (next: Screen) => void,
): ReactElement {
  const { hill, fromChallenge } = screen;
  return (
    <JumpScreen
      // A replay opens a screen of its own, even on the hill being jumped.
      key={screen.replay ? `${hill.id}-replay` : hill.id}
      hill={hill}
      record={c.save.records[hill.id]}
      recordSave={c.recordSave}
      settings={c.save.settings}
      onSettings={c.onSettings}
      onFinished={(result, recording) => c.onFinished(hill, result, recording)}
      onKeepJump={(jump) => c.keepJump(hill, jump, !fromChallenge)}
      hills={c.hills}
      records={c.save.records}
      onPickHill={(picked) => show({ kind: "jump", hill: picked })}
      onExit={() => show({ kind: "menu" })}
      onOpenReplays={() => show({ kind: fromChallenge ? "challenge" : "replays" })}
      otherReplayLabel={fromChallenge && UI_TEXT.challenge.backToChallenge}
      focusOnEntry={c.navigated}
      diagnostics={c.diagnostics}
      openingReplay={screen.replay ?? null}
      openingNote={screen.replayNote ?? ""}
      recordGhost={ghost}
      offline={c.offline}
      sounds={c.sounds}
      setEscapeAction={c.setEscapeAction}
    />
  );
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
  const contest = useCompetition(show, save.settings.outfit, (kind, kept) =>
    update((prev) => withContest(prev, kind, kept)),
  );
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const setupFolds: SetupFolds = {
    folded,
    expanded,
    onFold: (section) => setFolded((now) => ({ ...now, [section]: now[section] !== true })),
    onExpand: (list) => setExpanded((now) => ({ ...now, [list]: now[list] !== true })),
  };
  const kept = COMPETITION_KINDS.flatMap((kind) => {
    const saved = save.contests[kind];
    return saved === null
      ? []
      : [{ kind, line: contestDescription(saved, allHills), menuLine: contestMenuLine(saved, allHills) }];
  });
  /** Goes on with the kept competition; a message instead when this device lacks one of its hills. */
  const resumeKept = (kind: CompetitionKind): string | null => {
    const saved = save.contests[kind];
    if (saved === null) return null;
    return contest.resume(saved, allHills) ? null : missingHillsMessage(saved, allHills);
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
    return {
      kind: "ready",
      contestKind: read.contest.settings.kind,
      go: () => contest.resume(read.contest, allHills),
    };
  };
  /** The line of what a new competition of the kind would replace; null for nothing. */
  const replacedBy = (kind: CompetitionKind): string | null =>
    kept.find((entry) => entry.kind === kind)?.line ??
    (save.unreadContests?.[kind] === undefined ? null : UI_TEXT.competition.keptUnreadable);
  const replaced = { individual: replacedBy("individual"), team: replacedBy("team") };
  return { contest, kept, replaced, resumeKept, readContest, setupFolds };
}

/**
 * The replays of the visit, the ghost of their record on the hill being jumped, and what becomes of a finished
 * jump: its replay kept, and the hill record taken when it beats it, by `holder` (training: player 1); and how
 * the write of the latest new record went.
 */
function useJumps({ save, kept, update }: ReturnType<typeof useStoredSave>, screen: Screen) {
  const replays = useReplayShelf(save.settings.replays);
  const ghost = useRecordGhost(replays.shelf, screen.kind === "jump" ? screen.hill : null, save.settings.recordGhost);
  const [recordWrite, setRecordWrite] = useState<RecordWrite>("stored");
  const onFinished = (hill: HillChoice, result: JumpResult, recording: JumpRecording, holder?: string | number) => {
    const beats = beatsRecord(result, save.records[hill.id]);
    replays.onJumpFinished(hill, { recording, result }, beats);
    const by = holder ?? 1;
    if (beats) setRecordWrite("saving");
    // Taken once: a change made while the save is still being read is made again later.
    const at = new Date();
    update((prev) => withJump(prev, hill.id, result, at, by), beats ? setRecordWrite : undefined);
  };
  return { replays, ghost, onFinished, recordSave: recordSaveOf(recordWrite, kept) };
}

/**
 * Writes the answers about visits into the settings too, where earlier releases look for them (see save-data.ts): a
 * yes as it is given, never one found stored, and a no given here also once the save is read and still says yes. A no
 * read from the save itself (text version 0) is not written back.
 */
function useVisitsAnswerInSettings(
  consent: ConsentStore,
  { loaded, save }: Pick<ReturnType<typeof useStoredSave>, "loaded" | "save">,
  onSettings: (change: Partial<Settings>) => void,
): void {
  const answer = useConsent(consent)?.visits;
  const saidNo = answer?.allowed === false && answer.textVersion > 0;
  const keepNo = useEffectEvent(() => {
    if (save.settings.countVisits) onSettings({ countVisits: false });
  });
  // Only as the save is read or the no arrives. A save that turns to yes later was written by another window, whose
  // answer may not have reached this one yet.
  useEffect(() => {
    if (loaded && saidNo) keepNo();
  }, [loaded, saidNo]);
  // Anew after every drawing, so that the change is made to the settings as they are.
  useEffect(() =>
    consent.onAnswer((topic, allowed) => {
      if (topic === "visits") onSettings({ countVisits: allowed });
    }),
  );
}

/** Whether "later" was chosen for the waiting release; cleared when no release waits any more. */
function useUpdateDeferral(updateWaiting: boolean): { deferred: boolean; defer: () => void } {
  const [state, setState] = useState({ deferred: false, waiting: updateWaiting });
  if (state.waiting !== updateWaiting) setState({ deferred: false, waiting: updateWaiting });
  return {
    deferred: updateWaiting && state.deferred,
    defer: () => setState({ waiting: updateWaiting, deferred: true }),
  };
}

/** The props shared by the screens beside the game. */
function sideProps(
  stored: ReturnType<typeof useStoredSave>,
  save: SaveData,
  onSettings: (change: Partial<Settings>) => void,
  show: (next: Screen) => void,
  back: () => void,
  focusOnEntry: boolean,
  settingsFolds: ReturnType<typeof useSettingsFolds>,
): Omit<SideProps, "kind" | "privacy" | "originalSounds" | "sounds" | "languageFailed"> {
  return {
    settings: save.settings,
    onSettings,
    onBack: back,
    focusOnEntry,
    saveKept: stored.kept && stored.persistent,
    onTry: () => {
      const hill = OWN_HILLS[0];
      if (hill !== undefined) show({ kind: "jump", hill });
    },
    settingsFolded: settingsFolds.folded,
    onSettingsFold: settingsFolds.onFold,
  };
}

/** The screen "More", with the game files and what became of playing without a network. */
function moreScreen(
  files: ReturnType<typeof useGameFiles>,
  offline: ReturnType<typeof useOfflineState>,
  diagnostics: boolean,
  show: (next: Screen) => void,
  back: () => void,
  focusOnEntry: boolean,
): ReactElement {
  return (
    <MoreScreen
      initialMessage={files.filesMessage}
      originalCount={files.originalHills.length}
      gameFiles={files.gameFiles}
      filesRemembered={files.filesStoreName !== "memory"}
      onChooseFiles={files.onChooseFiles}
      onForgetFiles={files.onForgetFiles}
      offline={offline}
      diagnostics={diagnostics}
      onOpen={(next) => show({ kind: next })}
      onBack={back}
      focusOnEntry={focusOnEntry}
    />
  );
}

/** Opens a screen chosen in the menu, telling a new competition's kind before it shows. */
function openFromMenu(
  next: MenuScreenTarget,
  competitionKind: CompetitionKind | undefined,
  save: SaveData,
  onSettings: (change: Partial<Settings>) => void,
  navigate: (next: Screen) => void,
): void {
  if (next === "contest-setup") {
    if (competitionKind === undefined) return;
    onSettings({ competition: { ...save.settings.competition, kind: competitionKind } });
    navigate({ kind: "contest-setup", competitionKind });
    return;
  }
  if (next === "contest-resume") {
    if (competitionKind === undefined) return;
    navigate({ kind: "contest-resume", competitionKind });
    return;
  }
  navigate({ kind: next });
}

/** The daily challenge's screens, or null on another screen. */
function challengeScreen(
  screen: Screen,
  context: PlayContext,
  challenge: ReturnType<typeof useChallenge>,
  show: (next: Screen) => void,
  updates: UpdateControls | null,
): ReactElement | null {
  if (screen.kind !== "challenge" && screen.kind !== "challenge-jump") return null;
  return (
    <ChallengeRoute
      {...context}
      keepJump={(hill, jump) => context.keepJump(hill, jump, false)}
      screen={screen}
      challenge={challenge}
      show={show}
      updates={updates}
      onTraining={() => show({ kind: "hills" })}
    />
  );
}

interface AppProps {
  /** Whether the address of the page asked for the diagnostics of the jump loop. */
  diagnostics: boolean;
  privacy: Privacy;
}

export function App({ diagnostics, privacy }: AppProps) {
  // The startup message belongs to the first menu: leaving the menu drops it, as the menu drops its own messages.
  const gameFiles = useGameFiles();
  const { originalHills, filesMessage, clearFilesMessage } = gameFiles;
  const { screen, navigated, show, replace, back, setEscapeAction } = useScreens(clearFilesMessage);
  useFocusRules();
  const offline = useOfflineState();
  const updateDeferred = useUpdateDeferral(offline.state?.updateWaiting === true);
  const stored = useStoredSave();
  const { save, persistent, saveKept, update } = stored;
  const { replays, ghost, onFinished, recordSave } = useJumps(stored, screen);

  const sounds = usePageSounds(screen.kind, save.settings, gameFiles.originalSounds.samples);
  const { onSettings, languageChoice } = useSettings(save.settings, update);
  useVisitsAnswerInSettings(privacy.consent, stored, onSettings);
  // Named while drawing, so that an error of drawing a screen carries its name.
  privacy.onScreen(screen.kind);
  const allHills = [...OWN_HILLS, ...originalHills];
  const keptContest = useKeptContest(show, save, update, allHills);
  const challenge = useChallenge(save, update, screen.kind);
  const settingsFolds = useSettingsFolds();
  const training = useTrainingRoute({
    hills: allHills,
    records: save.records,
    replays,
    gameFiles: gameFiles.gameFiles,
    originalCount: originalHills.length,
    filesRemembered: gameFiles.filesStoreName !== "memory",
    onChooseFiles: gameFiles.onChooseFiles,
    onForgetFiles: gameFiles.onForgetFiles,
    showJump: (hill) => show({ kind: "jump", hill }),
    showReplay: (hill, replay) => show({ kind: "jump", hill, replay }),
    showHill: (hill) => show({ kind: "hill", hill }),
    onBack: back,
    focusOnEntry: navigated,
  });
  const flow = useContestFlow(show, keptContest.resumeKept);

  const replayFull = useReplayFullScreen(replays, show, replace);
  const context: PlayContext = {
    ...keptContest,
    saveKept,
    save,
    recordSave,
    onSettings,
    onFinished,
    keepJump: replayFull.keepJump,
    hills: allHills,
    navigated,
    diagnostics,
    offline: offline.state,
    sounds,
    back,
    ...flow,
    setEscapeAction,
  };
  const contestShown = contestScreen(screen, context);
  if (contestShown) return contestShown;
  const challengeShown = challengeScreen(screen, context, challenge, show, offline.updates);
  if (challengeShown) return challengeShown;
  if (screen.kind === "jump") return jumpScreen(screen, context, ghost, show);
  const side = sideProps(stored, save, onSettings, show, back, navigated, settingsFolds);
  if (screen.kind === "replay-full") {
    const full = replayFull.fullScreen(navigated);
    if (full !== null) return full;
  }
  if (screen.kind === "replays") {
    return (
      <ReplaysScreen
        {...replays.forReplaysScreen}
        hills={[...OWN_HILLS, ...originalHills]}
        originalHills={originalHills}
        onPlay={(hill, replay, replayNote) => show({ kind: "jump", hill, replay, replayNote })}
        onOpenSettings={() => show({ kind: "settings" })}
        onTrain={() => show({ kind: "hills" })}
        {...side}
      />
    );
  }
  if (screen.kind === "privacy") return <PrivacyScreen onBack={back} focusOnEntry={navigated} />;
  if (screen.kind === "more") {
    return moreScreen(gameFiles, offline, diagnostics, show, back, navigated);
  }
  if (screen.kind === "howto" || screen.kind === "install" || screen.kind === "about" || screen.kind === "settings") {
    const shared = {
      ...side,
      privacy,
      originalSounds: gameFiles.originalSounds,
      sounds,
      languageFailed: languageChoice.failed,
    };
    return <SideScreen kind={screen.kind} {...shared} />;
  }
  if (screen.kind === "outfit") {
    return (
      <OutfitScreen
        outfit={save.settings.outfit}
        onChange={(outfit) => onSettings({ outfit })}
        onBack={back}
        focusOnEntry={navigated}
        saveKept={saveKept}
      />
    );
  }
  if (screen.kind === "hills") return training.list;
  if (screen.kind === "hill") return training.details(screen.hill);
  return (
    <MenuScreen
      initialMessage={filesMessage}
      persistent={persistent}
      replaysNotStored={replays.notStored}
      offline={offline}
      onOpen={(next, competitionKind) => {
        // Entering training from the menu starts at its heading; the remembered page and hill still come back.
        if (next === "hills") training.clearFocus();
        openFromMenu(next, competitionKind, save, onSettings, flow.navigate);
      }}
      kept={keptContest.kept.map(({ kind, menuLine }) => ({ kind, line: menuLine }))}
      focusOnEntry={navigated}
      language={languageChoice}
      updateDeferred={updateDeferred.deferred}
      onDeferUpdate={updateDeferred.defer}
    />
  );
}
