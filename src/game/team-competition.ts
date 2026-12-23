import type { BorlandRandom } from "../sim/borland-random";
import type { CompetitionState, Competitor, StandingRow } from "./competition";
import { classify, drawCpuJumpers, levelOf, shuffled, type CpuLevelSetting } from "./competition-common";
import { field } from "./field";

/**
 * A team competition: up to four teams of four players and computer jumpers on one hill; several of them make a team
 * cup (`cup.ts`). It is a `CompetitionState` with a `team` part, run by `competitionReducer`; here are its settings,
 * its draw, its start lists and its classification.
 */

export const TEAM_COUNT = 4;
export const TEAM_SIZE = 4;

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
}

export interface TeamSettings {
  /** The four team places. */
  teams: readonly { on: boolean; members: readonly TeamMemberSetting[] }[];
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
    return {
      on: typeof on === "boolean" ? on : dflt.on,
      members: dflt.members.map((member, m) => {
        const read = itemOf(members, m);
        return {
          control: CONTROLS.find((control) => control === field(read, "control")) ?? member.control,
          level: levelOf(field(read, "level")) ?? member.level,
        };
      }),
    };
  });
  return {
    teams: teams.some((team) => team.on) ? teams : teams.map((team) => ({ ...team, on: true })),
    secondRound: SECOND_ROUND_RULES.find((rule) => rule === field(v, "secondRound")) ?? D.secondRound,
  };
}

type Teams = TeamSettings["teams"];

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
