import type { HillChoice } from "../game/hill-choice";
import type { OfflineState } from "../pwa/offline-state";
import type { RecordSave } from "../render/jump-view";
import type { SaveData, Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { ChallengeScreen } from "./challenge-screen";
import { ChallengeExit, useChallengeStage, type JumpView } from "./challenge-exit";
import type { ReplaySource, JumpRecording } from "./jump-replay";
import type { JumpResult } from "./jump-round";
import type { FinishedJump } from "./jump-runs";
import { JumpScreen } from "./jump-screen";
import type { BackAction } from "./back-action";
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

type ChallengeJumpScreen = Extract<ChallengeRouteScreen, { kind: "challenge-jump" }>;

/** One attempt of the daily challenge: its jump screen and what leaving it costs. */
function ChallengeJump(props: Props & { screen: ChallengeJumpScreen }) {
  const { screen, challenge, save, recordSave, onSettings, onFinished, keepJump, show, navigated } = props;
  const { hill, jump } = screen;
  const done = () => show({ kind: "challenge" });
  const jumpHooks = challenge.jumpHooks(jump, done);
  const run = useChallengeStage({ hooks: jumpHooks });
  const view: JumpView = {
    hooks: run.hooks,
    name: jump.name,
    onDone: done,
    nowPlaying: UI_TEXT.nowPlaying.challenge(UI_TEXT.hillLabel(hill.name, hill.kPointM)),
    exit: <ChallengeExit stage={run.stage} onDone={done} />,
  };
  return (
    <JumpScreen
      hill={hill}
      record={save.records[hill.id]}
      recordSave={recordSave}
      settings={save.settings}
      onSettings={onSettings}
      // The jump counts for the hill record on this device under the name it has in the table.
      onFinished={(result, recording) => onFinished(hill, result, recording, jump.name)}
      onKeepJump={(kept) => keepJump(hill, kept)}
      hills={[]}
      records={save.records}
      onPickHill={() => undefined}
      onExit={done}
      onOpenReplays={() => undefined}
      focusOnEntry={navigated}
      diagnostics={props.diagnostics}
      openingReplay={null}
      openingNote=""
      recordGhost={null}
      offline={props.offline}
      view={view}
      sounds={props.sounds}
      setEscapeAction={props.setEscapeAction}
    />
  );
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
  return <ChallengeJump key={screen.jump.attempt} {...props} screen={screen} />;
}
