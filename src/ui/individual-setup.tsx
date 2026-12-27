import { useId, useRef, useState, type ReactNode } from "react";
import type { CompetitionSettings, CpuLevelSetting } from "../game/competition";
import { RIVALS } from "../game/competition-rivals";
import type { Outfit } from "../game/outfit";
import { withDetail, type Details } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { competitorCountry, competitorName, jumperOutfit } from "./competition-names";
import { ColoursEditor, FoldButton, NameAndCountry } from "./details-editor";
import { FlagIcon } from "./flag-icon";
import { FoldHeading } from "./fold-heading";
import { Check, LevelSelect } from "./setup-controls";

const T = () => UI_TEXT.competition;

/** The lists of the individual competition's setup, which fold. */
export type SetupList = "players" | "cpus";

export interface SetupFolds {
  folded: Readonly<Record<SetupList, boolean>>;
  onFold: (list: SetupList) => void;
}

const replaced = <T,>(list: readonly T[], index: number, value: T): T[] =>
  list.map((item, i) => (i === index ? value : item));

/** A place of the competition: its box, the level of a computer jumper, and, while it takes part, its editor. */
function Jumper({
  kind,
  slot,
  settings,
  ownOutfit,
  details,
  onDetails,
  on,
  onSwitch,
  level,
}: {
  kind: "player" | "cpu";
  slot: number;
  settings: CompetitionSettings;
  /** The player's own colours, which "Gracz 1" wears until given others. */
  ownOutfit: Outfit;
  details: Details;
  onDetails: (details: Details) => void;
  on: boolean;
  onSwitch: (on: boolean) => void;
  /** A computer jumper's level. */
  level?: { value: CpuLevelSetting; onChange: (level: CpuLevelSetting) => void };
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const place = { kind, slot };
  const name = competitorName(place, RIVALS, settings);
  const defaultName = competitorName(place, RIVALS);
  const country = competitorCountry(place, RIVALS, settings);
  const set = <K extends keyof Details>(key: K, value: Details[K] | undefined) =>
    onDetails(withDetail<Details, K>(details, key, value));
  return (
    <li className={on ? "contest-rival" : "contest-rival contest-rival-off"}>
      <Check
        label={
          <>
            {country !== null && (
              <>
                <FlagIcon country={country} />{" "}
              </>
            )}
            {name}
          </>
        }
        checked={on}
        onChange={onSwitch}
      />
      {level !== undefined && <LevelSelect name={name} value={level.value} onChange={level.onChange} />}
      {on && (
        <FoldButton
          ref={toggleRef}
          open={open}
          onToggle={() => setOpen(!open)}
          label={T().editJumperOf(name)}
          controls={`${id}-editor`}
        >
          {T().editJumper}
        </FoldButton>
      )}
      {on && open && (
        <div id={`${id}-editor`} role="group" aria-label={T().editJumperOf(name)} className="contest-jumper-editor">
          <NameAndCountry
            nameLabel={T().memberNameLabel(defaultName)}
            defaultName={defaultName}
            name={details.name}
            onName={(value) => set("name", value)}
            country={country}
            defaultCountry={competitorCountry(place, RIVALS)}
            onCountry={(value) => set("country", value)}
          />
          <ColoursEditor
            who={name}
            outfit={jumperOutfit(place, ownOutfit, settings)}
            chosen={details.outfit !== undefined}
            onOutfit={(value) => set("outfit", value)}
            opener={toggleRef}
          />
        </div>
      )}
    </li>
  );
}

/** A list of the setup under a heading that folds it. */
function FoldingList({
  list,
  title,
  folds,
  children,
}: {
  list: SetupList;
  title: string;
  folds: SetupFolds;
  children: ReactNode;
}) {
  const id = `contest-${list}`;
  const open = !folds.folded[list];
  return (
    <section className="settings-group" aria-labelledby={id}>
      <FoldHeading open={open} onToggle={() => folds.onFold(list)}>
        <span id={id}>{title}</span>
      </FoldHeading>
      {open && children}
    </section>
  );
}

/** The players and computer jumpers of an individual competition, each with what is set for them. */
export function IndividualSetup({
  settings,
  ownOutfit,
  folds,
  onChange,
}: {
  settings: CompetitionSettings;
  ownOutfit: Outfit;
  folds: SetupFolds;
  onChange: (settings: CompetitionSettings) => void;
}) {
  const { players, playerDetails, cpus } = settings;
  const shared = { settings, ownOutfit };
  return (
    <>
      <FoldingList list="players" title={T().players} folds={folds}>
        <ul className="contest-rivals">
          {players.map((on, slot) => (
            <Jumper
              {...shared}
              // A place is told by its default name, which nothing changes.
              key={competitorName({ kind: "player", slot }, RIVALS)}
              kind="player"
              slot={slot}
              details={playerDetails[slot] ?? {}}
              onDetails={(details) => onChange({ ...settings, playerDetails: replaced(playerDetails, slot, details) })}
              on={on}
              onSwitch={(next) => onChange({ ...settings, players: replaced(players, slot, next) })}
            />
          ))}
        </ul>
      </FoldingList>
      <FoldingList list="cpus" title={T().cpus} folds={folds}>
        <ul className="contest-rivals">
          {cpus.map((cpu, slot) => {
            const change = (part: Partial<typeof cpu>) =>
              onChange({ ...settings, cpus: replaced(cpus, slot, { ...cpu, ...part }) });
            return (
              <Jumper
                {...shared}
                key={competitorName({ kind: "cpu", slot }, RIVALS)}
                kind="cpu"
                slot={slot}
                details={cpu}
                onDetails={(details) =>
                  onChange({ ...settings, cpus: replaced(cpus, slot, { ...details, on: cpu.on, level: cpu.level }) })
                }
                on={cpu.on}
                onSwitch={(on) => change({ on })}
                level={{ value: cpu.level, onChange: (level) => change({ level }) }}
              />
            );
          })}
        </ul>
        <Check
          label={T().watchCpu}
          checked={settings.watchCpu}
          onChange={(watchCpu) => onChange({ ...settings, watchCpu })}
        />
      </FoldingList>
    </>
  );
}
