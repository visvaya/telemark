import { useCallback, useRef, useState } from "react";
import type { CompetitionKind } from "../game/competition";
import type { Screen } from "./app-screen";
import type { HistoryScreen } from "./back-history";
import type { Place } from "./competitor-edit-model";

/** The resume screen, with whether the setup of turns asked the question that led to it. */
export type ResumeScreen = Extract<Screen, { kind: "contest-resume" }> & { fromTurns?: boolean };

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
  const askLeave = (returnScreen?: HistoryScreen, returnId?: string, turns = false) => {
    setReturnFocus(returnScreen === undefined || returnId === undefined ? {} : { [returnScreen]: returnId });
    show({ kind: "contest-leave", ...(turns ? { turns: true } : {}) });
  };
  const askReplace = (kind: CompetitionKind, go: () => void, turns = false) => {
    pendingReplace.current = { kind, go };
    setReturnFocus(turns ? { "turns-setup": "turns-start" } : { "contest-setup": "contest-start" });
    show({ kind: "contest-replace", competitionKind: kind, ...(turns ? { turns: true } : {}) });
  };
  const confirmReplace = () => {
    const pending = pendingReplace.current;
    pendingReplace.current = null;
    setReturnFocus({});
    pending?.go();
  };
  const keepSaved = (kind: CompetitionKind, turns = false, fromTurns = false) => {
    pendingReplace.current = null;
    setReturnFocus({});
    if (resumeKept(kind) !== null) {
      const next: ResumeScreen = {
        kind: "contest-resume",
        competitionKind: kind,
        ...(turns ? { turns: true } : {}),
        ...(fromTurns ? { fromTurns: true } : {}),
      };
      show(next);
    }
  };
  const openPlayerEdit = (slot: number, returnScreen: "contest-setup" | "turns-setup" = "contest-setup") => {
    const id = `${returnScreen === "turns-setup" ? "turns-player" : "setup-player"}-${slot}`;
    setReturnFocus((now) => ({ ...now, [returnScreen]: id }));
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
