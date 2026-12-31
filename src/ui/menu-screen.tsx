import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { CompetitionKind } from "../game/competition";
import { ORIGINAL_GAME_URL } from "../game/version";
import { hillOfDay } from "../challenge/challenge-day";
import { shownHillName } from "../game/hill-choice";
import { ScreenFrame, versionBar } from "./screen-frame";
import type { LanguageChoice } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { placeConsentBar } from "./consent-bar";
import { UpdateNotice, useLastingWait } from "./offline-notice";
import { LanguageChoice as LanguagePicker, LanguageFailedNote } from "./language-choice";
import { MenuVersion, useMenuVersion, type MenuVersionView } from "./menu-version";
import { watchDayHill } from "./day-hill";
import { UpdateDialog } from "./update-dialog";
import { typeset } from "./typeset";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import type { OfflineSupportView } from "./use-offline-state";

/** Whether the keys of the note that tells how to close the tab are the Mac's. */
const onMac = (): boolean => navigator.platform.startsWith("Mac");
/** A window that closes is gone before this; one that stays gets the note. */
const QUIT_NOTE_AFTER_MS = 300;

/** The language of the settings, as the header of the menu shows and changes it. */
interface LanguageSetting {
  value: LanguageChoice;
  /** The chosen language could not be fetched, so the one shown stays. */
  failed: boolean;
  onChange: (choice: LanguageChoice) => void;
}

/** A kept competition as the menu shows it: its kind and the short line that tells it. */
interface KeptContest {
  kind: CompetitionKind;
  line: string;
}

/** A screen the menu opens, other than a competition setup, which carries its kind. */
export type MenuScreenTarget =
  | "hills"
  | "challenge"
  | "rooms"
  | "replays"
  | "outfit"
  | "settings"
  | "howto"
  | "more"
  | "contest-setup"
  | "contest-resume";

interface Props {
  /** A message shown as the screen appears, such as the game files kept from an earlier visit being unreadable. */
  initialMessage?: { text: string; error: boolean } | null;
  persistent: boolean;
  /** Whether replays can be stored only for this visit: the browser store keeps failing. */
  replaysNotStored: boolean;
  /** Whether the game can start without a network, and the means to check for and install a new release. */
  offline: OfflineSupportView;
  /** Opens another screen of the game. */
  onOpen: (screen: MenuScreenTarget, competitionKind?: CompetitionKind) => void;
  /** The kept competitions, one of each kind at most. */
  kept: readonly KeptContest[];
  /** Whether the heading takes the keyboard focus when the screen appears. */
  focusOnEntry: boolean;
  language: LanguageSetting;
  /** Whether "later" was chosen for the waiting release; the header still shows that it waits. */
  updateDeferred: boolean;
  onDeferUpdate: () => void;
}

/** The single-file page fetches nothing, so it offers nothing that needs the server. */
const SERVER_REACHABLE = import.meta.env.MODE !== "single-file";

/** The bottom bar of the menu: the hill of the challenge where there is one, else the version. */
function menuBottom(hill: ReturnType<typeof hillOfDay>): { name: string; value: string } {
  if (!SERVER_REACHABLE) return versionBar();
  return { name: UI_TEXT.screenBar.hillOfDay, value: UI_TEXT.hillLabel(shownHillName(hill), hill.kPointM) };
}

/** The hill of the day, followed as the UTC day changes while the menu is open or the page comes back. */
function useDayHill() {
  const [hill, setHill] = useState(() => hillOfDay(Date.now()));
  useEffect(() => watchDayHill(Date.now, setHill), []);
  return hill;
}

interface MenuEntry {
  key: string;
  label: string;
  second?: string;
  primary?: boolean;
  onPress: () => void;
}

/** The name of the game, the language, the version and the game this one follows. */
function MenuHeader({
  headingRef,
  version,
  language,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  version: MenuVersionView;
  language: LanguageSetting;
}) {
  return (
    <header className="menu-header">
      <MenuVersion view={version} />
      <LanguagePicker value={language.value} onChange={language.onChange} />
      <h1 className="title" tabIndex={-1} ref={headingRef}>
        {UI_TEXT.appName}
      </h1>
      <p className="menu-homage">
        {UI_TEXT.menu.homage.before}
        <a href={ORIGINAL_GAME_URL} target="_blank" rel="noopener noreferrer">
          {UI_TEXT.menu.homage.original}
        </a>
        {UI_TEXT.menu.homage.after}
      </p>
    </header>
  );
}

/** The rows of each of the two columns of a wide menu; the left one takes the odd row. */
function columnRows(count: number): CSSProperties {
  const style: CSSProperties & Record<"--column-rows", number> = { "--column-rows": Math.ceil(count / 2) };
  return style;
}

/** The notes under the menu rows: consent questions, warnings, the hint after quit and the update check. */
function MenuMessages({
  languageFailed,
  persistent,
  replaysNotStored,
  shown,
  quitRefused,
  quitNoteRef,
  version,
  offline,
}: {
  languageFailed: boolean;
  persistent: boolean;
  replaysNotStored: boolean;
  shown: { text: string; error: boolean } | null;
  quitRefused: boolean;
  quitNoteRef: RefObject<HTMLParagraphElement | null>;
  version: MenuVersionView;
  offline: OfflineSupportView;
}) {
  return (
    <div className="menu-messages">
      <div className="consent-place" ref={placeConsentBar} />
      {languageFailed && <LanguageFailedNote />}
      {!persistent && <p className="note error">{UI_TEXT.menu.notPersistent}</p>}
      {replaysNotStored && <p className="note error">{UI_TEXT.menu.replaysNotStored}</p>}
      {shown !== null && (
        <p className={shown.error ? "note error" : "note"} role="status">
          {shown.text}
        </p>
      )}
      {quitRefused && (
        <p className="note quit-note" role="status" tabIndex={-1} ref={quitNoteRef}>
          {typeset(UI_TEXT.menu.quitRefused(onMac()))}
        </p>
      )}
      <div aria-live="polite">
        {version.answer !== null && <p className={version.answerError ? "note error" : "note"}>{version.answer}</p>}
      </div>
      <UpdateNotice state={offline.state} updates={offline.updates} showWaiting={false} />
    </div>
  );
}

export function MenuScreen({
  initialMessage = null,
  persistent,
  replaysNotStored,
  offline,
  onOpen,
  kept,
  focusOnEntry,
  language,
  updateDeferred,
  onDeferUpdate,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const quitNoteRef = useRef<HTMLParagraphElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const touch = useMediaQuery(TOUCH_QUERY);
  const shown = initialMessage;
  const [quitRefused, setQuitRefused] = useState(false);
  useEffect(() => {
    if (quitRefused) quitNoteRef.current?.focus();
  }, [quitRefused]);
  const waiting = useLastingWait(offline.state?.updateWaiting === true);
  const offlineWaiting = offline.state?.updateWaiting === true;
  // Pressing the version line opens the dialog by hand; once closed, "later" keeps it closed.
  const [openedByHand, setOpenedByHand] = useState(false);
  const dialogOpen = offlineWaiting && (openedByHand || (waiting && !updateDeferred));
  const versionControl = useMenuVersion(offline, waiting, () => setOpenedByHand(true));
  const dayHill = useDayHill();

  /** Closes the dialog of a waiting release and leaves its sign in the header. */
  const closeDialog = () => {
    setOpenedByHand(false);
    onDeferUpdate();
  };
  const quit = () => {
    globalThis.close();
    globalThis.setTimeout(() => setQuitRefused(true), QUIT_NOTE_AFTER_MS);
  };
  const lineOf = (kind: CompetitionKind) => kept.find((entry) => entry.kind === kind)?.line;
  const primaryKind: CompetitionKind =
    kept.some((entry) => entry.kind === "individual") || !kept.some((entry) => entry.kind === "team")
      ? "individual"
      : "team";
  const chooseCompetition = (kind: CompetitionKind) => {
    onOpen(lineOf(kind) === undefined ? "contest-setup" : "contest-resume", kind);
  };
  const competitionEntry = (kind: CompetitionKind): MenuEntry => {
    const line = lineOf(kind);
    return {
      key: kind,
      label: UI_TEXT.competition.kinds[kind],
      ...(line === undefined ? {} : { second: line }),
      ...(kind === primaryKind ? { primary: true } : {}),
      onPress: () => chooseCompetition(kind),
    };
  };
  const entries: MenuEntry[] = [
    ...(SERVER_REACHABLE
      ? [
          { key: "challenge", label: UI_TEXT.menu.challenge, onPress: () => onOpen("challenge") },
          { key: "rooms", label: UI_TEXT.menu.multiplayer, onPress: () => onOpen("rooms") },
        ]
      : []),
    competitionEntry("individual"),
    competitionEntry("team"),
    { key: "training", label: UI_TEXT.menu.training, onPress: () => onOpen("hills") },
    { key: "replays", label: UI_TEXT.menu.replays, onPress: () => onOpen("replays") },
    { key: "outfit", label: UI_TEXT.menu.outfit, onPress: () => onOpen("outfit") },
    { key: "howto", label: UI_TEXT.menu.howTo, onPress: () => onOpen("howto") },
    { key: "settings", label: UI_TEXT.menu.settings, onPress: () => onOpen("settings") },
    { key: "more", label: UI_TEXT.menu.more, onPress: () => onOpen("more") },
    ...(!touch ? [{ key: "quit", label: UI_TEXT.menu.quit, onPress: quit }] : []),
  ];
  const bottom = menuBottom(dayHill);
  return (
    <>
      <div className="menu-root" inert={dialogOpen}>
        <ScreenFrame
          className="menu-screen"
          header={<MenuHeader headingRef={headingRef} version={versionControl} language={language} />}
          bottom={bottom}
        >
          <div className="menu-wrap">
            <nav className="menu" aria-label={UI_TEXT.menu.navigation} style={columnRows(entries.length)}>
              {entries.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className={
                    entry.primary === true ? "row pixel-button menu-row main-action" : "row pixel-button menu-row"
                  }
                  onClick={entry.onPress}
                >
                  <span className="row-text">
                    <span className="row-label">{entry.label}</span>
                    {entry.second !== undefined && <span className="row-second">{entry.second}</span>}
                  </span>
                </button>
              ))}
            </nav>
            <MenuMessages
              languageFailed={language.failed}
              persistent={persistent}
              replaysNotStored={replaysNotStored}
              shown={shown}
              quitRefused={quitRefused}
              quitNoteRef={quitNoteRef}
              version={versionControl}
              offline={offline}
            />
          </div>
        </ScreenFrame>
      </div>
      {dialogOpen && offline.state?.updateWaiting === true && (
        <UpdateDialog state={offline.state} updates={offline.updates} onClose={closeDialog} />
      )}
    </>
  );
}
