import type { SavedContest } from "../game/contest-save";
import type { HillChoice } from "../game/hill-choice";
import type { OfflineState } from "../pwa/offline-state";
import type { RecordSave } from "../render/jump-view";
import type { BackAction } from "./back-action";
import type { ExtraContext } from "./contest-extra-screens";
import type { JumpRecording } from "./jump-replay";
import type { JumpResult } from "./jump-round";
import type { FinishedJump } from "./jump-runs";
import type { KeepOutcome } from "./use-replay-shelf";
import type { PageSounds } from "./use-sound-engine";

/** What the screens with a jump, and those of a competition and the challenge, take from the application. */
export interface PlayContext extends ExtraContext {
  recordSave: RecordSave;
  onFinished: (hill: HillChoice, result: JumpResult, recording: JumpRecording, holder?: string | number) => void;
  keepJump: (hill: HillChoice, jump: FinishedJump, opensFullScreen: boolean) => KeepOutcome;
  diagnostics: boolean;
  offline: OfflineState | null;
  sounds: PageSounds;
  setEscapeAction: (action: BackAction | null) => void;
  /** The result of a game of turns has been drawn: leaving it removes that game. */
  onTurnsResultDrawn: (game: SavedContest) => void;
}
