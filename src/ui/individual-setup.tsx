import type { CompetitionSettings } from "../game/competition";
import { RIVALS } from "../game/competition-rivals";
import { UI_TEXT } from "../text/ui-text";
import { competitorCountry, competitorName } from "./competition-names";
import { FlagIcon } from "./flag-icon";
import { Check } from "./setup-controls";
import { EntryRow, FoldSection, RemainingRow, replaced, type SetupFolds } from "./setup-parts";
import { useFocusRescue } from "./use-focus-rescue";

const T = () => UI_TEXT.competition;

/** How many rivals a long list shows on a phone and on a computer before the row that opens the rest. */
const PHONE_RIVALS = 6;
const WIDE_RIVALS = 8;

/** The flag of a jumper's country before the name; nothing when they have none. */
function CountryFlag({ country }: { country: ReturnType<typeof competitorCountry> }) {
  if (country === null) return undefined;
  return (
    <span className="contest-entry-flag" aria-hidden="true">
      <FlagIcon country={country} />
    </span>
  );
}

/** The players of an individual competition, each with its box to take part and the row that opens its editor. */
function PlayersSection({
  settings,
  view,
  onChange,
  onEdit,
}: {
  settings: CompetitionSettings;
  view: SetupFolds;
  onChange: (settings: CompetitionSettings) => void;
  onEdit: (slot: number) => void;
}) {
  const { players } = settings;
  const active = players.filter(Boolean).length;
  return (
    <FoldSection
      id="players"
      title={T().players}
      count={UI_TEXT.screenBar.usedOf(String(active), String(players.length))}
      view={view}
    >
      <ul className="contest-entry-list">
        {players.map((on, slot) => {
          const place = { kind: "player" as const, slot };
          const name = competitorName(place, RIVALS, settings);
          return (
            <EntryRow
              key={competitorName(place, RIVALS)}
              id={`setup-player-${slot}`}
              name={name}
              leading={<CountryFlag country={competitorCountry(place, RIVALS, settings)} />}
              checked={on}
              onChange={(next) => onChange({ ...settings, players: replaced(players, slot, next) })}
              onOpen={() => onEdit(slot)}
            />
          );
        })}
      </ul>
    </FoldSection>
  );
}

/** The rivals of an individual competition, with their levels and the switch for watching their jumps. */
function RivalsSection({
  settings,
  view,
  wide,
  onChange,
  onEdit,
}: {
  settings: CompetitionSettings;
  view: SetupFolds;
  wide: boolean;
  onChange: (settings: CompetitionSettings) => void;
  onEdit: (slot: number) => void;
}) {
  const { cpus } = settings;
  const active = cpus.filter((cpu) => cpu.on).length;
  const limit = view.expanded["rivals"] === true ? cpus.length : wide ? WIDE_RIVALS : PHONE_RIVALS;
  const shown = cpus.slice(0, limit);
  const remaining = cpus.length - shown.length;
  const rescueFocus = useFocusRescue();
  const expand = () => {
    rescueFocus(() => document.querySelector<HTMLElement>(`[id="setup-rival-${shown.length}"]`));
    view.onExpand("rivals");
  };
  const change = (slot: number, cpu: (typeof cpus)[number]) =>
    onChange({ ...settings, cpus: replaced(cpus, slot, cpu) });
  return (
    <FoldSection
      id="rivals"
      title={T().cpus}
      count={UI_TEXT.screenBar.usedOf(String(active), String(cpus.length))}
      view={view}
    >
      <ul className="contest-entry-list">
        {shown.map((cpu, slot) => {
          const place = { kind: "cpu" as const, slot };
          const name = competitorName(place, RIVALS, settings);
          return (
            <EntryRow
              key={competitorName(place, RIVALS)}
              id={`setup-rival-${slot}`}
              name={name}
              leading={<CountryFlag country={competitorCountry(place, RIVALS, settings)} />}
              checked={cpu.on}
              value={T().levels[cpu.level]}
              onChange={(on) => change(slot, { ...cpu, on })}
              onOpen={() => onEdit(slot)}
            />
          );
        })}
      </ul>
      {remaining > 0 && <RemainingRow label={T().remainingRivals} count={remaining} onClick={expand} />}
      <Check
        label={T().watchCpu}
        checked={settings.watchCpu}
        onChange={(watchCpu) => onChange({ ...settings, watchCpu })}
      />
    </FoldSection>
  );
}

/** The players and the computer rivals of an individual competition. */
export function IndividualSetup({
  settings,
  folds,
  wide,
  onChange,
  onEditPlayer,
  onEditRival,
}: {
  settings: CompetitionSettings;
  folds: SetupFolds;
  wide: boolean;
  onChange: (settings: CompetitionSettings) => void;
  onEditPlayer: (slot: number) => void;
  onEditRival: (slot: number) => void;
}) {
  return (
    <div className="contest-people">
      <PlayersSection settings={settings} view={folds} onChange={onChange} onEdit={onEditPlayer} />
      <RivalsSection settings={settings} view={folds} wide={wide} onChange={onChange} onEdit={onEditRival} />
    </div>
  );
}
