import { useId, useState, type ReactNode } from "react";
import { UI_TEXT } from "../text/ui-text";
import type { JumpHooks } from "./challenge-run";

/**
 * A jump whose view brings its own hooks, the name on the picture, the way on after it, the text of what is
 * playing, the way out in the menu and a node drawn over the picture.
 */
export interface JumpView {
  hooks: JumpHooks;
  name: string;
  onDone: () => void;
  /** The text the system shows as playing. */
  nowPlaying: string;
  /** The way out shown in the menu. */
  exit: ReactNode;
  /** A node drawn over the picture; absent for none. */
  overlay?: ReactNode;
}

/** Whether leaving the jump now still costs nothing, costs the attempt, or comes after its result. */
type Stage = "free" | "used" | "scored";

/** The hooks of the jump, watched for what leaving it would cost. */
export function useChallengeStage(view: { hooks: JumpHooks }) {
  const [stage, setStage] = useState<Stage>("free");
  const hooks: JumpHooks = {
    ...view.hooks,
    onUsed: () => {
      setStage("used");
      view.hooks.onUsed();
    },
    onScored: (result, inputs) => {
      setStage("scored");
      view.hooks.onScored(result, inputs);
    },
  };
  return { stage, hooks };
}

/** The way out of a jump of the challenge, with what it costs at this moment. */
export function ChallengeExit({ stage, onDone }: { stage: Stage; onDone: () => void }) {
  const costId = useId();
  // The cost stands before the button: the last thing of a long menu would be below the screen of a phone.
  return (
    <>
      <p className="note" id={costId}>
        {UI_TEXT.challenge.leave[stage]}
      </p>
      <button type="button" className="row pixel-button" aria-describedby={costId} onClick={onDone}>
        {UI_TEXT.challenge.backToChallenge}
      </button>
    </>
  );
}
