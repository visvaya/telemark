import { parseSavedContest, type SavedContest } from "../game/contest-save";
import type { CompetitionSettings } from "../game/competition";
import { field } from "../game/field";

/**
 * A file of a competition, to take it to another device: the saved competition under a kind and a version of its
 * own, so a file of anything else is told apart.
 */
const CONTEST_FILE_KIND = "telemark-zawody";
/**
 * A file is written under the lowest version whose games read it right, so an older one says "newer", not
 * "damaged": 5 for points counted to the centimetre, which older games would go on counting as DSJ2 does; 4 for a
 * team with names or colours of its own; 3 for a team cup; 2 for a team competition on one hill, and for one under
 * the FIS disqualification rule, whose cup points older games count differently; 1 for everything else.
 */
const CONTEST_FILE_VERSION = 5;
/**
 * A cup of the most competitions with the most competitors is under 100 KB of JSON; anything larger is not a file
 * of this game and is not read at all.
 */
export const CONTEST_FILE_MAX_BYTES = 1_000_000;

/** Whether a team of the settings carries a name or colours of its own. */
function hasTeamEdits(settings: CompetitionSettings): boolean {
  return settings.team.teams.some(
    (team) => team.name !== undefined || team.outfit !== undefined || team.members.some((m) => m.name !== undefined),
  );
}

function versionOf({ settings, pointsRule, cup }: SavedContest): number {
  if (pointsRule === "centimetre") return CONTEST_FILE_VERSION;
  if (settings.kind === "team" && hasTeamEdits(settings)) return 4;
  if (settings.kind === "team" && cup.schedule.length > 1) return 3;
  return settings.kind === "team" || settings.disqualification === "fis" ? 2 : 1;
}

/** The contest without the teams' names and colours, which an individual competition carries but does not use. */
function forFile(contest: SavedContest): SavedContest {
  const { settings } = contest;
  if (settings.kind === "team") return contest;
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
