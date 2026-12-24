import { useId, useRef, useState } from "react";
import type { CompetitionSettings } from "../game/competition";
import { TEAM_RIVALS } from "../game/competition-rivals";
import { DEFAULT_OUTFIT, type Outfit, type OutfitPart } from "../game/outfit";
import {
  CONTROLS,
  SECOND_ROUND_RULES,
  TEAM_SIZE,
  cleanTeamName,
  filterTeamName,
  teamEntry,
  teamsWithMemberName,
  teamsWithMembers,
  teamsWithTeamName,
  teamsWithTeamOn,
  teamsWithTeamOutfit,
  type TeamSettings,
} from "../game/team-competition";
import { UI_TEXT } from "../text/ui-text";
import { ChoiceSelect } from "./choice-select";
import { teamName, teamOutfit } from "./competition-names";
import { OutfitEditor } from "./outfit-editor";
import { Check, LevelSelect, RuleChoice } from "./setup-controls";
import { ChoiceList } from "./settings-controls";
import { TeamTitle } from "./team-title";
import { useFocusRescue } from "./use-focus-rescue";

const T = () => UI_TEXT.competition;

type Team = TeamSettings["teams"][number];
type Member = Team["members"][number];
type Teams = TeamSettings["teams"];

const partName = (part: OutfitPart): string => UI_TEXT.outfit.part[part];
const colourName = (i: number): string => UI_TEXT.outfit.swatch[i] ?? "";

/** A name of a team or a jumper: characters the font does not draw are dropped as they are typed. */
function NameField({
  label,
  fallback,
  value,
  onCommit,
}: {
  label: string;
  fallback: string;
  value: string | undefined;
  onCommit: (name: string | undefined) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      className="contest-name-input"
      aria-label={label}
      // A proper name: the browser neither marks it as misspelt nor changes it.
      spellCheck={false}
      autoCorrect="off"
      autoComplete="off"
      autoCapitalize="words"
      value={draft ?? value ?? fallback}
      onChange={(e) => {
        const typed = filterTeamName(e.currentTarget.value);
        setDraft(typed);
        const clean = cleanTeamName(typed);
        onCommit(clean === undefined || clean === fallback ? undefined : clean);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/**
 * A jumper of a team: who it is, and, once the team's lists are shown, its name and who controls it and how good
 * the computer is. A player goes by number and is marked as a player.
 */
function TeamMember({
  member,
  rivalName,
  playerNumber,
  open,
  onChange,
  onRename,
}: {
  member: Member;
  rivalName: string;
  playerNumber: number;
  open: boolean;
  onChange: (change: Partial<Member>) => void;
  onRename: (name: string | undefined) => void;
}) {
  const cpu = member.control === "cpu";
  const defaultName = cpu ? rivalName : T().playerName(playerNumber);
  const who = member.name ?? defaultName;
  return (
    <li>
      {who}
      <span className="contest-team-level">{`${UI_TEXT.punctuation.parts}${cpu ? T().levels[member.level] : T().memberControls.player}`}</span>
      {open && (
        <div className="contest-team-controls">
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
      )}
    </li>
  );
}

/** The list that sets the control of all four jumpers of a team at once. */
function TeamControl({ team, onChange }: { team: Team; onChange: (change: Partial<Member>) => void }) {
  const shared = CONTROLS.find((control) => team.members.every((m) => m.control === control)) ?? "mixed";
  return (
    <ChoiceList
      label={T().teamControl}
      choices={shared === "mixed" ? (["mixed", ...CONTROLS] as const) : CONTROLS}
      disabled={["mixed"]}
      names={T().teamControls}
      value={shared}
      onChange={(control) => {
        if (control !== "mixed") onChange({ control });
      }}
    />
  );
}

/** The colours of a team, with the preview of the jumper, once the player opens them. */
function TeamOutfit({
  slot,
  teams,
  own,
  onChange,
}: {
  slot: number;
  teams: Teams;
  own: Outfit;
  onChange: (teams: Teams) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const team = teamName(slot, teams);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const rescueFocus = useFocusRescue();
  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        className="pixel-button"
        aria-expanded={open}
        aria-controls={`${id}-colours`}
        aria-label={T().editColoursOf(team)}
        onClick={() => setOpen(!open)}
      >
        <span className="fold-marker" aria-hidden="true" />
        {T().editColours}
      </button>
      {open && (
        <div id={`${id}-colours`} role="group" aria-label={T().teamColours(team)} className="contest-team-outfit">
          <OutfitEditor
            outfit={teamOutfit(teams, slot, own)}
            onChange={(outfit) => onChange(teamsWithTeamOutfit(teams, slot, outfit))}
            swatchLabel={(part, i) => T().teamSwatch(team, partName(part), colourName(i))}
            previewLabel={T().teamPreview(team)}
          />
          {teams[slot]?.outfit !== undefined && (
            <button
              type="button"
              className="pixel-button"
              aria-label={T().defaultColoursOf(team)}
              onClick={() => {
                // The button goes with the colours it resets.
                rescueFocus(() => toggleRef.current);
                onChange(teamsWithTeamOutfit(teams, slot, undefined));
              }}
            >
              {T().defaultColours}
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** A team of the setup: its box, then its name, the control of all its jumpers and the jumpers in their order. */
function TeamChoice({
  slot,
  teams,
  places,
  ownOutfit,
  onChange,
}: {
  slot: number;
  teams: Teams;
  /** The team's jumpers as indexes among all who take part, players first; none for a team that is off. */
  places: readonly number[];
  ownOutfit: Outfit;
  onChange: (teams: Teams) => void;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const team = teams[slot];
  if (team === undefined) return null;
  const last = team.on && teams.filter((t) => t.on).length === 1;
  const change = (part: Partial<Member>, member?: number) =>
    onChange(teamsWithMembers(teams, member === undefined ? { slot } : { slot, member }, part));
  const defaultTeam = teamName(slot);
  const shownTeam = teamName(slot, teams);
  return (
    <li>
      <div role="group" aria-labelledby={`${id}-name`} className="contest-team-setup">
        <h3 className="contest-hill-group-title" id={`${id}-name`}>
          <Check
            label={<TeamTitle slot={slot} teams={teams} />}
            checked={team.on}
            onChange={(on) => onChange(teamsWithTeamOn(teams, slot, on))}
            lockedBy={last ? `${id}-last` : undefined}
          />
        </h3>
        {last && (
          <p className="note" id={`${id}-last`}>
            {T().lastTeam}
          </p>
        )}
        {team.on && (
          <>
            <h4 className="contest-team-part-title">{T().editTeam}</h4>
            <NameField
              label={T().teamNameLabel(defaultTeam)}
              fallback={defaultTeam}
              value={team.name}
              onCommit={(name) => onChange(teamsWithTeamName(teams, slot, name))}
            />
            <TeamControl team={team} onChange={change} />
            <button
              type="button"
              className="pixel-button"
              aria-expanded={open}
              aria-label={T().setMembersOf(shownTeam)}
              onClick={() => setOpen(!open)}
            >
              <span className="fold-marker" aria-hidden="true" />
              {T().setMembers}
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
                  onRename={(name) => onChange(teamsWithMemberName(teams, { slot, member: m }, name))}
                />
              ))}
            </ul>
            <TeamOutfit slot={slot} teams={teams} own={ownOutfit} onChange={onChange} />
          </>
        )}
      </div>
    </li>
  );
}

/** The four teams, each to be switched on or off and set up. */
function Teams({
  settings,
  ownOutfit,
  onChange,
}: {
  settings: TeamSettings;
  ownOutfit: Outfit;
  onChange: (teams: Teams) => void;
}) {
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
          ownOutfit={ownOutfit}
          onChange={onChange}
        />
      ))}
    </ul>
  );
}

/** The teams and the choices of a team competition. */
export function TeamSetup({
  settings,
  playerOutfit = DEFAULT_OUTFIT,
  onChange,
}: {
  settings: CompetitionSettings;
  /** The player's own colours: the player's team wears them until it gets colours of its own. */
  playerOutfit?: Outfit | undefined;
  onChange: (settings: CompetitionSettings) => void;
}) {
  const { team } = settings;
  const change = (part: Partial<CompetitionSettings["team"]>) => onChange({ ...settings, team: { ...team, ...part } });
  return (
    <>
      <section className="settings-group" aria-labelledby="contest-teams">
        <h2 className="hill-section-title" id="contest-teams">
          {T().teams}
        </h2>
        <Teams settings={team} ownOutfit={playerOutfit} onChange={(teams) => change({ teams })} />
        <Check label={T().teamWatchCpu} checked={team.watchCpu} onChange={(watchCpu) => change({ watchCpu })} />
      </section>
      <RuleChoice
        id="contest-second-round"
        title={T().secondRound}
        rules={SECOND_ROUND_RULES}
        names={T().secondRounds}
        value={team.secondRound}
        onChange={(secondRound) => change({ secondRound })}
      />
    </>
  );
}
