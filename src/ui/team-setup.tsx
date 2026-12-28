import type { CompetitionSettings } from "../game/competition";
import { DEFAULT_OUTFIT, type Outfit } from "../game/outfit";
import { teamsWithTeamOn, type TeamSettings } from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { teamControlOf, teamName, teamOutfit } from "./competition-names";
import { Check } from "./setup-controls";
import { EntryRow, FoldSection, OutfitSwatch, type SetupFolds } from "./setup-parts";

const T = () => UI_TEXT.competition;
type Teams = TeamSettings["teams"];

/** The note that tells what opening a team's row does. */
const TEAM_HINT_ID = "contest-team-hint";

/** The four teams, each with its box to take part and the row that opens its editor. */
function TeamsSection({
  settings,
  ownOutfit,
  view,
  onTeams,
  onWatch,
  onEdit,
}: {
  settings: CompetitionSettings["team"];
  ownOutfit: Outfit;
  view: SetupFolds;
  onTeams: (teams: Teams) => void;
  onWatch: (watchCpu: boolean) => void;
  onEdit: (slot: number) => void;
}) {
  const { teams } = settings;
  const active = teams.filter((team) => team.on).length;
  const lastId = "contest-team-last";
  return (
    <FoldSection
      id="teams"
      title={T().teams}
      count={UI_TEXT.screenBar.usedOf(String(active), String(teams.length))}
      view={view}
    >
      <ul className="contest-entry-list">
        {teams.map((team, slot) => {
          const name = teamName(slot, teams);
          const last = team.on && active === 1;
          return (
            <EntryRow
              // oxlint-disable-next-line react/no-array-index-key -- the places of the teams are fixed, four of them
              key={slot}
              id={`setup-team-${slot}`}
              name={name}
              checked={team.on}
              leading={<OutfitSwatch outfit={teamOutfit(teams, slot, ownOutfit)} />}
              value={T().teamControls[teamControlOf(team)]}
              lockedBy={last ? lastId : undefined}
              onChange={(on) => onTeams(teamsWithTeamOn(teams, slot, on))}
              onOpen={() => onEdit(slot)}
            />
          );
        })}
      </ul>
      {active === 1 && (
        <p className="note" id={lastId}>
          {T().lastTeam}
        </p>
      )}
      <p className="note" id={TEAM_HINT_ID}>
        {T().teamOpenNote}
      </p>
      <Check label={T().teamWatchCpu} checked={settings.watchCpu} onChange={onWatch} />
    </FoldSection>
  );
}

/** The teams and the choices that belong to them alone. */
export function TeamSetup({
  settings,
  playerOutfit = DEFAULT_OUTFIT,
  folds,
  onChange,
  onEdit,
}: {
  settings: CompetitionSettings;
  /** The player's own colours: the player's team wears them until it gets colours of its own. */
  playerOutfit?: Outfit | undefined;
  folds: SetupFolds;
  onChange: (settings: CompetitionSettings) => void;
  onEdit: (slot: number) => void;
}) {
  const { team } = settings;
  return (
    <TeamsSection
      settings={team}
      ownOutfit={playerOutfit}
      view={folds}
      onTeams={(teams) => onChange({ ...settings, team: { ...team, teams } })}
      onWatch={(watchCpu) => onChange({ ...settings, team: { ...team, watchCpu } })}
      onEdit={onEdit}
    />
  );
}
