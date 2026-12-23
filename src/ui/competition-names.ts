import type { CompetitionState, Competitor } from "../game/competition";
import { PLAYER_OUTFITS, RIVALS, TEAM_LEADS, TEAM_RIVALS, type Rival } from "../game/competition-rivals";
import { DEFAULT_OUTFIT, type Outfit } from "../game/outfit";
import type { CountryCode } from "../render/flags";
import { UI_TEXT } from "../text/ui-text";

const T = UI_TEXT.competition;

/** Who the computer jumpers of a competition are, by slot: a team competition has its own. */
export const rivalsOf = (state: Pick<CompetitionState, "team">): readonly Rival[] =>
  state.team === undefined ? RIVALS : TEAM_RIVALS;

/** The name of a competitor: "Gracz n" for a player, the made-up name of a computer jumper among `rivals`. */
export function competitorName(c: Competitor | undefined, rivals: readonly Rival[]): string {
  if (c === undefined) return "";
  return c.kind === "player" ? T.playerName(c.slot + 1) : (rivals[c.slot]?.name ?? "");
}

/**
 * The name where room is short, and of a hill record's holder: a computer jumper's initial and surname
 * ("K. Morioka"), a player's name as it is.
 */
export function competitorShortName(c: Competitor | undefined, rivals: readonly Rival[]): string {
  const name = competitorName(c, rivals);
  if (c?.kind !== "cpu") return name;
  const [first, ...rest] = name.split(" ");
  return rest.length === 0 || first === undefined ? name : `${first.charAt(0)}. ${rest.join(" ")}`;
}

/** The country of a computer jumper; none for a player. */
export function competitorCountry(c: Competitor | undefined, rivals: readonly Rival[]): CountryCode | null {
  return c?.kind === "cpu" ? (rivals[c.slot]?.country ?? null) : null;
}

/** The country of the team in this place; none for the player's team. */
export const teamCountry = (slot: number): CountryCode | null => TEAM_LEADS[slot]?.country ?? null;

/** The name of the team in this place: its country's, or its number for the team without one. */
export function teamName(slot: number): string {
  const country = teamCountry(slot);
  return country === null ? T.teamName(slot + 1) : UI_TEXT.flags.countryName[country];
}

/**
 * The colours the competitor at `index` jumps in. A team wears one set, the player's team the player's own; on their
 * own, "Gracz 1" wears the player's own.
 */
export function competitorOutfit(state: CompetitionState, index: number, own: Outfit): Outfit {
  const team = state.team?.teams.find((t) => t.members.includes(index));
  if (team) return TEAM_LEADS[team.slot]?.outfit ?? own;
  const c = state.competitors[index];
  if (c === undefined) return own;
  if (c.kind === "cpu") return RIVALS[c.slot]?.outfit ?? DEFAULT_OUTFIT;
  return c.slot === 0 ? own : (PLAYER_OUTFITS[c.slot - 1] ?? DEFAULT_OUTFIT);
}
