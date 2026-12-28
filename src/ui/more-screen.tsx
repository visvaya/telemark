import { useRef, type ChangeEvent, type RefObject } from "react";
import { GAME_VERSION, ORIGINAL_GAME_URL, SOURCE_CODE_URL } from "../game/version";
import type { GameFiles } from "../storage/game-files-store";
import { UI_TEXT } from "../text/ui-text";
import { OfflineNotice } from "./offline-notice";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { useFocusRescue } from "./use-focus-rescue";
import { useNote } from "./use-note";
import type { OfflineSupportView } from "./use-offline-state";

async function bytesOf(files: readonly File[], name: string): Promise<Uint8Array | undefined> {
  const file = files.find((f) => f.name.toLowerCase() === name);
  return file ? new Uint8Array(await file.arrayBuffer()) : undefined;
}

/** The remembered files of the game, how many hills they gave, and the way to forget them. */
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

/** The rows of "More": the files of DSJ2, the app, the game, its original and its privacy, and the way back. */
function MoreRows({
  onOpen,
  onBack,
  filesInputRef,
  onFiles,
  dsj2Label,
  sourceCodeLabel,
}: {
  onOpen: (screen: "install" | "about" | "privacy") => void;
  onBack: () => void;
  filesInputRef: RefObject<HTMLInputElement | null>;
  onFiles: (event: ChangeEvent<HTMLInputElement>) => void;
  dsj2Label: string;
  sourceCodeLabel: string;
}) {
  return (
    <div className="more-list">
      <label className="row pixel-button file-label main-action">
        {UI_TEXT.menu.loadFiles}
        {/* No accept filter: iOS does not know .dat and greys such files out. The names are checked instead. */}
        <input type="file" multiple ref={filesInputRef} onChange={onFiles} />
      </label>
      <button type="button" className="row pixel-button" onClick={() => onOpen("install")}>
        {UI_TEXT.menu.install}
      </button>
      <button type="button" className="row pixel-button" onClick={() => onOpen("about")}>
        {UI_TEXT.menu.about}
      </button>
      <a
        className="row pixel-button"
        href={ORIGINAL_GAME_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={dsj2Label}
      >
        <span className="row-text">
          <span className="row-label">{UI_TEXT.more.dsj2}</span>
        </span>{" "}
        <span className="row-value">{UI_TEXT.more.dsj2Site}</span>
      </a>
      <button type="button" className="row pixel-button" onClick={() => onOpen("privacy")}>
        {UI_TEXT.about.privacy.title}
      </button>
      <a
        className="row pixel-button"
        href={SOURCE_CODE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={sourceCodeLabel}
      >
        <span className="row-text">
          <span className="row-label">{UI_TEXT.more.sourceCode}</span>
        </span>{" "}
        <span className="row-value">{UI_TEXT.more.sourceCodeHost}</span>
      </a>
      <button type="button" className="row pixel-button" onClick={onBack}>
        {UI_TEXT.back}
      </button>
    </div>
  );
}

interface Props {
  /** A message shown as the screen appears, such as the game files kept from an earlier visit being unreadable. */
  initialMessage?: { text: string; error: boolean } | null;
  originalCount: number;
  gameFiles: GameFiles;
  filesRemembered: boolean;
  onChooseFiles: (files: GameFiles) => Promise<{ text: string; error: boolean } | null>;
  onForgetFiles: () => Promise<boolean>;
  offline: OfflineSupportView;
  diagnostics: boolean;
  onOpen: (screen: "install" | "about" | "privacy") => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** Everything beside the game itself: the files of DSJ2, the app, the game, its original and its privacy. */
export function MoreScreen({
  initialMessage = null,
  originalCount,
  gameFiles,
  filesRemembered,
  onChooseFiles,
  onForgetFiles,
  offline,
  diagnostics,
  onOpen,
  onBack,
  focusOnEntry,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const [message, setMessage] = useNote<{ text: string; error: boolean } | null>(null);
  const shown = message ?? initialMessage;
  const filesInputRef = useRef<HTMLInputElement>(null);
  const rescueFocus = useFocusRescue();
  const dsj2Label = `${UI_TEXT.more.dsj2} ${UI_TEXT.more.dsj2Site}: ${UI_TEXT.more.dsj2Label}`;
  const sourceCodeLabel = `${UI_TEXT.more.sourceCode} ${UI_TEXT.more.sourceCodeHost}: ${UI_TEXT.more.sourceCodeLabel}`;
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
  return (
    <ScreenFrame
      title={UI_TEXT.menu.more}
      headingRef={headingRef}
      bottom={{ name: UI_TEXT.screenBar.version, value: GAME_VERSION }}
    >
      <div className="more-layout">
        <div className="more-main">
          <MoreRows
            onOpen={onOpen}
            onBack={onBack}
            filesInputRef={filesInputRef}
            onFiles={(event) => void onFiles(event)}
            dsj2Label={dsj2Label}
            sourceCodeLabel={sourceCodeLabel}
          />
          <div className="more-messages">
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
            {shown !== null && (
              <p className={shown.error ? "note error" : "note"} role="status">
                {shown.text}
              </p>
            )}
          </div>
        </div>
        <div className="more-notes">
          <p className="note">{UI_TEXT.more.filesHelp}</p>
          <p className="note">{UI_TEXT.more.homage}</p>
          <OfflineNotice
            state={offline.state}
            onRetry={offline.updates?.retryReadiness}
            onReinstall={offline.updates?.reinstall}
            diagnostics={diagnostics}
          />
        </div>
      </div>
    </ScreenFrame>
  );
}
