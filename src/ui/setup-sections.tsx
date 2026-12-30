import type { CompetitionSettings } from "../game/competition";
import { hyphenateName } from "./name-hyphens";
import { DISQUALIFICATION_RULES } from "../game/competition";
import { RIVAL_LANDINGS } from "../game/rival-landing";
import { SECOND_ROUND_RULES } from "../game/team-competition";
import type { HillChoice } from "../game/hill-choice";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceList } from "./settings-controls";
import { Check } from "./setup-controls";
import { FoldSection, RemainingRow, type SetupFolds } from "./setup-parts";
import { useFocusRescue } from "./use-focus-rescue";
import { FlagIcon } from "./flag-icon";
import { formatDistance } from "./number-text";
import { RecordText } from "./record-text";

const T = () => UI_TEXT.competition;

/** How many hills a long list shows before the row that opens the rest: six on a phone, twelve on a computer. */
const PHONE_HILLS = 6;
const WIDE_HILLS = 12;

/** One group of hills in the list, each with its box. */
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
                <FlagIcon country={h.country} />
                <span className="hill-item-name">{hyphenateName(h.name)}</span>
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

/** The hills of the competitions, own and original apart, with the whole list and the double cup. */
export function HillsSection({
  hills,
  records,
  doubled,
  ticked,
  wide,
  view,
  onChange,
}: {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  doubled: boolean;
  ticked: readonly string[];
  wide: boolean;
  view: SetupFolds;
  onChange: (change: Partial<HillsSettings>) => void;
}) {
  const rescueFocus = useFocusRescue();
  const expand = () => {
    // The row that opened the rest goes away; the focus moves to the first hill it revealed.
    rescueFocus(
      () =>
        document.querySelectorAll<HTMLInputElement>(".contest-hill-group input[type='checkbox']")[shown.length] ?? null,
    );
    view.onExpand("hills");
  };
  const tick = (id: string, on: boolean) => {
    const next = on ? [...ticked, id] : ticked.filter((t) => t !== id);
    onChange({ hillIds: hills.map((h) => h.id).filter((h) => next.includes(h)) });
  };
  const limit = view.expanded["hills"] === true ? hills.length : wide ? WIDE_HILLS : PHONE_HILLS;
  const shown = hills.slice(0, limit);
  const own = shown.filter((h) => h.source === "own");
  const original = shown.filter((h) => h.source === "original");
  const grouped = hills.some((h) => h.source === "own") && hills.some((h) => h.source === "original");
  const remaining = hills.length - shown.length;
  return (
    <FoldSection
      id="hills"
      title={T().hills}
      count={UI_TEXT.screenBar.usedOf(String(ticked.length), String(hills.length))}
      view={view}
    >
      <HillGroup title={grouped ? T().ownHills : null} hills={own} records={records} ticked={ticked} onTick={tick} />
      <HillGroup
        title={grouped ? T().originalHills : null}
        hills={original}
        records={records}
        ticked={ticked}
        onTick={tick}
      />
      {remaining > 0 && <RemainingRow label={T().remainingHills} count={remaining} onClick={expand} />}
      <div className="contest-hill-actions">
        <button
          type="button"
          className="row pixel-button contest-hill-action"
          onClick={() => onChange({ hillIds: hills.map((h) => h.id) })}
        >
          {T().selectAllHills}
        </button>
        <button
          type="button"
          className="row pixel-button contest-hill-action"
          onClick={() => onChange({ hillIds: [] })}
        >
          {T().clearHills}
        </button>
      </div>
      <Check label={T().doubleCup} checked={doubled} onChange={(doubleCup) => onChange({ doubleCup })} />
      <p className="note contest-hill-note">{T().doubleCupNote(doubled)}</p>
    </FoldSection>
  );
}

/** The rules of every jump of the competition: what a disqualification costs, how rivals land and the teams' order. */
export function RulesSection({
  settings,
  team,
  view,
  onChange,
}: {
  settings: CompetitionSettings;
  team: boolean;
  view: SetupFolds;
  onChange: (settings: CompetitionSettings) => void;
}) {
  return (
    <FoldSection id="rules" title={T().rules} view={view} className="contest-rules-section">
      <div className="contest-rules">
        <ChoiceList
          rows
          label={T().disqualificationRule}
          choices={DISQUALIFICATION_RULES}
          names={T().disqualificationRules}
          value={settings.disqualification}
          onChange={(disqualification) => onChange({ ...settings, disqualification })}
        />
        <ChoiceList
          rows
          label={T().rivalLanding}
          choices={RIVAL_LANDINGS}
          names={T().rivalLandings}
          value={settings.rivalLanding}
          onChange={(rivalLanding) => onChange({ ...settings, rivalLanding })}
        />
        {team && (
          <ChoiceList
            rows
            label={T().secondRound}
            choices={SECOND_ROUND_RULES}
            names={T().secondRounds}
            value={settings.team.secondRound}
            onChange={(secondRound) => onChange({ ...settings, team: { ...settings.team, secondRound } })}
          />
        )}
      </div>
    </FoldSection>
  );
}
