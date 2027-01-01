import { useEffect, useRef, type ChangeEvent, type ReactElement, type RefObject } from "react";
import { participantCount, type CompetitionKind, type CompetitionSettings } from "../game/competition";
import { cupSchedule } from "../game/cup";
import type { HillChoice } from "../game/hill-choice";
import type { Outfit } from "../game/outfit";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { guardHeldPress } from "./held-key";
import { IndividualSetup } from "./individual-setup";
import { ScreenFrame } from "./screen-frame";
import { HillsSection, RulesSection } from "./setup-sections";
import type { SetupFolds } from "./setup-parts";
import { TeamSetup } from "./team-setup";
import { useFocusReturn } from "./use-focus-return";
import { useLatest } from "./use-latest";
import { useMediaQuery } from "./use-media-query";
import { useNote } from "./use-note";
import { useOnScreen } from "./use-on-screen";

const T = () => UI_TEXT.competition;
/** The notes that say why a competition cannot start; the start button is described by them. */
const NOBODY_ID = "contest-nobody";
const NO_HILL_ID = "contest-no-hill";
const SUMMARY_ID = "contest-summary";
const WIDE_QUERY = "(min-width: 768px)";

/** A chosen competition file: refused with the reason, or ready to go on with. */
export type ChosenContest =
  | { kind: "refused"; message: string }
  | { kind: "ready"; contestKind: CompetitionKind; go: () => void };

interface Props {
  kind: CompetitionKind;
  hills: readonly HillChoice[];
  /** The hill records kept on this device, by hill id. */
  records: Readonly<Record<string, HillRecord>>;
  /** The player's own colours, which their team wears until given colours of its own. */
  playerOutfit?: Outfit | undefined;
  settings: CompetitionSettings;
  onChange: (settings: CompetitionSettings) => void;
  /** Which lists of the setup are folded or opened; kept by the game while it is open. */
  folds: SetupFolds;
  /** Starts a competition on each of the hills, in this order. */
  onStart: (hills: HillChoice[], settings: CompetitionSettings) => void;
  onBack: () => void;
  focusOnEntry: boolean;
  /** The row or button that takes the focus when the screen returns from an editor; null otherwise. */
  focusId?: string | null;
  onFocusReturned?: () => void;
  /** The section whose heading takes the focus as the screen opens, in place of the screen's own. */
  focusPart?: "players" | "hills" | undefined;
  /** For each kind, the line of the competition a new one of it would replace; null when none is kept. */
  kept: Readonly<Record<CompetitionKind, string | null>>;
  /** Asks before a new competition or a file replaces the kept one of `kind`. */
  onAskReplace: (kind: CompetitionKind, go: () => void) => void;
  /** Reads a chosen competition file: why it cannot go on, or the way to go on with it. */
  onReadFile: (file: File) => Promise<ChosenContest>;
  onEditPlayer: (slot: number) => void;
  onEditRival: (slot: number) => void;
  onEditTeam: (slot: number) => void;
}

/** Focuses the heading of the named section as the screen opens, unless an editor is returning the focus. */
function usePartFocus(part: string | undefined, focusId: string | null): void {
  const pending = useRef(focusId === null ? part : undefined);
  useEffect(() => {
    if (pending.current === undefined) return;
    const heading = `[aria-labelledby="${pending.current}-title"] .fold-heading-button`;
    pending.current = undefined;
    const target = document.querySelector<HTMLElement>(heading);
    guardHeldPress(target);
    target?.focus();
  }, []);
}

/** The ticked hills' ids in the order of the list; none ticked yet shows the first hill ticked. */
const tickedIds = (hills: readonly HillChoice[], hillIds: readonly string[] | null): string[] =>
  cupSchedule(
    hillIds,
    hills.map((h) => h.id),
    false,
  );

/** Why the competition cannot start: the ids are what the start button is described by. */
function StartProblems({ nobody, noHill }: { nobody: boolean; noHill: boolean }) {
  return (
    <>
      {nobody && (
        <p className="note error" id={NOBODY_ID}>
          {T().nobody}
        </p>
      )}
      {noHill && (
        <p className="note error" id={NO_HILL_ID}>
          {T().noHill}
        </p>
      )}
    </>
  );
}

/** The load-from-file and back rows, with what a chosen file said. */
function SetupActions({
  fileMessage,
  onFile,
  onBack,
}: {
  fileMessage: string;
  onFile: (event: ChangeEvent<HTMLInputElement>) => void;
  onBack: () => void;
}) {
  return (
    <div className="contest-setup-actions">
      <label className="row pixel-button file-label contest-load">
        <span>{T().loadFromFile}</span>
        <input type="file" accept="application/json,.json" onChange={(e) => onFile(e)} />
      </label>
      <button type="button" className="row pixel-button" onClick={onBack}>
        {UI_TEXT.back}
      </button>
      <p className={fileMessage === "" ? "note" : "note error"} role="status">
        {fileMessage}
      </p>
    </div>
  );
}

/** The lead of the setup: what will be started and what kind of competition it is. */
function SetupLead({ kind }: { kind: CompetitionKind }) {
  const team = kind === "team";
  return (
    <div className="contest-setup-lead">
      <h2 className="screen-subtitle contest-setup-subtitle">{team ? T().teamSubtitle : T().soloSubtitle}</h2>
      <p className="note contest-setup-note">{team ? T().teamNote : T().soloNote}</p>
    </div>
  );
}

/** Listens for a file chosen in the setup and goes on with it, asking when it would replace a kept one. */
function useChosenFile(kept: Props["kept"], onReadFile: Props["onReadFile"], onAskReplace: Props["onAskReplace"]) {
  const [fileMessage, setFileMessage] = useNote("");
  const onScreen = useOnScreen();
  const latestKept = useLatest(kept);
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    // The same file may be chosen again after a change, also after a read that failed.
    input.value = "";
    const chosen = await onReadFile(file);
    if (!onScreen.current) return;
    setFileMessage(chosen.kind === "refused" ? chosen.message : "");
    if (chosen.kind !== "ready") return;
    if (latestKept.current[chosen.contestKind] !== null) onAskReplace(chosen.contestKind, chosen.go);
    else chosen.go();
  };
  return { fileMessage, onFile };
}

/** The start button in the bottom bar: what it starts, or why it cannot start. */
function StartButton({
  ready,
  noHill,
  summary,
  describedBy,
  buttonRef,
  onClick,
}: {
  ready: boolean;
  noHill: boolean;
  summary: string;
  describedBy: string;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onClick: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      id="contest-start"
      className="row pixel-button main-action"
      aria-disabled={!ready}
      aria-describedby={describedBy}
      onClick={onClick}
      ref={buttonRef}
    >
      <span>{T().start}</span>
      {!noHill && (
        <span className="row-value" id={SUMMARY_ID}>
          {summary}
        </span>
      )}
    </button>
  );
}

/** The setup of an individual or a team competition, the hills, who takes part and the rules. */
export function CompetitionSetupScreen({
  kind,
  hills,
  records,
  playerOutfit,
  settings,
  onChange,
  folds,
  onStart,
  onBack,
  focusOnEntry,
  focusId = null,
  onFocusReturned,
  focusPart,
  kept,
  onAskReplace,
  onReadFile,
  onEditPlayer,
  onEditRival,
  onEditTeam,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useFocusReturn(headingRef, focusOnEntry && focusPart === undefined, focusId, onFocusReturned);
  usePartFocus(focusPart, focusId);
  const startRef = useRef<HTMLButtonElement>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  const team = kind === "team";
  const choice = team ? settings.team : settings;
  const ticked = tickedIds(hills, choice.hillIds);
  const schedule = cupSchedule(
    ticked,
    hills.map((h) => h.id),
    choice.doubleCup,
  );
  const chooseHills = (change: Partial<Pick<CompetitionSettings, "hillIds" | "doubleCup">>) =>
    onChange(team ? { ...settings, team: { ...settings.team, ...change } } : { ...settings, ...change });
  const scheduled = schedule.flatMap((id) => hills.filter((h) => h.id === id));
  const nobody = !team && participantCount(settings) === 0;
  const noHill = scheduled.length === 0;
  const ready = !nobody && !noHill;
  const begin = () => {
    if (ready) onStart(scheduled, { ...settings, kind });
    // The question is gone with its button: the focus goes to the one that says why it cannot start.
    else startRef.current?.focus();
  };
  const start = ready
    ? () => {
        if (kept[kind] !== null) onAskReplace(kind, begin);
        else begin();
      }
    : undefined;
  const { fileMessage, onFile } = useChosenFile(kept, onReadFile, onAskReplace);
  // The summary says what the button starts; each reason it cannot start is linked too.
  const describedBy = [!noHill && SUMMARY_ID, nobody && NOBODY_ID, noHill && NO_HILL_ID].filter(Boolean).join(" ");
  const summary = team ? T().teamSummary(schedule.length) : T().summary(schedule.length);
  const changeSettings = (next: CompetitionSettings) => onChange({ ...next, kind });
  const actions = <SetupActions fileMessage={fileMessage} onFile={(e) => void onFile(e)} onBack={onBack} />;
  const hillsSection = (
    <HillsSection
      hills={hills}
      records={records}
      doubled={choice.doubleCup}
      ticked={ticked}
      wide={wide}
      view={folds}
      onChange={chooseHills}
    />
  );
  return (
    <ScreenFrame
      title={T().kinds[kind]}
      headingRef={headingRef}
      bottom={{
        action: (
          <StartButton
            ready={ready}
            noHill={noHill}
            summary={summary}
            describedBy={describedBy}
            buttonRef={startRef}
            onClick={start}
          />
        ),
      }}
    >
      <div className="contest-setup">
        <SetupLead kind={kind} />
        {team ? (
          <TeamColumns
            settings={settings}
            playerOutfit={playerOutfit}
            folds={folds}
            hills={hillsSection}
            onChange={changeSettings}
            problems={<StartProblems nobody={nobody} noHill={noHill} />}
            actions={actions}
            onEditTeam={onEditTeam}
          />
        ) : (
          <SoloColumns
            settings={settings}
            folds={folds}
            hills={hillsSection}
            wide={wide}
            onChange={changeSettings}
            problems={<StartProblems nobody={nobody} noHill={noHill} />}
            actions={actions}
            onEditPlayer={onEditPlayer}
            onEditRival={onEditRival}
          />
        )}
      </div>
    </ScreenFrame>
  );
}

/** The two columns of the individual setup: hills, people, rules and the actions on a computer. */
function SoloColumns({
  settings,
  folds,
  hills,
  wide,
  onChange,
  problems,
  actions,
  onEditPlayer,
  onEditRival,
}: {
  settings: CompetitionSettings;
  folds: SetupFolds;
  hills: ReactElement;
  wide: boolean;
  onChange: (settings: CompetitionSettings) => void;
  problems: ReactElement;
  actions: ReactElement;
  onEditPlayer: (slot: number) => void;
  onEditRival: (slot: number) => void;
}) {
  return (
    <div className="contest-setup-columns">
      <div className="contest-setup-col contest-solo-hills">{hills}</div>
      <div className="contest-setup-col contest-solo-people">
        <IndividualSetup
          settings={settings}
          folds={folds}
          wide={wide}
          onChange={onChange}
          onEditPlayer={onEditPlayer}
          onEditRival={onEditRival}
        />
      </div>
      <div className="contest-setup-col contest-solo-rules">
        <RulesSection settings={settings} team={false} view={folds} onChange={onChange} />
        {problems}
      </div>
      <div className="contest-setup-col contest-solo-actions">{actions}</div>
    </div>
  );
}

/** The two columns of the team setup: hills, and teams with their rules and actions. */
function TeamColumns({
  settings,
  playerOutfit,
  folds,
  hills,
  onChange,
  problems,
  actions,
  onEditTeam,
}: {
  settings: CompetitionSettings;
  playerOutfit: Outfit | undefined;
  folds: SetupFolds;
  hills: ReactElement;
  onChange: (settings: CompetitionSettings) => void;
  problems: ReactElement;
  actions: ReactElement;
  onEditTeam: (slot: number) => void;
}) {
  return (
    <div className="contest-setup-columns contest-team-columns">
      <div className="contest-setup-col contest-team-teams">
        <TeamSetup
          settings={settings}
          playerOutfit={playerOutfit}
          folds={folds}
          onChange={onChange}
          onEdit={onEditTeam}
        />
      </div>
      <div className="contest-setup-col contest-team-hills">{hills}</div>
      <div className="contest-setup-col contest-team-rules">
        <RulesSection settings={settings} team view={folds} onChange={onChange} />
        {problems}
        {actions}
      </div>
    </div>
  );
}
