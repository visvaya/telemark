import type { ReactElement } from "react";
import type { Screen } from "./app-screen";
import type { PlayContext } from "./play-context";
import { ContestLeaveScreen } from "./contest-state-screens";
import { JumpScreen } from "./jump-screen";

/** The jump screen of a competition, and the question about leaving drawn over it while it asks. */
export function contestJumpScreen(screen: Screen, c: PlayContext): ReactElement | null {
  const jump = c.contest.jump;
  if (!jump || (screen.kind !== "contest-jump" && screen.kind !== "contest-leave")) return null;
  const hill = jump.hill;
  const covered = screen.kind === "contest-leave";
  const run = c.contest.run;
  const turns = run?.settings.turns === true;
  return (
    <>
      <div inert={covered}>
        <JumpScreen
          key={jump.key}
          hill={hill}
          record={c.save.records[hill.id]}
          recordSave={c.recordSave}
          settings={c.save.settings}
          onSettings={c.onSettings}
          onFinished={(result, recording) => {
            // A player's competition jump counts for the hill record as a training jump does; a computer's never.
            if (jump.contest.cpu !== null) return;
            c.contest.onPlayerResult(result);
            c.onFinished(hill, result, recording, jump.contest.holder);
          }}
          onKeepJump={(keptJump) => c.keepJump(hill, keptJump, false)}
          hills={c.hills}
          records={c.save.records}
          onPickHill={() => undefined}
          onExit={c.contest.leave}
          onOpenReplays={() => undefined}
          focusOnEntry={c.navigated}
          diagnostics={c.diagnostics}
          openingReplay={null}
          openingNote=""
          recordGhost={null}
          offline={c.offline}
          contest={{ ...jump.contest, onLeave: () => c.askLeave(undefined, undefined, turns) }}
          sounds={c.sounds}
          setEscapeAction={c.setEscapeAction}
          covered={covered}
        />
      </div>
      {covered && run && (
        <ContestLeaveScreen
          run={run}
          onBack={c.back}
          onLeave={c.contest.leave}
          onEnd={c.contest.finish}
          focusOnEntry={c.navigated}
          saveKept={c.saveKept}
        />
      )}
    </>
  );
}
