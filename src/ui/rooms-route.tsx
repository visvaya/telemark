import type { ReactElement } from "react";
import type { SaveData } from "../storage/save-data";
import { isTurns } from "../game/turns";
import { UI_LANGUAGE } from "../text/ui-text";
import { roomsScreen } from "./app-menu";
import { NewerReleaseNotice } from "./offline-notice";
import type { Screen } from "./app-screen";
import type { PlayContext } from "./play-context";
import { roomJumpDrawer } from "./room-jump-screen";
import type { UpdateControls } from "./use-offline-state";

/** The rooms screens, with the function that draws their jump from this application's context. */
export function roomsRoute(
  screen: Extract<Screen, { kind: "rooms" }>,
  context: PlayContext,
  update: (next: (current: SaveData) => SaveData) => void,
  show: (next: Screen) => void,
  onJumpShown: (shown: boolean) => void,
  updates: UpdateControls | null,
): ReactElement {
  const onTurns = () => {
    context.onSettings({ competition: { ...context.save.settings.competition, kind: "individual" } });
    context.navigate({ kind: "turns-setup" });
  };
  return roomsScreen({
    screen,
    save: context.save,
    update,
    setEscapeAction: context.setEscapeAction,
    show,
    navigated: context.navigated,
    language: UI_LANGUAGE,
    drawJump: roomJumpDrawer(context, onJumpShown),
    turnsKept: isTurns(context.save.contests.individual),
    onTurns,
    onResumeTurns: () => context.resumeKept("individual"),
    updateNotice: <NewerReleaseNotice offline={{ state: context.offline, updates }} />,
  });
}
