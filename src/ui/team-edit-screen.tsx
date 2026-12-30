import { useId, useRef, useState } from "react";
import type { CompetitionSettings } from "../game/competition";
import { TEAM_RIVALS } from "../game/competition-rivals";
import type { Outfit } from "../game/outfit";
import {
  CONTROLS,
  TEAM_SIZE,
  teamEntry,
  teamsWithDetail,
  teamsWithTeamOn,
  teamsWithMemberName,
  teamsWithMembers,
  type TeamSettings,
} from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { teamControlOf, teamCountry, teamName, teamOutfit } from "./competition-names";
import { CountryChoice, NameField, colourName, partName } from "./details-editor";
import { OutfitEditor } from "./outfit-editor";
import { ScreenFrame } from "./screen-frame";
import { ChoiceList } from "./settings-controls";
import { LevelSelect } from "./setup-controls";
import { TeamTitle } from "./team-title";
import { useEntryFocus } from "./use-entry-focus";

const T = () => UI_TEXT.competition;
type Teams = TeamSettings["teams"];
type Team = Teams[number];
type Member = Team["members"][number];

interface Props {
  slot: number;
  settings: CompetitionSettings;
  playerOutfit: Outfit;
  onChange: (settings: CompetitionSettings) => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The editor of one jumper of a team: its name, who controls it and, for a computer, its level. */
function MemberEditor({
  member,
  defaultName,
  who,
  onChange,
  onRename,
}: {
  member: Member;
  defaultName: string;
  who: string;
  onChange: (change: Partial<Member>) => void;
  onRename: (name: string | undefined) => void;
}) {
  const cpu = member.control === "cpu";
  return (
    <div className="contest-member-edit">
      <NameField
        label={T().memberNameLabel(defaultName)}
        fallback={defaultName}
        value={member.name}
        onCommit={onRename}
      />
      <ChoiceSelect
        label={T().controlLabel(who)}
        choices={CONTROLS}
        names={T().memberControls}
        value={member.control}
        onChange={(control) => onChange({ control })}
      />
      {cpu && <LevelSelect name={who} value={member.level} onChange={(level) => onChange({ level })} />}
    </div>
  );
}

/** The four jumpers of a team, each row opening its fields. */
function TeamMembers({ slot, teams, onChange }: { slot: number; teams: Teams; onChange: (teams: Teams) => void }) {
  const titleId = useId();
  const [open, setOpen] = useState<number | null>(null);
  const team = teams[slot];
  if (team === undefined) return null;
  // A team not taking part yet still shows the numbers its players get once it does.
  const entry = teamEntry({ teams: teamsWithTeamOn(teams, slot, true), secondRound: "fis" });
  const places = entry.teams.find((t) => t.slot === slot)?.members ?? [];
  const change = (member: number, part: Partial<Member>) => onChange(teamsWithMembers(teams, { slot, member }, part));
  return (
    <section className="settings-group contest-members" aria-labelledby={titleId}>
      <h2 id={titleId}>{T().members}</h2>
      <ul className="contest-member-list">
        {team.members.map((member, m) => {
          const cpu = member.control === "cpu";
          const rivalName = TEAM_RIVALS[slot * TEAM_SIZE + m]?.name ?? "";
          const defaultName = cpu ? rivalName : T().playerName((places[m] ?? 0) + 1);
          const who = member.name ?? defaultName;
          const expanded = open === m;
          return (
            <li key={rivalName}>
              <button
                type="button"
                id={`team-member-${slot}-${m}`}
                className="row pixel-button contest-member-row"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : m)}
              >
                <span className="row-main">{who}</span>
                <span className="row-value">{T().memberControls[member.control]}</span>
              </button>
              {expanded && (
                <MemberEditor
                  member={member}
                  defaultName={defaultName}
                  who={who}
                  onChange={(part) => change(m, part)}
                  onRename={(name) => onChange(teamsWithMemberName(teams, { slot, member: m }, name))}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The control of all four jumpers of a team at once. */
function TeamControl({ team, onChange }: { team: Team; onChange: (control: Member["control"]) => void }) {
  const shared = teamControlOf(team);
  return (
    <ChoiceList
      rows
      label={T().teamControl}
      choices={shared === "mixed" ? (["mixed", ...CONTROLS] as const) : CONTROLS}
      disabled={["mixed"]}
      names={T().teamControls}
      value={shared}
      onChange={(control) => {
        if (control !== "mixed") onChange(control);
      }}
    />
  );
}

/** The editor of a team: its name, country, jumpers, whole-team control and colours. */
export function TeamEditScreen({ slot, settings, playerOutfit, onChange, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const coloursTitleId = useId();
  const teams = settings.team.teams;
  const team = teams[slot];
  if (team === undefined) return null;
  const shownName = teamName(slot, teams);
  const defaultTeam = teamName(slot, teamsWithDetail(teams, slot, "name", undefined));
  const defaultCountry = teamCountry(slot);
  const country = teamCountry(slot, teams);
  const changeTeams = (next: Teams) => onChange({ ...settings, team: { ...settings.team, teams: next } });
  return (
    <ScreenFrame
      title={<TeamTitle slot={slot} teams={teams} withFlag={false} />}
      headingRef={headingRef}
      bottom={{
        name: T().teamTitle,
        value: UI_TEXT.screenBar.usedOf(String(slot + 1), String(teams.length)),
      }}
    >
      <div className="contest-team-edit" role="group" aria-label={shownName}>
        <div className="contest-team-edit-main">
          <NameField
            label={T().teamNameField}
            fallback={defaultTeam}
            value={team.name}
            onCommit={(name) => changeTeams(teamsWithDetail(teams, slot, "name", name))}
          />
          <CountryChoice
            value={country}
            onChange={(choice) =>
              changeTeams(teamsWithDetail(teams, slot, "country", choice === defaultCountry ? undefined : choice))
            }
          />
          <TeamMembers slot={slot} teams={teams} onChange={changeTeams} />
          <TeamControl
            team={team}
            onChange={(control) => changeTeams(teamsWithMembers(teams, { slot }, { control }))}
          />
        </div>
        <div className="contest-team-edit-colours">
          <h2 id={coloursTitleId}>{T().colours}</h2>
          <OutfitEditor
            outfit={teamOutfit(teams, slot, playerOutfit)}
            onChange={(outfit) => changeTeams(teamsWithDetail(teams, slot, "outfit", outfit))}
            swatchLabel={(part, i) => T().swatchOf(shownName, partName(part), colourName(i))}
            previewLabel={T().previewOf(shownName)}
            mainAction
          />
        </div>
        <div className="contest-edit-actions">
          <button type="button" className="row pixel-button" onClick={onBack}>
            {T().done}
          </button>
          <button
            type="button"
            className="row pixel-button"
            onClick={() => changeTeams(teamsWithDetail(teams, slot, "outfit", undefined))}
          >
            {T().defaultColours}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}
