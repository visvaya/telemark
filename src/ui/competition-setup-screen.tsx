import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  COMPETITION_KINDS,
  DISQUALIFICATION_RULES,
  participantCount,
  type CompetitionKind,
  type CompetitionSettings,
} from "../game/competition";
import { RIVALS } from "../game/competition-rivals";
import { cupSchedule } from "../game/cup";
import type { HillChoice } from "../game/hill-choice";
import type { Outfit } from "../game/outfit";
import { RIVAL_LANDINGS } from "../game/rival-landing";
import type { HillRecord } from "../storage/save-data";
import { formatDistance } from "./number-text";
import { UI_TEXT } from "../text/ui-text";
import { FlagIcon } from "./flag-icon";
import { RecordText } from "./record-text";
import { Check, LevelSelect, RuleChoice } from "./setup-controls";
import { TeamSetup } from "./team-setup";
import { useEntryFocus } from "./use-entry-focus";
import { useLatest } from "./use-latest";
import { useNote } from "./use-note";
import { useOnScreen } from "./use-on-screen";

const T = () => UI_TEXT.competition;
/** The notes that say why a competition cannot start; the start button is described by them. */
const NOBODY_ID = "contest-nobody";
const NO_HILL_ID = "contest-no-hill";

interface Props {
  hills: readonly HillChoice[];
  /** The hill records kept on this device, by hill id. */
  records: Readonly<Record<string, HillRecord>>;
  /** The player's own colours, which their team wears until given colours of its own. */
  playerOutfit?: Outfit | undefined;
  settings: CompetitionSettings;
  onChange: (settings: CompetitionSettings) => void;
  /** Starts a competition on each of the hills, in this order. */
  onStart: (hills: HillChoice[]) => void;
  onBack: () => void;
  focusOnEntry: boolean;
  /** For each kind, the line of the competition a new one of it would replace; null when none is kept. */
  kept: Readonly<Record<CompetitionKind, string | null>>;
  /** Reads a chosen competition file: why it cannot go on, or the way to go on with it. */
  onReadFile: (file: File) => Promise<ChosenContest>;
}

/** A chosen competition file: refused with the reason, or ready to go on with. */
export type ChosenContest =
  | { kind: "refused"; message: string }
  | { kind: "ready"; contestKind: CompetitionKind; go: () => void };

/**
 * Before a new competition replaces the kept one: the question, with the focus on its safe answer; answered no, the
 * focus goes back to the start button.
 */
function ReplaceQuestion({ kept, onYes, onNo }: { kept: string; onYes: () => void; onNo: () => void }) {
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => noRef.current?.focus(), []);
  return (
    <div className="tilt-question" role="group" aria-labelledby="replace-question-text">
      <p className="note" id="replace-question-text">
        {T().replaceQuestion(kept)}
      </p>
      <button type="button" className="pixel-button" onClick={onYes}>
        {T().replaceYes}
      </button>
      <button type="button" className="pixel-button" ref={noRef} onClick={onNo}>
        {T().replaceNo}
      </button>
    </div>
  );
}

/** The ticked hills' ids in the order of the list; none ticked yet shows the first hill ticked. */
const tickedIds = (hills: readonly HillChoice[], hillIds: readonly string[] | null): string[] =>
  cupSchedule(
    hillIds,
    hills.map((h) => h.id),
    false,
  );

const replaced = <T,>(list: readonly T[], at: number, value: T): T[] => list.map((v, i) => (i === at ? value : v));

/** One group of hills, each with its box, under a small heading when there are two groups. */
function HillGroup({
  title,
  hills,
  records,
  ticked,
  onTick,
}: {
  title: string | null;
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  ticked: readonly string[];
  onTick: (id: string, on: boolean) => void;
}) {
  if (hills.length === 0) return null;
  return (
    <div className="contest-hill-group">
      {title !== null && <h3 className="contest-hill-group-title">{title}</h3>}
      {hills.map((h) => {
        const record = records[h.id];
        return (
          <Check
            key={h.id}
            label={
              <>
                <FlagIcon country={h.country} /> <span className="hill-item-name">{h.name}</span>{" "}
                <span className="hill-item-k">{UI_TEXT.hills.kPoint(h.kPointM)}</span>
              </>
            }
            note={record === undefined ? undefined : <RecordText distance={formatDistance(record.distanceM, false)} />}
            checked={ticked.includes(h.id)}
            onChange={(on) => onTick(h.id, on)}
          />
        );
      })}
    </div>
  );
}

/** The hills and the double cup, which individual and team competitions each choose for themselves. */
type HillsSettings = Pick<CompetitionSettings, "hillIds" | "doubleCup">;

/** The hills of the competitions, own and original apart, with the buttons for the whole list and the double cup. */
function HillsChoice({
  hills,
  records,
  doubled,
  ticked,
  onChange,
}: {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  doubled: boolean;
  ticked: readonly string[];
  onChange: (change: Partial<HillsSettings>) => void;
}) {
  const tick = (id: string, on: boolean) => {
    const next = on ? [...ticked, id] : ticked.filter((t) => t !== id);
    onChange({ hillIds: hills.map((h) => h.id).filter((h) => next.includes(h)) });
  };
  const own = hills.filter((h) => h.source === "own");
  const original = hills.filter((h) => h.source === "original");
  const grouped = own.length > 0 && original.length > 0;
  return (
    <section className="settings-group" aria-labelledby="contest-hill">
      <h2 className="hill-section-title" id="contest-hill">
        {T().hills}
      </h2>
      <div className="contest-hill-actions">
        <button type="button" className="pixel-button" onClick={() => onChange({ hillIds: hills.map((h) => h.id) })}>
          {T().selectAllHills}
        </button>
        <button type="button" className="pixel-button" onClick={() => onChange({ hillIds: [] })}>
          {T().clearHills}
        </button>
      </div>
      <HillGroup title={grouped ? T().ownHills : null} hills={own} records={records} ticked={ticked} onTick={tick} />
      <HillGroup
        title={grouped ? T().originalHills : null}
        hills={original}
        records={records}
        ticked={ticked}
        onTick={tick}
      />
      <Check label={T().doubleCup} checked={doubled} onChange={(doubleCup) => onChange({ doubleCup })} />
      <p className="note contest-hill-note">{T().doubleCupNote(doubled)}</p>
    </section>
  );
}

/** The computer jumpers, each with its box and level, and whether their jumps are watched. */
function RivalsChoice({
  settings,
  onChange,
}: {
  settings: CompetitionSettings;
  onChange: (settings: CompetitionSettings) => void;
}) {
  return (
    <section className="settings-group" aria-labelledby="contest-cpus">
      <h2 className="hill-section-title" id="contest-cpus">
        {T().cpus}
      </h2>
      <ul className="contest-rivals">
        {settings.cpus.map((cpu, i) => {
          const rival = RIVALS[i];
          if (!rival) return null;
          return (
            <li key={rival.name} className={cpu.on ? "contest-rival" : "contest-rival contest-rival-off"}>
              <Check
                label={
                  <>
                    <FlagIcon country={rival.country} /> {rival.name}
                  </>
                }
                checked={cpu.on}
                onChange={(on) => onChange({ ...settings, cpus: replaced(settings.cpus, i, { ...cpu, on }) })}
              />
              <LevelSelect
                name={rival.name}
                value={cpu.level}
                onChange={(level) => onChange({ ...settings, cpus: replaced(settings.cpus, i, { ...cpu, level }) })}
              />
            </li>
          );
        })}
      </ul>
      <Check
        label={T().watchCpu}
        checked={settings.watchCpu}
        onChange={(watchCpu) => onChange({ ...settings, watchCpu })}
      />
    </section>
  );
}

/** The players and computer jumpers of an individual competition. */
function IndividualSetup({
  settings,
  onChange,
}: {
  settings: CompetitionSettings;
  onChange: (settings: CompetitionSettings) => void;
}) {
  return (
    <>
      <section className="settings-group" aria-labelledby="contest-players">
        <h2 className="hill-section-title" id="contest-players">
          {T().players}
        </h2>
        <div className="contest-slots">
          {settings.players.map((on, i) => (
            <Check
              // oxlint-disable-next-line react/no-array-index-key -- the places are fixed, eight of them
              key={i}
              label={T().playerName(i + 1)}
              checked={on}
              onChange={(next) => onChange({ ...settings, players: replaced(settings.players, i, next) })}
            />
          ))}
        </div>
      </section>
      <RivalsChoice settings={settings} onChange={onChange} />
    </>
  );
}

/** What waits for the answer to the question: the start of the setup as it is then, or a chosen file. */
type Pending = { kind: "start" } | { kind: "file"; contestKind: CompetitionKind; go: () => void };

/**
 * What starts a competition while another of its kind is kept: the question first. Also reads a chosen competition
 * file, which goes on as a kept one does once the question is answered. `begin` starts the setup as it is when it is
 * called, so a change made while the question shows counts, and so does its kind.
 */
function useReplacing(
  kept: Props["kept"],
  setupKind: CompetitionKind,
  onReadFile: (file: File) => Promise<ChosenContest>,
  begin: () => void,
) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [fileMessage, setFileMessage] = useNote("");
  const onScreen = useOnScreen();
  // A file read slowly goes on with the competition kept by then, not the one kept when it was chosen.
  const keptNow = useLatest(kept);
  const kindOf = (what: Pending) => (what.kind === "start" ? setupKind : what.contestKind);
  const go = (what: Pending) => (what.kind === "start" ? begin() : what.go());
  /** Goes on at once without a kept competition, else after the question. */
  const replacing = (what: Pending) => (keptNow.current[kindOf(what)] === null ? go(what) : setPending(what));
  const answerYes = () => {
    setPending(null);
    if (pending) go(pending);
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    // The same file may be chosen again after a change, also after a read that failed.
    input.value = "";
    const chosen = await onReadFile(file);
    if (!onScreen.current) return;
    setFileMessage(chosen.kind === "refused" ? chosen.message : "");
    if (chosen.kind === "ready") replacing({ kind: "file", contestKind: chosen.contestKind, go: chosen.go });
  };
  const asked = pending === null ? null : kept[kindOf(pending)];
  // Nothing of the chosen kind to replace: the question is dropped, so it does not come back by itself.
  if (pending !== null && asked === null) setPending(null);
  return { asked, setPending, replacing, answerYes, fileMessage, onFile };
}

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

/**
 * The setup of a competition: individual or team, the hills, who takes part, and whether the computer jumpers are
 * watched.
 */
export function CompetitionSetupScreen({
  hills,
  records,
  playerOutfit,
  settings,
  onChange,
  onStart,
  onBack,
  focusOnEntry,
  kept,
  onReadFile,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const startRef = useRef<HTMLButtonElement>(null);
  const team = settings.kind === "team";
  const choice: HillsSettings = team ? settings.team : settings;
  const ticked = tickedIds(hills, choice.hillIds);
  const schedule = cupSchedule(
    ticked,
    hills.map((h) => h.id),
    choice.doubleCup,
  );
  const chooseHills = (change: Partial<HillsSettings>) =>
    onChange(team ? { ...settings, team: { ...settings.team, ...change } } : { ...settings, ...change });
  const scheduled = schedule.flatMap((id) => hills.filter((h) => h.id === id));
  const nobody = !team && participantCount(settings) === 0;
  const noHill = scheduled.length === 0;
  const ready = !nobody && !noHill;
  const begin = () => {
    if (ready) onStart(scheduled);
    // The question is gone with its button: the focus goes to the one that says why it cannot start.
    else startRef.current?.focus();
  };
  const { asked, setPending, replacing, answerYes, fileMessage, onFile } = useReplacing(
    kept,
    settings.kind,
    onReadFile,
    begin,
  );
  const start = ready ? () => replacing({ kind: "start" }) : undefined;
  // The summary says what the button starts; each reason it cannot start is linked too.
  const describedBy = [!noHill && "contest-summary", nobody && NOBODY_ID, noHill && NO_HILL_ID]
    .filter(Boolean)
    .join(" ");
  return (
    <main className="screen">
      <h1 className="screen-title" tabIndex={-1} ref={headingRef}>
        {T().setupTitle}
      </h1>
      <hr className="rule" />
      <RuleChoice
        id="contest-kind"
        title={T().kind}
        rules={COMPETITION_KINDS}
        names={T().kinds}
        value={settings.kind}
        onChange={(kind) => onChange({ ...settings, kind })}
      />
      <HillsChoice hills={hills} records={records} doubled={choice.doubleCup} ticked={ticked} onChange={chooseHills} />
      {team ? (
        <TeamSetup settings={settings} playerOutfit={playerOutfit} onChange={onChange} />
      ) : (
        <IndividualSetup settings={settings} onChange={onChange} />
      )}
      <RuleChoice
        id="contest-dq"
        title={T().disqualificationRule}
        rules={DISQUALIFICATION_RULES}
        names={T().disqualificationRules}
        value={settings.disqualification}
        onChange={(disqualification) => onChange({ ...settings, disqualification })}
      />
      <RuleChoice
        id="contest-landing"
        title={T().rivalLanding}
        rules={RIVAL_LANDINGS}
        names={T().rivalLandings}
        value={settings.rivalLanding}
        onChange={(rivalLanding) => onChange({ ...settings, rivalLanding })}
      />
      <div className="menu">
        <button
          type="button"
          className="pixel-button"
          aria-disabled={!ready}
          aria-describedby={describedBy}
          onClick={start}
          ref={startRef}
        >
          {T().start}
        </button>
        {asked !== null && (
          <ReplaceQuestion
            kept={asked}
            onYes={answerYes}
            onNo={() => {
              setPending(null);
              startRef.current?.focus();
            }}
          />
        )}
        {!noHill && (
          <p className="note" id="contest-summary">
            {team ? T().teamSummary(schedule.length) : T().summary(schedule.length)}
          </p>
        )}
        <StartProblems nobody={nobody} noHill={noHill} />
        <label className="pixel-button file-label">
          {T().loadFromFile}
          <input type="file" accept="application/json,.json" onChange={(e) => void onFile(e)} />
        </label>
        <p className="note error" role="status">
          {fileMessage}
        </p>
        <button type="button" className="pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </main>
  );
}
