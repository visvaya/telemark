import { useState } from "react";
import { COMPETITION_KINDS, type CompetitionKind } from "../game/competition";
import { useCompetition } from "./use-competition";
import type { SavedContest } from "../game/contest-save";
import type { HillChoice } from "../game/hill-choice";
import { withContest, type SaveData } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import type { Screen } from "./app-screen";
import { contestDescription, contestMenuLine, missingHillsMessage } from "./contest-description";
import type { ChosenContest } from "./competition-setup-screen";
import type { SetupFolds } from "./setup-parts";
import { CONTEST_FILE_MAX_BYTES, readContestFile } from "../storage/contest-file";
import { clearTurns, keepStoredUnlessTurns } from "./turns-route";

const refused = (message: string): ChosenContest => ({ kind: "refused", message });

/**
 * The competition being run, and the one kept in the save: the line that tells it, going on with it, and reading
 * a competition file.
 */
export function useKeptContest(
  show: (next: Screen) => void,
  save: SaveData,
  update: (next: (current: SaveData) => SaveData) => void,
  updateKeepingStored: (
    next: (current: SaveData) => SaveData,
    keep: (local: SaveData, stored: SaveData) => SaveData,
  ) => void,
  allHills: readonly HillChoice[],
) {
  // Another window may have put something else in its place meanwhile: the save read at the write decides.
  const dropTurns = (game: SavedContest) => updateKeepingStored(clearTurns(game), keepStoredUnlessTurns(game));
  const contest = useCompetition(
    show,
    save.settings.outfit,
    (kind, kept) => update((prev) => withContest(prev, kind, kept)),
    dropTurns,
  );
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const setupFolds: SetupFolds = {
    folded,
    expanded,
    onFold: (section) => setFolded((now) => ({ ...now, [section]: now[section] !== true })),
    onExpand: (list) => setExpanded((now) => ({ ...now, [list]: now[list] !== true })),
  };
  const kept = COMPETITION_KINDS.flatMap((kind) => {
    const saved = save.contests[kind];
    return saved === null
      ? []
      : [{ kind, line: contestDescription(saved, allHills), menuLine: contestMenuLine(saved, allHills) }];
  });
  /** Goes on with the kept competition; a message instead when this device lacks one of its hills. */
  const resumeKept = (kind: CompetitionKind): string | null => {
    const saved = save.contests[kind];
    if (saved === null) return null;
    return contest.resume(saved, allHills) ? null : missingHillsMessage(saved, allHills);
  };
  /** A chosen competition file: refused with the reason, or ready to go on with as a kept one is. */
  const readContest = async (file: File): Promise<ChosenContest> => {
    if (file.size > CONTEST_FILE_MAX_BYTES) return refused(UI_TEXT.competition.fileRefused.notContest);
    const text = await file.text().catch(() => null);
    if (text === null) return refused(UI_TEXT.fileNotRead);
    const read = readContestFile(text);
    if (!read.ok) return refused(UI_TEXT.competition.fileRefused[read.refusal]);
    const missing = missingHillsMessage(read.contest, allHills);
    if (missing !== null) return refused(missing);
    return {
      kind: "ready",
      contestKind: read.contest.settings.kind,
      go: () => contest.resume(read.contest, allHills),
    };
  };
  /** The line of what a new competition of the kind would replace; null for nothing. */
  const replacedBy = (kind: CompetitionKind): string | null => {
    const entry = kept.find((one) => one.kind === kind);
    return entry?.line ?? (save.unreadContests?.[kind] === undefined ? null : UI_TEXT.competition.keptUnreadable);
  };
  const replaced = { individual: replacedBy("individual"), team: replacedBy("team") };
  return { contest, kept, replaced, resumeKept, readContest, setupFolds, dropTurns };
}
