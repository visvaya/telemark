import { useId, useState } from "react";
import type { CompetitionSettings } from "../game/competition";
import { TEAM_RIVALS } from "../game/competition-rivals";
import type { HillChoice } from "../game/hill-choice";
import {
  CONTROLS,
  SECOND_ROUND_RULES,
  TEAM_SIZE,
  teamEntry,
  teamsWithMembers,
  teamsWithTeamOn,
  type TeamSettings,
} from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { teamName } from "./competition-names";
import { Check, LevelSelect, RuleChoice } from "./setup-controls";
import { ChoiceList } from "./settings-controls";
import { TeamTitle } from "./team-title";

const T = UI_TEXT.competition;

type Team = TeamSettings["teams"][number];
type Member = Team["members"][number];

/**
 * A jumper of a team: who it is, and, once the team's lists are shown, who controls it and how good the computer
 * is. A player goes by number, beside the name of the computer jumper whose place it takes.
 */
function TeamMember({
  member,
  rivalName,
  playerNumber,
  open,
  onChange,
}: {
  member: Member;
  rivalName: string;
  playerNumber: number;
  open: boolean;
  onChange: (change: Partial<Member>) => void;
}) {
  const cpu = member.control === "cpu";
  const who = cpu ? rivalName : T.playerName(playerNumber);
  return (
    <li>
      {who}
      <span className="contest-team-level">{` · ${cpu ? T.levels[member.level] : rivalName}`}</span>
      {open && (
        <div className="contest-team-controls">
          <ChoiceSelect
            label={T.controlLabel(who)}
            choices={CONTROLS}
            names={T.memberControls}
            value={member.control}
            onChange={(control) => onChange({ control })}
          />
          {cpu && <LevelSelect name={rivalName} value={member.level} onChange={(level) => onChange({ level })} />}
        </div>
      )}
    </li>
  );
}

/** The list that sets the control of all four jumpers of a team at once. */
function TeamControl({ team, onChange }: { team: Team; onChange: (change: Partial<Member>) => void }) {
  const shared = CONTROLS.find((control) => team.members.every((m) => m.control === control)) ?? "mixed";
  return (
    <ChoiceList
      label={T.teamControl}
      choices={shared === "mixed" ? (["mixed", ...CONTROLS] as const) : CONTROLS}
      disabled={["mixed"]}
      names={T.teamControls}
      value={shared}
      onChange={(control) => {
        if (control !== "mixed") onChange({ control });
      }}
    />
  );
}

/** A team of the setup: its box, then the control of all its jumpers and the jumpers in the order they jump. */
function TeamChoice({
  slot,
  teams,
  places,
  onChange,
}: {
  slot: number;
  teams: TeamSettings["teams"];
  /** The team's jumpers as indexes among all who take part, players first; none for a team that is off. */
  places: readonly number[];
  onChange: (teams: TeamSettings["teams"]) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const team = teams[slot];
  if (team === undefined) return null;
  const last = team.on && teams.filter((t) => t.on).length === 1;
  const change = (part: Partial<Member>, member?: number) =>
    onChange(teamsWithMembers(teams, member === undefined ? { slot } : { slot, member }, part));
  return (
    <li>
      <div role="group" aria-labelledby={`${id}-name`} className="contest-team-setup">
        <h3 className="contest-hill-group-title" id={`${id}-name`}>
          <Check
            label={<TeamTitle slot={slot} />}
            checked={team.on}
            onChange={(on) => onChange(teamsWithTeamOn(teams, slot, on))}
            lockedBy={last ? `${id}-last` : undefined}
          />
        </h3>
        {last && (
          <p className="note" id={`${id}-last`}>
            {T.lastTeam}
          </p>
        )}
        {team.on && (
          <>
            <TeamControl team={team} onChange={change} />
            <button
              type="button"
              className="pixel-button"
              aria-expanded={open}
              aria-label={T.setMembersOf(teamName(slot))}
              onClick={() => setOpen(!open)}
            >
              <span className="fold-marker" aria-hidden="true" />
              {T.setMembers}
            </button>
            <ul>
              {team.members.map((member, m) => (
                <TeamMember
                  // oxlint-disable-next-line react/no-array-index-key -- the places of a team are fixed, four of them
                  key={m}
                  member={member}
                  rivalName={TEAM_RIVALS[slot * TEAM_SIZE + m]?.name ?? ""}
                  playerNumber={(places[m] ?? 0) + 1}
                  open={open}
                  onChange={(part) => change(part, m)}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </li>
  );
}

/** The four teams, each to be switched on or off and set up. */
function Teams({ settings, onChange }: { settings: TeamSettings; onChange: (teams: TeamSettings["teams"]) => void }) {
  const entry = teamEntry(settings);
  return (
    <ul className="contest-teams">
      {settings.teams.map((_team, slot) => (
        <TeamChoice
          // oxlint-disable-next-line react/no-array-index-key -- the team places are fixed, four of them
          key={slot}
          slot={slot}
          teams={settings.teams}
          places={entry.teams.find((t) => t.slot === slot)?.members ?? []}
          onChange={onChange}
        />
      ))}
    </ul>
  );
}

/** The hill, the teams and the choices of a team competition. */
export function TeamSetup({
  hills,
  hillId,
  settings,
  onChange,
}: {
  hills: readonly HillChoice[];
  /** The hill the competition would start on. */
  hillId: string;
  settings: CompetitionSettings;
  onChange: (settings: CompetitionSettings) => void;
}) {
  const { team } = settings;
  const change = (part: Partial<CompetitionSettings["team"]>) => onChange({ ...settings, team: { ...team, ...part } });
  return (
    <>
      <RuleChoice
        id="contest-team-hill"
        title={T.teamHill}
        rules={hills.map((h) => h.id)}
        names={Object.fromEntries(hills.map((h) => [h.id, UI_TEXT.hillLabel(h.name, h.kPointM)]))}
        value={hillId}
        onChange={(chosen) => change({ hillId: chosen })}
      />
      <section className="settings-group" aria-labelledby="contest-teams">
        <h2 className="hill-section-title" id="contest-teams">
          {T.teams}
        </h2>
        <Teams settings={team} onChange={(teams) => change({ teams })} />
        <Check label={T.teamWatchCpu} checked={team.watchCpu} onChange={(watchCpu) => change({ watchCpu })} />
      </section>
      <RuleChoice
        id="contest-second-round"
        title={T.secondRound}
        rules={SECOND_ROUND_RULES}
        names={T.secondRounds}
        value={team.secondRound}
        onChange={(secondRound) => change({ secondRound })}
      />
    </>
  );
}
