import { useRef } from "react";
import { GAME_VERSION, ORIGINAL_GAME_URL, SOURCE_CODE_URL } from "../game/version";
import type { GameFiles } from "../storage/game-files-store";
import { UI_TEXT } from "../text/ui-text";
import { FilesStatus, GameFilesLabel, useGameFilesPicker, type GameFilesNotice } from "./game-files-picker";
import { OfflineNotice } from "./offline-notice";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import type { OfflineSupportView } from "./use-offline-state";

/** The rows of "More": the files of DSJ2, the app, the game, its original and its privacy, and the way back. */
function MoreRows({
  onOpen,
  onBack,
  picker,
  dsj2Label,
  sourceCodeLabel,
}: {
  onOpen: (screen: "install" | "about" | "privacy") => void;
  onBack: () => void;
  picker: ReturnType<typeof useGameFilesPicker>;
  dsj2Label: string;
  sourceCodeLabel: string;
}) {
  return (
    <div className="more-list">
      <GameFilesLabel
        className="row pixel-button file-label main-action"
        inputRef={picker.inputRef}
        onFiles={picker.onFiles}
      />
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
  initialMessage?: GameFilesNotice | null;
  originalCount: number;
  gameFiles: GameFiles;
  filesRemembered: boolean;
  onChooseFiles: (files: GameFiles) => Promise<GameFilesNotice | null>;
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
  const picker = useGameFilesPicker({ onChooseFiles, onForgetFiles });
  const shown = picker.message ?? initialMessage;
  const dsj2Label = `${UI_TEXT.more.dsj2} ${UI_TEXT.more.dsj2Site}: ${UI_TEXT.more.dsj2Label}`;
  const sourceCodeLabel = `${UI_TEXT.more.sourceCode} ${UI_TEXT.more.sourceCodeHost}: ${UI_TEXT.more.sourceCodeLabel}`;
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
            picker={picker}
            dsj2Label={dsj2Label}
            sourceCodeLabel={sourceCodeLabel}
          />
          <div className="more-messages">
            <FilesStatus
              gameFiles={gameFiles}
              originalCount={originalCount}
              filesRemembered={filesRemembered}
              onForget={picker.forget}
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
