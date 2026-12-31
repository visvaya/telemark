import { useEffect, useRef } from "react";
import { competitionOf, isCup, type CompetitionRun } from "../game/competition-run";
import type { CompetitionKind } from "../game/competition";
import type { SavedContest } from "../game/contest-save";
import type { HillChoice } from "../game/hill-choice";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceRow } from "./abandon-question";
import { competitionTitle, resumeDescription, resumeHeading } from "./contest-description";
import { ScreenFrame } from "./screen-frame";
import { useEntryFocus } from "./use-entry-focus";
import { useNote } from "./use-note";

const T = () => UI_TEXT.competition;

/** What fits in the bottom bar of a state screen: the save on this device, or that nothing is stored. */
const saveBar = (saveKept: boolean) => ({
  name: UI_TEXT.screenBar.save,
  value: saveKept ? UI_TEXT.screenBar.onThisDevice : UI_TEXT.screenBar.notStored,
});

/** The screen of a kept competition: resume it, start a new one, or go back to the menu. */
export function ContestResumeScreen({
  kind,
  saved,
  hills,
  onResume,
  onNew,
  onBack,
  focusOnEntry,
  saveKept,
}: {
  kind: CompetitionKind;
  saved: SavedContest;
  hills: readonly HillChoice[];
  /** Goes on with the saved competition; says why it cannot instead. */
  onResume: () => string | null;
  onNew: () => void;
  onBack: () => void;
  focusOnEntry: boolean;
  /** Whether the browser keeps the save across visits. */
  saveKept: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const [message, setMessage] = useNote("");
  return (
    <ScreenFrame
      title={saved.settings.turns === true ? UI_TEXT.menu.multiplayer : T().kinds[kind]}
      headingRef={headingRef}
      bottom={saveBar(saveKept)}
    >
      <div className="contest-state">
        <h2 className="screen-subtitle contest-state-title">{resumeHeading(saved, hills)}</h2>
        <p className="note contest-state-line">{resumeDescription(saved, hills)}</p>
        <p className="note error" role="status">
          {message}
        </p>
        <div className="contest-state-actions">
          <button
            type="button"
            className="row pixel-button main-action"
            onClick={() => {
              const refused = onResume();
              if (refused !== null) setMessage(refused);
            }}
          >
            {T().resume}
          </button>
          <ChoiceRow label={T().newCompetition} note={T().newCompetitionNote} onClick={onNew} />
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The question before a new competition replaces the saved one; the safe answer is at the cursor. */
export function ContestReplaceScreen({
  title,
  kept,
  where,
  onConfirm,
  onSaved,
  onBack,
  focusOnEntry,
  saveKept,
}: {
  /** The mode of the competition the question starts, named above it. */
  title: string;
  /** The saved competition as the question names it, with its place. */
  kept: string;
  /** The shorter line of the same save ("4 z 13"). */
  where: string;
  onConfirm: () => void;
  onSaved: () => void;
  onBack: () => void;
  focusOnEntry: boolean;
  /** Whether the browser keeps the save across visits. */
  saveKept: boolean;
}) {
  const noRef = useRef<HTMLButtonElement>(null);
  useEntryFocus(noRef, focusOnEntry);
  return (
    <ScreenFrame title={title} bottom={saveBar(saveKept)}>
      <div className="contest-state" role="group" aria-labelledby="replace-question-title">
        <h2 className="screen-subtitle contest-state-title" id="replace-question-title">
          {T().replaceTitle}
        </h2>
        <p className="note contest-state-line">{T().replaceQuestion(kept)}</p>
        <div className="contest-state-actions">
          <ChoiceRow label={T().replaceYes} note={T().replaceDelete(where)} onClick={onConfirm} />
          <ChoiceRow label={T().replaceNo} note={kept} main buttonRef={noRef} onClick={onSaved} />
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

/** The title and the line of the competition that the leaving question talks about. */
function leaveText(run: CompetitionRun): { title: string; line: string } {
  const state = competitionOf(run);
  const title = competitionTitle(state.team !== undefined, isCup(run), run.settings.turns === true);
  const hill = UI_TEXT.hillLabel(run.hill.name, run.hill.kPointM);
  const place = isCup(run)
    ? T().keptCompetition(run.cup.index + 1, run.cup.schedule.length)
    : state.finished
      ? T().finalTitle
      : T().round(state.round);
  return { title, line: [hill, place].join(UI_TEXT.punctuation.list) };
}

/** The question before leaving a competition: back to it, leave with it saved, or end and remove it. */
export function ContestLeaveScreen({
  run,
  onBack,
  onLeave,
  onEnd,
  focusOnEntry,
  saveKept,
}: {
  run: CompetitionRun;
  onBack: () => void;
  onLeave: () => void;
  onEnd: () => void;
  focusOnEntry: boolean;
  /** Whether the browser keeps the save across visits. */
  saveKept: boolean;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);
  useEntryFocus(backRef, focusOnEntry);
  // Escape is the safe answer: it returns to the pause menu behind the question, as the back button there does.
  // A key coming again before the screen has left changes nothing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat || event.defaultPrevented) return;
      if (event.altKey || event.ctrlKey || event.metaKey || leaving.current) return;
      leaving.current = true;
      onBack();
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, [onBack]);
  const { title, line } = leaveText(run);
  return (
    <ScreenFrame title={title} bottom={saveBar(saveKept)}>
      <div className="contest-state" role="group" aria-labelledby="leave-question-title">
        <h2 className="screen-subtitle contest-state-title" id="leave-question-title">
          {T().abandonQuestion}
        </h2>
        <p className="note contest-state-line">{line}</p>
        <div className="contest-state-actions">
          <button type="button" className="row pixel-button main-action" ref={backRef} onClick={onBack}>
            {T().abandonBack}
          </button>
          <ChoiceRow label={T().abandonLeave} note={T().abandonLeaveNote} onClick={onLeave} />
          <ChoiceRow label={T().abandonEnd} note={T().abandonEndNote} onClick={onEnd} />
        </div>
      </div>
    </ScreenFrame>
  );
}
