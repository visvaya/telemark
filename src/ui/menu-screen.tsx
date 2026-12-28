import { Fragment, useEffect, useRef, useState, type ChangeEvent, type RefObject } from "react";
import type { CompetitionKind } from "../game/competition";
import { ORIGINAL_GAME_URL, SOURCE_CODE_URL, versionLabel } from "../game/version";
import { hillOfDay } from "../challenge/challenge-day";
import { shownHillName } from "../game/hill-choice";
import { ScreenFrame } from "./screen-frame";
import type { GameFiles } from "../storage/game-files-store";
import type { LanguageChoice } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { placeConsentBar } from "./consent-bar";
import { OfflineNotice, Subtitle, UpdateCheck, UpdateNotice, useLastingWait } from "./offline-notice";
import { LanguageFailedNote, LanguageFlag } from "./language-choice";
import { typeset } from "./typeset";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";
import { useNote } from "./use-note";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import type { OfflineSupportView } from "./use-offline-state";

/** Whether the keys of the note that tells how to close the tab are the Mac's. */
const onMac = (): boolean => navigator.platform.startsWith("Mac");
/** A window that closes is gone before this; one that stays gets the note. */
const QUIT_NOTE_AFTER_MS = 300;

interface Props {
  originalCount: number;
  gameFiles: GameFiles;
  /** A message shown as the screen appears, such as the game files kept from an earlier visit being unreadable. */
  initialMessage?: { text: string; error: boolean } | null;
  /** Whether chosen files are kept for the next visit (false: only until the page closes). */
  filesRemembered: boolean;
  /**
   * Takes in the chosen files; gives back what to tell the player, or null when the files were removed meanwhile:
   * there is nothing to tell.
   */
  onChooseFiles: (files: GameFiles) => Promise<{ text: string; error: boolean } | null>;
  /** False when the browser would not remove the stored files. */
  onForgetFiles: () => Promise<boolean>;
  persistent: boolean;
  /** Whether replays can be stored only for this visit: the browser store keeps failing. */
  replaysNotStored: boolean;
  /** Whether the game can start without a network, and the means to check for and install a new release. */
  offline: OfflineSupportView;
  /** Whether the address of the page asked for the diagnostics: the note about offline play then names errors. */
  diagnostics: boolean;
  /** Opens another screen of the game. */
  onOpen: (
    screen: "hills" | "contest-setup" | "challenge" | "replays" | "outfit" | "settings" | "howto" | "install" | "about",
  ) => void;
  /** The kept competitions, one of each kind at most. */
  kept: readonly KeptContest[];
  /** Goes on with the kept competition of the kind; gives back why it cannot instead. */
  onResume: (kind: CompetitionKind) => string | null;
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
  language: LanguageSetting;
}

/** The language of the settings, as the header of the menu shows and changes it. */
interface LanguageSetting {
  value: LanguageChoice;
  /** The chosen language could not be fetched, so the one shown stays. */
  failed: boolean;
  onChange: (choice: LanguageChoice) => void;
}

/** The single-file page fetches nothing, so it offers nothing that needs the server. */
const SERVER_REACHABLE = import.meta.env.MODE !== "single-file";

/** The choices at the top of the menu, in order, with what each opens. */
const FIRST_CHOICES = [
  ["contest-setup", "competition"],
  ["challenge", "challenge"],
  ["hills", "training"],
  ["replays", "replays"],
  ["outfit", "outfit"],
  ["settings", "settings"],
  ["howto", "howTo"],
] as const;

async function bytesOf(files: readonly File[], name: string): Promise<Uint8Array | undefined> {
  const file = files.find((f) => f.name.toLowerCase() === name);
  return file ? new Uint8Array(await file.arrayBuffer()) : undefined;
}

/**
 * The name of the game with the choice of its language, its version with the check for a new one, the game it
 * follows, and the note of a waiting release.
 */
function MenuHeader({
  headingRef,
  offline: { state, updates },
  language,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  offline: OfflineSupportView;
  language: LanguageSetting;
}) {
  // The same moment the note of a waiting release appears: from then on the note alone says it.
  const noteShown = useLastingWait(state?.updateWaiting === true);
  const version = versionLabel();
  return (
    <header>
      <div className="title-line">
        <h1 className="title" tabIndex={-1} ref={headingRef}>
          {UI_TEXT.appName}
        </h1>
        <LanguageFlag value={language.value} onChange={language.onChange} />
      </div>
      {language.failed && <LanguageFailedNote />}
      {updates ? (
        <UpdateCheck version={version} updates={updates} noteShown={noteShown} failures={state?.updateFailures ?? 0} />
      ) : (
        <Subtitle version={version} />
      )}
      <p className="note homage">
        {UI_TEXT.menu.homage.before}
        <a href={ORIGINAL_GAME_URL} target="_blank" rel="noopener noreferrer">
          {UI_TEXT.menu.homage.original}
        </a>
        {UI_TEXT.menu.homage.after}
      </p>
      <UpdateNotice state={state} updates={updates} />
    </header>
  );
}

/** The foot of the menu: the link to the source code, in a new tab. */
function SourceLink() {
  return (
    <footer className="menu-footer">
      <a className="note" href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer">
        {UI_TEXT.menu.sourceCode}
      </a>
    </footer>
  );
}

/** A kept competition as the menu shows it: its kind and the line that tells it. */
interface KeptContest {
  kind: CompetitionKind;
  line: string;
}

/**
 * The buttons that resume the kept competitions, each with the line that tells it under it; a refusal goes to
 * `onRefused`. The buttons name the kind only while there are two to tell apart.
 */
function ResumeChoices({
  kept,
  onResume,
  onRefused,
  primary,
}: {
  kept: readonly KeptContest[];
  onResume: (kind: CompetitionKind) => string | null;
  onRefused: (text: string) => void;
  /** Whether the first of them carries the screen's cursor frame. */
  primary: boolean;
}) {
  return (
    <>
      {kept.map(({ kind, line }, index) => (
        <Fragment key={kind}>
          <button
            type="button"
            className={primary && index === 0 ? "row pixel-button main-action" : "row pixel-button"}
            aria-describedby={`kept-contest-${kind}`}
            onClick={() => {
              const refused = onResume(kind);
              if (refused !== null) onRefused(refused);
            }}
          >
            {kept.length > 1 ? UI_TEXT.menu.resumeCompetitionOf[kind] : UI_TEXT.menu.resumeCompetition}
          </button>
          <p className="note" id={`kept-contest-${kind}`}>
            {line}
          </p>
        </Fragment>
      ))}
    </>
  );
}

/** The button that closes the game's window and, where the browser refuses, the note that says how to close the tab. */
function QuitChoice() {
  const [quitRefused, setQuitRefused] = useState(false);
  const quitNoteRef = useRef<HTMLParagraphElement>(null);
  // The note takes the focus, so it is not missed: the eyes are on the button that was just pressed.
  useEffect(() => {
    if (quitRefused) quitNoteRef.current?.focus();
  }, [quitRefused]);
  /**
   * Closes the window of the game. A browser lets a page do that only for a window it has nowhere to go back
   * in (the installed game, a tab opened for it); where it refuses, the player is told how to close the tab.
   */
  const quit = () => {
    globalThis.close();
    globalThis.setTimeout(() => setQuitRefused(true), QUIT_NOTE_AFTER_MS);
  };
  return (
    <>
      <button type="button" className="row pixel-button" onClick={quit}>
        {UI_TEXT.menu.quit}
      </button>
      {quitRefused && (
        <p className="note quit-note" role="status" tabIndex={-1} ref={quitNoteRef}>
          {typeset(UI_TEXT.menu.quitRefused(onMac()))}
        </p>
      )}
    </>
  );
}

/** The files of the original game chosen in this visit, what was kept of them, and the way to forget them. */
function FilesStatus({
  gameFiles,
  originalCount,
  filesRemembered,
  onForget,
}: {
  gameFiles: GameFiles;
  originalCount: number;
  filesRemembered: boolean;
  onForget: () => void;
}) {
  if (gameFiles.exe === undefined && gameFiles.dat === undefined) return null;
  return (
    <div className="files-status">
      <p className="note">
        {originalCount > 0 && UI_TEXT.menu.originalCount(originalCount)}
        {filesRemembered
          ? UI_TEXT.menu.filesRemembered(gameFiles.exe !== undefined, gameFiles.dat !== undefined)
          : UI_TEXT.menu.filesNotRemembered}
      </p>
      {filesRemembered && (
        <button type="button" className="row pixel-button small-button" onClick={onForget}>
          {UI_TEXT.menu.forgetFiles}
        </button>
      )}
    </div>
  );
}

export function MenuScreen({
  originalCount,
  gameFiles,
  initialMessage = null,
  filesRemembered,
  onChooseFiles,
  onForgetFiles,
  persistent,
  replaysNotStored,
  offline,
  diagnostics,
  onOpen,
  kept,
  onResume,
  focusOnEntry,
  language,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const touch = useMediaQuery(TOUCH_QUERY);
  const [message, setMessage] = useNote<{ text: string; error: boolean } | null>(null);
  // The game files kept from an earlier visit load after the menu first appears; until another message replaces it,
  // their message is shown like one the menu set itself.
  const shown = message ?? initialMessage;
  const filesInputRef = useRef<HTMLInputElement>(null);
  const rescueFocus = useFocusRescue();

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const files = Array.from(input.files ?? []);
    // The same files chosen again must still raise a change.
    input.value = "";
    if (files.length === 0) return;
    const chosen = await Promise.all([bytesOf(files, "dsj.exe"), bytesOf(files, "dsj.dat")]).catch(() => null);
    if (chosen === null) {
      setMessage({ text: UI_TEXT.fileNotRead, error: true });
      return;
    }
    const [exe, dat] = chosen;
    // Files may come one at a time (some pickers allow only one), so new ones join those chosen before.
    const told = await onChooseFiles({ ...(exe ? { exe } : {}), ...(dat ? { dat } : {}) });
    if (told !== null) setMessage(told);
  };

  const [dayHill] = useState(() => hillOfDay(Date.now()));
  const menuChoices = FIRST_CHOICES.filter(([kind]) => kind !== "challenge" || SERVER_REACHABLE);
  const firstChoice = kept.length === 0 ? menuChoices[0]?.[0] : undefined;
  return (
    <ScreenFrame
      header={<MenuHeader headingRef={headingRef} offline={offline} language={language} />}
      bottom={{ name: UI_TEXT.screenBar.hillOfDay, value: UI_TEXT.hillLabel(shownHillName(dayHill), dayHill.kPointM) }}
    >
      <div className="consent-place" ref={placeConsentBar} />
      <nav className="menu" aria-label={UI_TEXT.menu.navigation}>
        <h2>{UI_TEXT.menu.navigation}</h2>
        <ResumeChoices
          kept={kept}
          onResume={onResume}
          onRefused={(text) => setMessage({ text, error: true })}
          primary={kept.length > 0}
        />
        {menuChoices.map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className={kind === firstChoice ? "row pixel-button main-action" : "row pixel-button"}
            onClick={() => onOpen(kind)}
          >
            {UI_TEXT.menu[label]}
          </button>
        ))}
        {/* Also in the installed game: the screen tells the room the game takes and how to remove it. */}
        <button type="button" className="row pixel-button" onClick={() => onOpen("install")}>
          {UI_TEXT.menu.install}
        </button>
        <button type="button" className="row pixel-button" onClick={() => onOpen("about")}>
          {UI_TEXT.menu.about}
        </button>
        <label className="row pixel-button file-label">
          {UI_TEXT.menu.loadFiles}
          {/* No accept filter: iOS does not know .dat and greys such files out. The names are checked instead. */}
          <input type="file" multiple ref={filesInputRef} onChange={(e) => void onFiles(e)} />
        </label>
        {!touch && <QuitChoice />}
      </nav>
      <p className="note">{UI_TEXT.menu.filesHelp}</p>
      <FilesStatus
        gameFiles={gameFiles}
        originalCount={originalCount}
        filesRemembered={filesRemembered}
        onForget={() => {
          // The button goes with the files it forgets: the focus goes to the choice of new ones.
          rescueFocus(() => filesInputRef.current);
          void onForgetFiles().then((removed) =>
            setMessage({
              text: removed ? UI_TEXT.menu.filesForgotten : UI_TEXT.menu.filesNotForgotten,
              error: !removed,
            }),
          );
        }}
      />
      {!persistent && <p className="note error">{UI_TEXT.menu.notPersistent}</p>}
      {replaysNotStored && <p className="note error">{UI_TEXT.menu.replaysNotStored}</p>}
      {shown && (
        <p className={shown.error ? "note error" : "note"} role="status">
          {shown.text}
        </p>
      )}
      <OfflineNotice
        state={offline.state}
        onRetry={offline.updates?.retryReadiness}
        onReinstall={offline.updates?.reinstall}
        diagnostics={diagnostics}
      />
      <SourceLink />
    </ScreenFrame>
  );
}
