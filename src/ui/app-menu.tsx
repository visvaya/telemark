import type { ReactElement, ReactNode } from "react";
import type { CompetitionKind } from "../game/competition";
import type { LanguageChoice, SaveData, Settings } from "../storage/save-data";
import type { LanguageId } from "../text/language";
import type { Screen } from "./app-screen";
import type { BackAction } from "./back-action";
import type { DrawRoomJump } from "./rooms/room-jump";
import { MenuScreen, type MenuScreenTarget } from "./menu-screen";
import { RoomsLoader } from "./rooms-loader";
import type { OfflineSupportView } from "./use-offline-state";

/** The main menu of the game, with its kept competitions and the way to every other screen. */
export function menuScreen(p: {
  filesMessage: { text: string; error: boolean } | null;
  persistent: boolean;
  replaysNotStored: boolean;
  offline: OfflineSupportView;
  save: SaveData;
  onSettings: (change: Partial<Settings>) => void;
  training: { clearFocus: () => void };
  navigated: boolean;
  open: (next: MenuScreenTarget, kind?: CompetitionKind) => void;
  kept: readonly { kind: CompetitionKind; line: string }[];
  language: { value: LanguageChoice; failed: boolean; onChange: (choice: LanguageChoice) => void };
  updateDeferred: boolean;
  deferUpdate: () => void;
}): ReactElement {
  return (
    <MenuScreen
      initialMessage={p.filesMessage}
      persistent={p.persistent}
      replaysNotStored={p.replaysNotStored}
      offline={p.offline}
      onOpen={(next, kind) => {
        if (next === "hills") p.training.clearFocus();
        p.open(next, kind);
      }}
      kept={p.kept}
      focusOnEntry={p.navigated}
      language={p.language}
      updateDeferred={p.updateDeferred}
      onDeferUpdate={p.deferUpdate}
    />
  );
}

/** The loader of the multiplayer screens, in the main bundle. */
export function roomsScreen(p: {
  screen: Extract<Screen, { kind: "rooms" }>;
  save: SaveData;
  update: (next: (current: SaveData) => SaveData) => void;
  setEscapeAction: (action: BackAction | null) => void;
  show: (next: Screen) => void;
  navigated: boolean;
  language: LanguageId;
  drawJump: DrawRoomJump;
  turnsKept: boolean;
  onTurns: () => void;
  onResumeTurns: () => string | null;
  updateNotice: ReactNode;
}): ReactElement {
  return (
    <RoomsLoader
      save={p.save}
      halfMetres={p.save.settings.halfMetreDistances}
      update={p.update}
      drawJump={p.drawJump}
      join={p.screen.join ?? null}
      onExit={() => p.show({ kind: "menu" })}
      setEscapeAction={p.setEscapeAction}
      focusOnEntry={p.navigated}
      language={p.language}
      turnsKept={p.turnsKept}
      onTurns={p.onTurns}
      onResumeTurns={p.onResumeTurns}
      updateNotice={p.updateNotice}
    />
  );
}
