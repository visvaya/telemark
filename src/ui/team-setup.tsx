import type { CompetitionSettings } from "../game/competition";
import { TEAM_RIVALS } from "../game/competition-rivals";
import type { HillChoice } from "../game/hill-choice";
import { SECOND_ROUND_RULES, teamEntry, type TeamSettings } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { Check, RuleChoice } from "./setup-controls";
import { TeamTitle } from "./team-title";

const T = UI_TEXT.competition;

/** The teams that take part, each with its jumpers in the order they jump; a computer jumper with its level. */
function Teams({ teams }: { teams: TeamSettings }) {
  const entry = teamEntry(teams);
  return (
    <ul className="contest-teams">
      {entry.teams.map(({ slot, members }) => (
        <li key={slot}>
          <h3 className="contest-hill-group-title">
            <TeamTitle slot={slot} />
          </h3>
          <ul>
            {members.map((index) => {
              const cpu = entry.cpus[index - entry.players];
              return (
                <li key={index}>
                  {cpu === undefined ? T.playerName(index + 1) : TEAM_RIVALS[cpu.slot]?.name}
                  {cpu !== undefined && <span className="contest-team-level">{` · ${T.levels[cpu.level]}`}</span>}
                </li>
              );
            })}
          </ul>
        </li>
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
        <Teams teams={team} />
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
