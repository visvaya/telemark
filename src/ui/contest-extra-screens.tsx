import { useEffect, useRef, type ReactElement } from "react";
import type { CompetitionKind, CompetitionSettings } from "../game/competition";
import type { HillChoice } from "../game/hill-choice";
import type { useCompetition } from "./use-competition";
import type { useKeptContest } from "./use-kept-contest";
import type { SaveData, Settings } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import type { Screen } from "./app-screen";
import type { Place } from "./competitor-edit-model";
import type { ChosenContest } from "./competition-setup-screen";
import { CompetitionSetupScreen } from "./competition-setup-screen";
import { CompetitorEditScreen, CompetitorOutfitScreen } from "./competitor-edit-screen";
import { savedHeading, savedWhere } from "./contest-description";
import { ContestLeaveScreen, ContestReplaceScreen, ContestResumeScreen } from "./contest-state-screens";
import type { SetupFolds } from "./setup-parts";
import { TeamEditScreen } from "./team-edit-screen";
import type { HistoryScreen } from "./back-history";

/** What the screens added by the redesigned setup take from the application. */
export interface ExtraContext {
  save: SaveData;
  hills: readonly HillChoice[];
  navigated: boolean;
  contest: ReturnType<typeof useCompetition>;
  dropResult: ReturnType<typeof useKeptContest>["dropResult"];
  replaced: Readonly<Record<CompetitionKind, string | null>>;
  setupFolds: SetupFolds;
  readContest: (file: File) => Promise<ChosenContest>;
  resumeKept: (kind: CompetitionKind) => string | null;
  onSettings: (change: Partial<Settings>) => void;
  back: () => void;
  navigate: (next: Screen) => void;
  askLeave: (returnScreen?: HistoryScreen, returnId?: string) => void;
  askReplace: (kind: CompetitionKind, go: () => void) => void;
  confirmReplace: () => void;
  keepSaved: (kind: CompetitionKind) => void;
  openPlayerEdit: (slot: number) => void;
  openRivalEdit: (slot: number) => void;
  openTeamEdit: (slot: number) => void;
  openRivalOutfit: (place: Place) => void;
  returnFocus: Partial<Record<HistoryScreen, string>>;
  /** Whether the browser keeps the save across visits. */
  saveKept: boolean;
  focusReturned: (screen: HistoryScreen) => void;
}

const focusFor = (c: ExtraContext, screen: HistoryScreen): string | null => c.returnFocus[screen] ?? null;

function setupScreen(screen: Extract<Screen, { kind: "contest-setup" }>, c: ExtraContext): ReactElement {
  const kind = screen.competitionKind;
  const settings: CompetitionSettings = { ...c.save.settings.competition, kind };
  return (
    <CompetitionSetupScreen
      kind={kind}
      hills={c.hills}
      records={c.save.records}
      playerOutfit={c.save.settings.outfit}
      settings={settings}
      onChange={(competition) => c.onSettings({ competition })}
      folds={c.setupFolds}
      onStart={(hills, chosen) => c.contest.start(hills, chosen, c.save.settings.pointsRule)}
      onBack={c.back}
      focusOnEntry={c.navigated}
      focusId={focusFor(c, "contest-setup")}
      onFocusReturned={() => c.focusReturned("contest-setup")}
      kept={c.replaced}
      onAskReplace={c.askReplace}
      onReadFile={c.readContest}
      focusPart={screen.focus}
      onEditPlayer={c.openPlayerEdit}
      onEditRival={c.openRivalEdit}
      onEditTeam={c.openTeamEdit}
    />
  );
}

/** Takes one step back from a screen that has nothing left to show: the resume screen of a removed competition. */
function StepBack({ onBack }: { onBack: () => void }): null {
  const stepped = useRef(false);
  useEffect(() => {
    if (stepped.current) return;
    stepped.current = true;
    onBack();
  }, [onBack]);
  return null;
}

function resumeScreen(screen: Extract<Screen, { kind: "contest-resume" }>, c: ExtraContext): ReactElement | null {
  const kind = screen.competitionKind;
  const saved = c.save.contests[kind];
  if (saved === null) return <StepBack onBack={c.back} />;
  return (
    <ContestResumeScreen
      kind={kind}
      saved={saved}
      hills={c.hills}
      onResume={() => c.resumeKept(kind)}
      onNew={() => c.navigate({ kind: "contest-setup", competitionKind: kind })}
      onBack={c.back}
      focusOnEntry={c.navigated}
      saveKept={c.saveKept}
    />
  );
}

function replaceScreen(screen: Extract<Screen, { kind: "contest-replace" }>, c: ExtraContext): ReactElement {
  const kind = screen.competitionKind;
  const saved = c.save.contests[kind];
  const where = saved === null ? (c.replaced[kind] ?? UI_TEXT.competition.keptUnreadable) : savedWhere(saved);
  const kept = saved === null ? where : [savedHeading(saved), where].join(UI_TEXT.punctuation.list);
  return (
    <ContestReplaceScreen
      title={UI_TEXT.competition.kinds[kind]}
      kept={kept}
      where={where}
      onConfirm={c.confirmReplace}
      onSaved={() => c.keepSaved(kind)}
      onBack={c.back}
      focusOnEntry={c.navigated}
      saveKept={c.saveKept}
    />
  );
}

function editorScreen(screen: Extract<Screen, { kind: "rival-edit" | "rival-outfit" }>, c: ExtraContext): ReactElement {
  const settings = c.save.settings.competition;
  if (screen.kind === "rival-edit") {
    return (
      <CompetitorEditScreen
        place={screen.place}
        settings={settings}
        playerOutfit={c.save.settings.outfit}
        onChange={(competition) => c.onSettings({ competition })}
        onEditOutfit={() => c.openRivalOutfit(screen.place)}
        onBack={c.back}
        focusOnEntry={c.navigated}
        focusId={focusFor(c, "rival-edit")}
        onFocusReturned={() => c.focusReturned("rival-edit")}
      />
    );
  }
  return (
    <CompetitorOutfitScreen
      place={screen.place}
      settings={settings}
      playerOutfit={c.save.settings.outfit}
      onChange={(competition) => c.onSettings({ competition })}
      onBack={c.back}
      focusOnEntry={c.navigated}
    />
  );
}

/** The screens of the redesigned setup, editors and leaving; null for every other screen. */
export function extraContestScreen(screen: Screen, c: ExtraContext): ReactElement | null {
  if (screen.kind === "contest-setup") return setupScreen(screen, c);
  if (screen.kind === "contest-resume") return resumeScreen(screen, c);
  if (screen.kind === "contest-replace") return replaceScreen(screen, c);
  if (screen.kind === "rival-edit" || screen.kind === "rival-outfit") return editorScreen(screen, c);
  if (screen.kind === "team-edit") {
    return (
      <TeamEditScreen
        slot={screen.slot}
        settings={c.save.settings.competition}
        playerOutfit={c.save.settings.outfit}
        onChange={(competition) => c.onSettings({ competition })}
        onBack={c.back}
        focusOnEntry={c.navigated}
      />
    );
  }
  if (screen.kind === "contest-leave") {
    const run = c.contest.run;
    if (!run) return null;
    return (
      <ContestLeaveScreen
        run={run}
        onBack={c.back}
        onLeave={c.contest.leave}
        onEnd={c.contest.finish}
        focusOnEntry={c.navigated}
        saveKept={c.saveKept}
      />
    );
  }
  return null;
}
