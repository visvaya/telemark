import { parseSavedContest, type SavedContest } from "../game/contest-save";
import type { CompetitionSettings } from "../game/competition";
import { field } from "../game/field";
import type { Details } from "../game/team-competition";

/**
 * A file of a competition, to take it to another device: the saved competition under a kind and a version of its
 * own, so a file of anything else is told apart.
 */
const CONTEST_FILE_KIND = "telemark-zawody";
/**
 * A file is written under the lowest version whose games read it right, so an older one says "newer", not
 * "damaged": 7 for a jumper with a name, country or colours of its own in an individual competition; 6 for a team
 * with a country of its own (in 7, 6 and 4 only who takes part counts); 5 for points counted to the centimetre, which
 * older games would go on counting as DSJ2 does; 4 for a team with names or colours of its own; 3 for a team cup;
 * 2 for a team competition on one hill, and for one under the FIS disqualification rule, whose cup points older
 * games count differently; 1 for everything else.
 */
const CONTEST_FILE_VERSION = 7;
/** The version of a team with a country of its own. */
const TEAM_COUNTRY_FILE_VERSION = 6;
/** The version of a competition counted to the centimetre. */
const CENTIMETRE_FILE_VERSION = 5;
/**
 * A cup of the most competitions with the most competitors is under 100 KB of JSON; anything larger is not a file
 * of this game and is not read at all.
 */
export const CONTEST_FILE_MAX_BYTES = 1_000_000;

type Team = CompetitionSettings["team"]["teams"][number];

/** Whether a team carries a name or colours of its own. */
const hasTeamEdits = (team: Team): boolean =>
  team.name !== undefined || team.outfit !== undefined || team.members.some((m) => m.name !== undefined);

const hasDetails = ({ name, country, outfit }: Details): boolean =>
  name !== undefined || country !== undefined || outfit !== undefined;

/** Whether a jumper who takes part in an individual competition has details of its own. */
const hasJumperDetails = ({ players, playerDetails, cpus }: CompetitionSettings): boolean =>
  playerDetails.some((details, i) => players[i] === true && hasDetails(details)) ||
  cpus.some((cpu) => cpu.on && hasDetails(cpu));

function versionOf({ settings, pointsRule, cup }: SavedContest): number {
  const team = settings.kind === "team";
  const teams = team ? settings.team.teams.filter(({ on }) => on) : [];
  if (!team && hasJumperDetails(settings)) return CONTEST_FILE_VERSION;
  if (teams.some(({ country }) => country !== undefined)) return TEAM_COUNTRY_FILE_VERSION;
  if (pointsRule === "centimetre") return CENTIMETRE_FILE_VERSION;
  if (teams.some(hasTeamEdits)) return 4;
  if (team && cup.schedule.length > 1) return 3;
  return team || settings.disqualification === "fis" ? 2 : 1;
}

/**
 * The contest without what it carries but does not use: the jumpers' details in a team competition, the teams' names,
 * countries and colours in an individual one.
 */
function forFile(contest: SavedContest): SavedContest {
  const { settings } = contest;
  if (settings.kind === "team") {
    const cpus = settings.cpus.map(({ on, level }) => ({ on, level }));
    const playerDetails = settings.playerDetails.map(() => ({}));
    return { ...contest, settings: { ...settings, cpus, playerDetails } };
  }
  const teams = settings.team.teams.map(({ on, members }) => ({
    on,
    members: members.map(({ control, level }) => ({ control, level })),
  }));
  return { ...contest, settings: { ...settings, team: { ...settings.team, teams } } };
}

export function contestFileText(contest: SavedContest, now: Date): string {
  return JSON.stringify({
    kind: CONTEST_FILE_KIND,
    schemaVersion: versionOf(contest),
    savedAt: now.toISOString(),
    contest: forFile(contest),
  });
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** The name the file is offered under: the word for a competition, the local day and time, to the second. */
export function contestFileName(now: Date, word: string): string {
  const day = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  return `telemark-${word}_${day}_${pad2(now.getHours())}-${pad2(now.getMinutes())}-${pad2(now.getSeconds())}.json`;
}

/** Why a file was not read: not a competition file, a file of a newer game, or a damaged one. */
type ContestFileRefusal = "notContest" | "newer" | "damaged";

export type ReadContestFile = { ok: true; contest: SavedContest } | { ok: false; refusal: ContestFileRefusal };

/** Reads the text of a chosen file; never throws. */
export function readContestFile(text: string): ReadContestFile {
  if (text.length > CONTEST_FILE_MAX_BYTES) return { ok: false, refusal: "notContest" };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, refusal: "notContest" };
  }
  if (field(raw, "kind") !== CONTEST_FILE_KIND) return { ok: false, refusal: "notContest" };
  const version = field(raw, "schemaVersion");
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, refusal: "damaged" };
  }
  if (version > CONTEST_FILE_VERSION) return { ok: false, refusal: "newer" };
  const contest = parseSavedContest(field(raw, "contest"));
  return contest === null ? { ok: false, refusal: "damaged" } : { ok: true, contest };
}
