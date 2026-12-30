import { useRef, type ChangeEvent, type RefObject } from "react";
import type { GameFiles } from "../storage/game-files-store";
import { UI_TEXT } from "../text/ui-text";
import { useFocusRescue } from "./use-focus-rescue";
import { useNote } from "./use-note";

/** What the game says after the player chose or forgot files: a text and whether it reports a failure. */
export interface GameFilesNotice {
  readonly text: string;
  readonly error: boolean;
}

/** Reads the two files of the original game out of the chosen ones; undefined for a file not among them. */
async function bytesOf(files: readonly File[], name: string): Promise<Uint8Array | undefined> {
  const file = files.find((f) => f.name.toLowerCase() === name);
  return file ? new Uint8Array(await file.arrayBuffer()) : undefined;
}

interface PickerProps {
  onChooseFiles: (files: GameFiles) => Promise<GameFilesNotice | null>;
  onForgetFiles: () => Promise<boolean>;
}

/**
 * The choosing of the DSJ2 files, shared by the screens that offer it: the label over the unseen file input, the
 * message of what became of the chosen files, and forgetting the remembered ones.
 */
export function useGameFilesPicker({ onChooseFiles, onForgetFiles }: PickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useNote<GameFilesNotice | null>(null);
  const rescueFocus = useFocusRescue();
  const read = async (files: readonly File[]) => {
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
  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    // The same files chosen again must still raise a change.
    input.value = "";
    if (files.length > 0) void read(files);
  };
  const forget = () => {
    // The button goes with the files it forgets: the focus goes to the choice of new ones.
    rescueFocus(() => inputRef.current);
    void onForgetFiles().then((removed) =>
      setMessage({ text: removed ? UI_TEXT.menu.filesForgotten : UI_TEXT.menu.filesNotForgotten, error: !removed }),
    );
  };
  return { inputRef, onFiles, message, forget };
}

/** The row that opens the file picker of DSJ2's Dsj.exe and Dsj.dat. */
export function GameFilesLabel({
  inputRef,
  onFiles,
  className,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  onFiles: (event: ChangeEvent<HTMLInputElement>) => void;
  className: string;
}) {
  return (
    <label className={className}>
      {UI_TEXT.menu.loadFiles}
      {/* No accept filter: iOS does not know .dat and greys such files out. The names are checked instead. */}
      <input type="file" multiple ref={inputRef} onChange={onFiles} />
    </label>
  );
}

/** What the remembered files gave: how many hills, whether they are kept across visits, and the way to forget them. */
export function FilesStatus({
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
