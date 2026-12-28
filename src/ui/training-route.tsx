import { useCallback, useState, type ReactElement } from "react";
import type { HillChoice } from "../game/hill-choice";
import type { GameFiles } from "../storage/game-files-store";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { HillDetailsScreen, TrainingScreen, type RecordReplays, type TrainingFiles } from "./training-screen";
import type { HillGroup, TrainingPages } from "./training-hills";
import type { GameFilesNotice } from "./game-files-picker";
import type { ReplaySource } from "./jump-replay";
import { typeset } from "./typeset";

interface ReplayShelfView {
  readonly recordHillIds: ReadonlySet<string>;
  recordReplay: (hill: HillChoice) => ReplaySource | null;
}

interface Options {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  replays: ReplayShelfView;
  gameFiles: GameFiles;
  originalCount: number;
  filesRemembered: boolean;
  onChooseFiles: (files: GameFiles) => Promise<GameFilesNotice | null>;
  onForgetFiles: () => Promise<boolean>;
  showJump: (hill: HillChoice) => void;
  showReplay: (hill: HillChoice, replay: ReplaySource) => void;
  showHill: (hill: HillChoice) => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/**
 * The training screen's memory while the game is open: the page of each group, the last hill and the hill whose row
 * takes the focus when the phone returns from its details. It also prepares the props of the list and the details.
 */
export function useTrainingRoute(p: Options) {
  const [pages, setPages] = useState<TrainingPages>({ own: 0, original: 0 });
  const [lastHillId, setLastHillId] = useState<string | null>(null);
  const [focusHillId, setFocusHillId] = useState<string | null>(null);
  const onPage = useCallback((group: HillGroup, page: number) => setPages((now) => ({ ...now, [group]: page })), []);
  const onFocusHillDone = useCallback(() => setFocusHillId(null), []);
  const clearFocus = useCallback(() => setFocusHillId(null), []);
  const recordReplays: RecordReplays = {
    hillIds: p.replays.recordHillIds,
    onWatch: (hill) => {
      const replay = p.replays.recordReplay(hill);
      if (replay) p.showReplay(hill, replay);
      return replay ? null : typeset(UI_TEXT.replays.notTrue);
    },
  };
  const files: TrainingFiles = {
    gameFiles: p.gameFiles,
    originalCount: p.originalCount,
    filesRemembered: p.filesRemembered,
    onChooseFiles: p.onChooseFiles,
    onForgetFiles: p.onForgetFiles,
  };
  const list: ReactElement = (
    <TrainingScreen
      hills={p.hills}
      records={p.records}
      onPick={p.showJump}
      recordReplays={recordReplays}
      onBack={p.onBack}
      focusOnEntry={p.focusOnEntry}
      pages={pages}
      onPage={onPage}
      lastHillId={lastHillId}
      onLastHill={setLastHillId}
      focusHillId={focusHillId}
      onFocusHillDone={onFocusHillDone}
      onOpenHill={(hill) => {
        setLastHillId(hill.id);
        setFocusHillId(hill.id);
        p.showHill(hill);
      }}
      files={files}
    />
  );
  const details = (hill: HillChoice): ReactElement => (
    <HillDetailsScreen
      hill={hill}
      record={p.records[hill.id]}
      recordReplays={recordReplays}
      onPick={p.showJump}
      onBack={p.onBack}
      focusOnEntry={p.focusOnEntry}
    />
  );
  return { list, details, clearFocus };
}
