import { useEffect, type ReactElement } from "react";
import { JumpScreen } from "./jump-screen";
import type { PlayContext } from "./play-context";
import type { DrawRoomJump, RoomJumpInput } from "./rooms/room-jump";

function RoomJumpScreen({
  input: p,
  context: c,
  onShown,
}: {
  input: RoomJumpInput;
  context: PlayContext;
  onShown: (shown: boolean) => void;
}): ReactElement {
  useEffect(() => {
    onShown(true);
    return () => onShown(false);
  }, [onShown]);
  return (
    <JumpScreen
      key={p.key}
      hill={p.hill}
      record={c.save.records[p.hill.id]}
      recordSave={c.recordSave}
      settings={c.save.settings}
      onSettings={c.onSettings}
      onFinished={(result, recording) => c.onFinished(p.hill, result, recording, p.view.name)}
      onKeepJump={(jump) => c.keepJump(p.hill, jump, false)}
      hills={[]}
      records={c.save.records}
      onPickHill={() => undefined}
      onExit={p.view.onDone}
      onOpenReplays={() => undefined}
      focusOnEntry
      diagnostics={c.diagnostics}
      openingReplay={null}
      openingNote=""
      recordGhost={null}
      offline={c.offline}
      view={p.view}
      covered={p.covered}
      sounds={c.sounds}
      setEscapeAction={p.setEscapeAction}
    />
  );
}

/** The function the application gives the rooms to draw their jump screen, with its records and sounds. */
export function roomJumpDrawer(context: PlayContext, onShown: (shown: boolean) => void): DrawRoomJump {
  return (input) => <RoomJumpScreen key={input.key} input={input} context={context} onShown={onShown} />;
}
