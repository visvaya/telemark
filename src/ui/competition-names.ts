import type { CompetitionState, Competitor } from "../game/competition";
import { PLAYER_OUTFITS, RIVALS, TEAM_LEADS, TEAM_RIVALS, type Rival } from "../game/competition-rivals";
import { DEFAULT_OUTFIT, type Outfit } from "../game/outfit";
import { TEAM_SIZE, type TeamSettings } from "../game/team-competition";
import type { CountryCode } from "../render/flags";
import { UI_TEXT } from "../text/ui-text";

const T = () => UI_TEXT.competition;
type Teams = TeamSettings["teams"];

/** Who the computer jumpers of a competition are, by slot: a team competition has its own. */
export const rivalsOf = (state: Pick<CompetitionState, "team">): readonly Rival[] =>
  state.team === undefined ? RIVALS : TEAM_RIVALS;

/** The member of the settings behind a competitor of a team competition, by its player number or its slot. */
function memberOf(c: Competitor, teams: Teams): TeamSettings["teams"][number]["members"][number] | undefined {
  if (c.kind === "cpu") {
    return teams[Math.floor(c.slot / TEAM_SIZE)]?.members[c.slot % TEAM_SIZE];
  }
  let left = c.slot;
  for (const team of teams) {
    if (!team.on) continue;
    for (const member of team.members) {
      if (member.control !== "player") continue;
      if (left === 0) return member;
      left--;
    }
  }
  return undefined;
}

/**
 * The name of a competitor: its own name from the team settings when it has one, otherwise "Gracz n" for a player
 * or the made-up name of a computer jumper among `rivals`.
 */
export function competitorName(c: Competitor | undefined, rivals: readonly Rival[], teams?: Teams): string {
  if (c === undefined) return "";
  const custom = teams === undefined ? undefined : memberOf(c, teams)?.name;
  if (custom !== undefined) return custom;
  return c.kind === "player" ? T().playerName(c.slot + 1) : (rivals[c.slot]?.name ?? "");
}

/**
 * The name where room is short, and of a hill record's holder: a computer jumper's initial and surname
 * ("K. Morioka"), a player's name as it is.
 */
export function competitorShortName(c: Competitor | undefined, rivals: readonly Rival[], teams?: Teams): string {
  const name = competitorName(c, rivals, teams);
  if (c?.kind !== "cpu") return name;
  const [first, ...rest] = name.split(" ");
  return rest.length === 0 || first === undefined ? name : `${first.charAt(0)}. ${rest.join(" ")}`;
}

/** Who a hill record is kept for: a name, or the number of a player who has none of their own. */
export function competitorRecordHolder(c: Competitor, rivals: readonly Rival[], teams?: Teams): string | number {
  const custom = teams === undefined ? undefined : memberOf(c, teams)?.name;
  return c.kind === "player" && custom === undefined ? c.slot + 1 : competitorShortName(c, rivals, teams);
}

/** The country of a computer jumper; none for a player. */
export function competitorCountry(c: Competitor | undefined, rivals: readonly Rival[]): CountryCode | null {
  return c?.kind === "cpu" ? (rivals[c.slot]?.country ?? null) : null;
}

/** The country of the team in this place; none for the player's team. */
export const teamCountry = (slot: number): CountryCode | null => TEAM_LEADS[slot]?.country ?? null;

/** The name of the team in this place: its own when edited, otherwise its country's or its number. */
export function teamName(slot: number, teams?: Teams): string {
  const custom = teams?.[slot]?.name;
  if (custom !== undefined) return custom;
  const country = teamCountry(slot);
  return country === null ? T().teamName(slot + 1) : UI_TEXT.flags.countryName[country];
}

/** The colours of a team: its own when edited, otherwise the player's own or those of its leading jumper. */
export function teamOutfit(teams: Teams | undefined, slot: number, own: Outfit): Outfit {
  return teams?.[slot]?.outfit ?? TEAM_LEADS[slot]?.outfit ?? own;
}

/**
 * The colours the competitor at `index` jumps in. A team wears one set, the player's team the player's own; on their
 * own, "Gracz 1" wears the player's own.
 */
export function competitorOutfit(state: CompetitionState, index: number, own: Outfit, teams?: Teams): Outfit {
  const team = state.team?.teams.find((t) => t.members.includes(index));
  if (team) return teamOutfit(teams, team.slot, own);
  const c = state.competitors[index];
  if (c === undefined) return own;
  if (c.kind === "cpu") return RIVALS[c.slot]?.outfit ?? DEFAULT_OUTFIT;
  return c.slot === 0 ? own : (PLAYER_OUTFITS[c.slot - 1] ?? DEFAULT_OUTFIT);
}
