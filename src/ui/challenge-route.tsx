import type { HillChoice } from "../game/hill-choice";
import type { OfflineState } from "../pwa/offline-state";
import type { RecordSave } from "../render/jump-view";
import type { SaveData, Settings } from "../storage/save-data";
import { ChallengeScreen } from "./challenge-screen";
import type { ReplaySource, JumpRecording } from "./jump-replay";
import type { JumpResult } from "./jump-round";
import type { FinishedJump } from "./jump-runs";
import { JumpScreen, type BackAction } from "./jump-screen";
import type { Challenge, ChallengeJumpRef } from "./use-challenge";
import type { UpdateControls } from "./use-offline-state";
import type { KeepOutcome } from "./use-replay-shelf";
import type { PageSounds } from "./use-sound-engine";

/** The screens of the daily challenge: its own, and its jumps. */
export type ChallengeRouteScreen =
  | { kind: "challenge" }
  | { kind: "challenge-jump"; hill: HillChoice; jump: ChallengeJumpRef };

interface Props {
  screen: ChallengeRouteScreen;
  challenge: Challenge;
  save: SaveData;
  recordSave: RecordSave;
  onSettings: (change: Partial<Settings>) => void;
  onFinished: (hill: HillChoice, result: JumpResult, recording: JumpRecording, holder?: string | number) => void;
  keepJump: (hill: HillChoice, jump: FinishedJump) => KeepOutcome;
  show: (
    next: ChallengeRouteScreen | { kind: "jump"; hill: HillChoice; replay: ReplaySource; fromChallenge: true },
  ) => void;
  navigated: boolean;
  diagnostics: boolean;
  offline: OfflineState | null;
  updates: UpdateControls | null;
  sounds: PageSounds;
  back: () => void;
  /** Goes to the training hills when the challenge cannot reach its server. */
  onTraining: () => void;
  setEscapeAction: (action: BackAction | null) => void;
}

export function ChallengeRoute(props: Props) {
  const { screen, challenge, save, show } = props;
  if (screen.kind === "challenge") {
    return (
      <ChallengeScreen
        challenge={challenge}
        halfMetres={save.settings.halfMetreDistances}
        offline={{ state: props.offline, updates: props.updates }}
        onJump={(hill, { day, id, seed, askedAtMs, attemptsLeft }, name) =>
          show({
            kind: "challenge-jump",
            hill,
            jump: { day, attempt: id, seed, name, askedAtMs, attemptsLeft },
          })
        }
        onWatch={({ hill, replay }) => show({ kind: "jump", hill, replay, fromChallenge: true })}
        onBack={props.back}
        onTraining={props.onTraining}
        focusOnEntry={props.navigated}
      />
    );
  }
  const { hill, jump } = screen;
  const done = () => show({ kind: "challenge" });
  return (
    <JumpScreen
      key={jump.attempt}
      hill={hill}
      record={save.records[hill.id]}
      recordSave={props.recordSave}
      settings={save.settings}
      onSettings={props.onSettings}
      // The jump counts for the hill record on this device under the name it has in the table.
      onFinished={(result, recording) => props.onFinished(hill, result, recording, jump.name)}
      onKeepJump={(kept) => props.keepJump(hill, kept)}
      hills={[]}
      records={save.records}
      onPickHill={() => undefined}
      onExit={done}
      onOpenReplays={() => undefined}
      focusOnEntry={props.navigated}
      diagnostics={props.diagnostics}
      openingReplay={null}
      openingNote=""
      recordGhost={null}
      offline={props.offline}
      challenge={{ hooks: challenge.jumpHooks(jump, done), name: jump.name, onDone: done }}
      sounds={props.sounds}
      setEscapeAction={props.setEscapeAction}
    />
  );
}
