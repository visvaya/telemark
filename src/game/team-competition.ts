import { fontDraws } from "../render/pixel-font";
import type { BorlandRandom } from "../sim/borland-random";
import type { CompetitionState, Competitor, StandingRow } from "./competition";
import { classify, drawCpuJumpers, levelOf, shuffled, type CpuLevelSetting } from "./competition-common";
import { TEAM_LEADS } from "./competition-rivals";
import { field } from "./field";
import { DEFAULT_OUTFIT, parseOutfit, type Outfit } from "./outfit";

/**
 * A team competition: up to four teams of four players and computer jumpers on one hill; several of them make a team
 * cup (`cup.ts`). It is a `CompetitionState` with a `team` part, run by `competitionReducer`; here are its settings,
 * its draw, its start lists and its classification.
 */

export const TEAM_COUNT = 4;
export const TEAM_SIZE = 4;
/**
 * Longest name of a team or a jumper, counted in code points.
 * @internal Exported for tests and tools; the game filters and cleans names through the functions below.
 */
export const MAX_TEAM_NAME_CHARS = 16;

export type NameDraws = (ch: string) => boolean;

/**
 * The characters of a typed name that the game font draws, the leading spaces taken off, cut to the longest name.
 * Invalid characters are dropped as they are typed; the trailing spaces stay so a name of several words can be
 * written.
 */
export function filterTeamName(text: string, draws: NameDraws = fontDraws): string {
  const drawable = Array.from(text.normalize("NFC"))
    .filter((ch) => draws(ch))
    .join("");
  return Array.from(drawable.trimStart()).slice(0, MAX_TEAM_NAME_CHARS).join("");
}

/**
 * A stored name as it is kept: only characters the font draws, spaces at the ends trimmed, cut to 16 code points;
 * undefined when nothing is left, so the name falls back to its default. Anything but a string is undefined too.
 */
export function cleanTeamName(v: unknown, draws: NameDraws = fontDraws): string | undefined {
  if (typeof v !== "string") return undefined;
  const trimmed = Array.from(v.normalize("NFC"))
    .filter((ch) => draws(ch))
    .join("")
    .trim();
  const cut = Array.from(trimmed).slice(0, MAX_TEAM_NAME_CHARS).join("").trim();
  return cut === "" ? undefined : cut;
}

export const CONTROLS = ["player", "cpu"] as const;

/**
 * The start list of the second round. "fis": before each group (one member of every team) the teams are ordered in
 * reverse of the classification at that moment. "original": as in DSJ2, the start list of the first round.
 */
export const SECOND_ROUND_RULES = ["fis", "original"] as const;
type SecondRoundRule = (typeof SECOND_ROUND_RULES)[number];

interface TeamMemberSetting {
  control: (typeof CONTROLS)[number];
  /** The level of a computer jumper; a player's is kept for when the computer takes the member over. */
  level: CpuLevelSetting;
  /** A name of the player's own; absent for the default name of the place. */
  name?: string;
}

interface TeamSetting {
  on: boolean;
  /** A name of the player's own; absent for the default name of the place. */
  name?: string;
  /** Colours of the player's own; absent for the team's default colours. */
  outfit?: Outfit;
  members: readonly TeamMemberSetting[];
}

export interface TeamSettings {
  /** The four team places. */
  teams: readonly TeamSetting[];
  secondRound: SecondRoundRule;
}

/** What a team competition has on top of an individual one. */
export interface TeamContest {
  /**
   * The teams taking part in start order (drawn by lot, or in a team cup after its first competition the reverse of
   * the standings), which also settles the order of tied teams: the team's place in the settings and its members as
   * indexes into `competitors`.
   */
  teams: readonly { slot: number; members: readonly number[] }[];
  secondRound: SecondRoundRule;
}

export const DEFAULT_TEAM_SETTINGS: TeamSettings = {
  teams: Array.from({ length: TEAM_COUNT }, (_t, team) => ({
    on: true,
    members: Array.from({ length: TEAM_SIZE }, (_m, member): TeamMemberSetting => ({
      control: team === 0 && member === 0 ? "player" : "cpu",
      level: 2,
    })),
  })),
  secondRound: "fis",
};

const itemOf = (v: unknown, i: number): unknown => (Array.isArray(v) ? (v[i] as unknown) : undefined);

/** Reads a member of a team: its control and level, and its name when one of its own is stored. */
function parseTeamMember(read: unknown, member: TeamMemberSetting): TeamMemberSetting {
  const name = cleanTeamName(field(read, "name"));
  return {
    control: CONTROLS.find((control) => control === field(read, "control")) ?? member.control,
    level: levelOf(field(read, "level")) ?? member.level,
    ...(name === undefined ? {} : { name }),
  };
}

/** Reads a team's own colours; undefined when none are stored, each bad part taking the team's default colour. */
function parseTeamOutfit(v: unknown, slot: number): Outfit | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  return parseOutfit(v, TEAM_LEADS[slot]?.outfit ?? DEFAULT_OUTFIT);
}

/**
 * Reads stored team settings; whatever is missing or unreadable takes its default, and with no team on, the default
 * teams are on again.
 */
export function parseTeamSettings(v: unknown): TeamSettings {
  const D = DEFAULT_TEAM_SETTINGS;
  const stored = field(v, "teams");
  const teams = D.teams.map((dflt, i) => {
    const team = itemOf(stored, i);
    const on = field(team, "on");
    const members = field(team, "members");
    const name = cleanTeamName(field(team, "name"));
    const outfit = parseTeamOutfit(field(team, "outfit"), i);
    return {
      on: typeof on === "boolean" ? on : dflt.on,
      ...(name === undefined ? {} : { name }),
      ...(outfit === undefined ? {} : { outfit }),
      members: dflt.members.map((member, m) => parseTeamMember(itemOf(members, m), member)),
    };
  });
  return {
    teams: teams.some((team) => team.on) ? teams : teams.map((team) => ({ ...team, on: true })),
    secondRound: SECOND_ROUND_RULES.find((rule) => rule === field(v, "secondRound")) ?? D.secondRound,
  };
}

type Teams = TeamSettings["teams"];

/** The colours of a team: its own when edited, otherwise the player's own or those of its leading jumper. */
export function teamOutfit(teams: Teams | undefined, slot: number, own: Outfit): Outfit {
  return teams?.[slot]?.outfit ?? TEAM_LEADS[slot]?.outfit ?? own;
}

/** The teams with the one in this place switched on or off; the last one that is on stays on. */
export function teamsWithTeamOn(teams: Teams, slot: number, on: boolean): Teams {
  const next = teams.map((team, i) => (i === slot ? { ...team, on } : team));
  return next.some((team) => team.on) ? next : teams;
}

/** The teams with a change to one member of the team in this place, or to all four of them when none is named. */
export function teamsWithMembers(
  teams: Teams,
  { slot, member }: { slot: number; member?: number },
  change: Partial<TeamMemberSetting>,
): Teams {
  return teams.map((team, i) =>
    i === slot
      ? { ...team, members: team.members.map((m, j) => ((member ?? j) === j ? { ...m, ...change } : m)) }
      : team,
  );
}

/** The teams with the name of the team in this place changed; undefined takes the default name back. */
export function teamsWithTeamName(teams: Teams, slot: number, name: string | undefined): Teams {
  return teams.map((team, i) => {
    if (i !== slot) return team;
    const { name: _old, ...rest } = team;
    return name === undefined ? rest : { ...rest, name };
  });
}

/** The teams with the name of one member of a team changed; undefined takes the default name back. */
export function teamsWithMemberName(
  teams: Teams,
  { slot, member }: { slot: number; member: number },
  name: string | undefined,
): Teams {
  return teams.map((team, i) => {
    if (i !== slot) return team;
    return {
      ...team,
      members: team.members.map((m, j) => {
        if (j !== member) return m;
        const { name: _old, ...rest } = m;
        return name === undefined ? rest : { ...rest, name };
      }),
    };
  });
}

/** The teams with the colours of the team in this place changed; undefined takes the default colours back. */
export function teamsWithTeamOutfit(teams: Teams, slot: number, outfit: Outfit | undefined): Teams {
  return teams.map((team, i) => {
    if (i !== slot) return team;
    const { outfit: _old, ...rest } = team;
    return outfit === undefined ? rest : { ...rest, outfit };
  });
}

/** The start list of the member groups from `first` on: that member of every team, then the next of every team. */
export function memberGroups(teams: TeamContest["teams"], first: number): number[] {
  return Array.from({ length: TEAM_SIZE - first }, (_v, i) =>
    teams.flatMap((team) => team.members[first + i] ?? []),
  ).flat();
}

/**
 * Who the settings enter in a team competition: how many players, numbered in team order, then member order; the
 * computer jumpers, whose slot tells their team place and member; and the teams taking part, in the order of their
 * places, each with its members as indexes into the competitors, players first as in an individual competition.
 */
export function teamEntry(settings: TeamSettings): {
  players: number;
  cpus: { slot: number; level: CpuLevelSetting }[];
  teams: TeamContest["teams"];
} {
  const on = settings.teams.flatMap(({ on: taking, members }, slot) =>
    taking ? [{ slot, members: members.map((m, i) => ({ ...m, cpuSlot: slot * TEAM_SIZE + i })) }] : [],
  );
  const members = on.flatMap((team) => team.members);
  const players = members.filter((m) => m.control === "player");
  const cpus = members.filter((m) => m.control === "cpu");
  const entered = [...players, ...cpus];
  return {
    players: players.length,
    cpus: cpus.map((m) => ({ slot: m.cpuSlot, level: m.level })),
    teams: on.map((team) => ({ slot: team.slot, members: team.members.map((m) => entered.indexOf(m)) })),
  };
}

/** The entrants and teams of a team competition, drawn from `rng`: the computer jumpers, then the lot of the teams. */
export function drawTeamCompetition(
  settings: TeamSettings,
  rng: BorlandRandom,
): { competitors: Competitor[]; team: TeamContest } {
  const { players, cpus, teams } = teamEntry(settings);
  const competitors: Competitor[] = [
    ...Array.from({ length: players }, (_v, slot): Competitor => ({ kind: "player", slot })),
    ...drawCpuJumpers(cpus, rng),
  ];
  const lot = shuffled(teams.length, rng).flatMap((i) => teams[i] ?? []);
  return { competitors, team: { teams: lot, secondRound: settings.secondRound } };
}

type TeamStandingRow = Omit<StandingRow, "competitor"> & {
  /** The index in `team.teams`. */
  team: number;
};

/**
 * The classification of the teams after the jumps made so far, by the points of their members' jumps; tied teams keep
 * the start order. Only teams with a jump appear.
 */
export function teamStandings(state: CompetitionState): TeamStandingRow[] {
  return classify(
    (state.team?.teams ?? []).map(({ members }, team) => ({
      team,
      scores: state.scores.flatMap((round) => members.map((c) => round[c] ?? null)),
    })),
  );
}

/**
 * The state with the start list the team rules give from its position on. Under the "fis" rule each group of the
 * second round is ordered as it starts; otherwise, and within a group, the start list stays.
 */
export function withTeamGroupOrder(state: CompetitionState): CompetitionState {
  const { team, round, order, position } = state;
  if (team?.secondRound !== "fis" || round !== 2 || position % team.teams.length !== 0) return state;
  const reversed = teamStandings(state)
    .toReversed()
    .flatMap((row) => team.teams[row.team] ?? []);
  return { ...state, order: [...order.slice(0, position), ...memberGroups(reversed, position / team.teams.length)] };
}
