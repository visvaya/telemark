import { useCallback, useRef, useState } from "react";
import type { CompetitionKind } from "../game/competition";
import type { Screen } from "./app-screen";
import type { HistoryScreen } from "./back-history";
import type { Place } from "./competitor-edit-model";

/**
 * What the screens of a competition do besides showing it: go to another screen, ask before replacing a saved
 * competition, ask before leaving, open the editors, and keep the place of the focus across an editor.
 */
export function useContestFlow(show: (next: Screen) => void, resumeKept: (kind: CompetitionKind) => string | null) {
  const pendingReplace = useRef<{ kind: CompetitionKind; go: () => void } | null>(null);
  const [returnFocus, setReturnFocus] = useState<Partial<Record<HistoryScreen, string>>>({});
  const focusReturned = useCallback(
    (screen: HistoryScreen) => setReturnFocus((now) => ({ ...now, [screen]: undefined })),
    [],
  );
  const navigate = (next: Screen) => {
    setReturnFocus({});
    show(next);
  };
  const askLeave = (returnScreen?: HistoryScreen, returnId?: string) => {
    setReturnFocus(returnScreen === undefined || returnId === undefined ? {} : { [returnScreen]: returnId });
    show({ kind: "contest-leave" });
  };
  /** `returnTo` names the control that takes the focus when the question is left without an answer. */
  const askReplace = (
    kind: CompetitionKind,
    go: () => void,
    returnTo: Partial<Record<HistoryScreen, string>> = { "contest-setup": "contest-start" },
  ) => {
    pendingReplace.current = { kind, go };
    setReturnFocus(returnTo);
    show({ kind: "contest-replace", competitionKind: kind });
  };
  const confirmReplace = () => {
    const pending = pendingReplace.current;
    pendingReplace.current = null;
    setReturnFocus({});
    pending?.go();
  };
  const keepSaved = (kind: CompetitionKind) => {
    pendingReplace.current = null;
    setReturnFocus({});
    if (resumeKept(kind) !== null) show({ kind: "contest-resume", competitionKind: kind });
  };
  const openPlayerEdit = (slot: number) => {
    setReturnFocus((now) => ({ ...now, "contest-setup": `setup-player-${slot}` }));
    show({ kind: "rival-edit", place: { kind: "player", slot } });
  };
  const openRivalEdit = (slot: number) => {
    setReturnFocus((now) => ({ ...now, "contest-setup": `setup-rival-${slot}` }));
    show({ kind: "rival-edit", place: { kind: "cpu", slot } });
  };
  const openTeamEdit = (slot: number) => {
    setReturnFocus((now) => ({ ...now, "contest-setup": `setup-team-${slot}` }));
    show({ kind: "team-edit", slot });
  };
  const openRivalOutfit = (place: Place) => {
    setReturnFocus((now) => ({ ...now, "rival-edit": "rival-outfit-open" }));
    show({ kind: "rival-outfit", place });
  };
  return {
    navigate,
    askLeave,
    askReplace,
    confirmReplace,
    keepSaved,
    openPlayerEdit,
    openRivalEdit,
    openTeamEdit,
    openRivalOutfit,
    returnFocus,
    focusReturned,
  };
}
