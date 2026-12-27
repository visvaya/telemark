import type { CompetitionSettings, CompetitionState, Competitor } from "../game/competition";
import { PLAYER_OUTFITS, RIVALS, TEAM_LEADS, TEAM_RIVALS, type Rival } from "../game/competition-rivals";
import { DEFAULT_OUTFIT, type Outfit } from "../game/outfit";
import { TEAM_SIZE, type Details, type TeamSettings } from "../game/team-competition";
import type { CountryCode } from "../render/flags";
import { UI_TEXT } from "../text/ui-text";

const T = () => UI_TEXT.competition;
type Teams = TeamSettings["teams"];

/** Who the computer jumpers of a competition are, by slot: a team competition has its own. */
export const rivalsOf = (state: Pick<CompetitionState, "team">): readonly Rival[] =>
  state.team === undefined ? RIVALS : TEAM_RIVALS;

type Team = Teams[number];

type Individual = Pick<CompetitionSettings, "playerDetails" | "cpus">;

/** What the setup holds for those who take part: the teams of a team competition, or each jumper's own place. */
export type Chosen = Teams | Individual;

export const chosenOf = (settings: CompetitionSettings): Chosen =>
  settings.kind === "team" ? settings.team.teams : settings;

/** The place of a competitor, which its name and looks go by. */
type Place = Competitor | Pick<Competitor, "kind" | "slot">;

/** The team of the settings behind a competitor of a team competition, and its member, by player number or slot. */
function memberOf(c: Place, teams: Teams): { team: Team; member: Team["members"][number] } | undefined {
  if (c.kind === "cpu") {
    const team = teams[Math.floor(c.slot / TEAM_SIZE)];
    const member = team?.members[c.slot % TEAM_SIZE];
    return team === undefined || member === undefined ? undefined : { team, member };
  }
  let left = c.slot;
  for (const team of teams) {
    if (!team.on) continue;
    for (const member of team.members) {
      if (member.control !== "player") continue;
      if (left === 0) return { team, member };
      left--;
    }
  }
  return undefined;
}

/** What was set for a competitor: in a team competition its own name under its team's country. */
function setFor(c: Place, chosen: Chosen | undefined): Details | undefined {
  if (chosen === undefined) return undefined;
  if ("cpus" in chosen) return (c.kind === "player" ? chosen.playerDetails : chosen.cpus)[c.slot];
  const own = memberOf(c, chosen);
  if (own === undefined) return undefined;
  const { name } = own.member;
  const { country } = own.team;
  return { ...(name === undefined ? {} : { name }), ...(country === undefined ? {} : { country }) };
}

/**
 * The name of a competitor: the one set for it, otherwise "Gracz n" for a player or the made-up name of a computer
 * jumper among `rivals`.
 */
export function competitorName(c: Place | undefined, rivals: readonly Rival[], chosen?: Chosen): string {
  if (c === undefined) return "";
  const own = setFor(c, chosen)?.name;
  if (own !== undefined) return own;
  return c.kind === "player" ? T().playerName(c.slot + 1) : (rivals[c.slot]?.name ?? "");
}

/**
 * The name where room is short, and of a hill record's holder: a computer jumper's initial and surname
 * ("K. Morioka"), a player's name as it is.
 */
function competitorShortName(c: Place, rivals: readonly Rival[], chosen?: Chosen): string {
  const name = competitorName(c, rivals, chosen);
  if (c.kind !== "cpu") return name;
  const [first, ...rest] = name.split(" ");
  return rest.length === 0 || first === undefined ? name : `${first.charAt(0)}. ${rest.join(" ")}`;
}

/** A name that ends in a number of one or two digits: what stands before it, and the number with its space. */
export const NUMBERED_NAME = /^(.*\S)( \d{1,2})$/u;

/** The characters of a short name a narrow table shows before it cuts the rest. */
const SHOWN_CHARS = 9;

interface TableName {
  full: string;
  short: string;
}

const shownPart = (name: string): string => name.slice(0, SHOWN_CHARS);

/** The number a table keeps in sight however it cuts the name: one a name with no shorter form ends with. */
const keptNumber = ({ full, short }: TableName): string | undefined =>
  short === full ? NUMBERED_NAME.exec(full)?.[2] : undefined;

/** Whether two names would read the same in a narrow table. */
const readAlike = (a: TableName, b: TableName): boolean =>
  a.full !== b.full && shownPart(a.short) === shownPart(b.short) && keptNumber(a) === keptNumber(b);

const surnameOf = ({ short }: TableName): string => short.replace(/^\p{L}\. /u, "");

/** A name too long for `room` characters with its middle left out, so that its end still shows. */
function middleCut(name: string, room: number): string {
  const end = Math.floor(room / 2);
  return name.length > room ? `${name.slice(0, room - 1 - end)}\u2026${name.slice(-end)}` : name;
}

/** The initial and the surname, whose end still shows; a name of one word as it is. */
function initialCut({ full }: TableName): string {
  const [, initial, surname] = /^(\p{L})\S* (\p{L}.*)$/u.exec(full) ?? [];
  return initial === undefined || surname === undefined
    ? full
    : `${initial}. ${middleCut(surname, SHOWN_CHARS - "A. ".length)}`;
}

/** The forms a short name takes to be told from another, the first that does it. */
const APART_FORMS = [
  surnameOf,
  (name: TableName) => middleCut(surnameOf(name), SHOWN_CHARS),
  ({ full }: TableName) => full,
  initialCut,
];

/**
 * The short names of a table's competitors, told apart where two of them would read the same once cut: the initial
 * gives its room to the surname, and where that does not part them the middle is left out and the end kept. A form
 * that would read as a third name's usual short form, or as the same form of a third name that also needs one, is
 * passed over.
 */
export function tableShortNames(competitors: readonly Place[], rivals: readonly Rival[], chosen?: Chosen): string[] {
  const names = competitors.map((c) => ({
    full: competitorName(c, rivals, chosen),
    short: competitorShortName(c, rivals, chosen),
  }));
  const unclear = new Set(names.filter((name) => names.some((other) => readAlike(name, other))));
  return names.map((name) => {
    if (!unclear.has(name)) return name.short;
    const form = APART_FORMS.find((apart) => {
      const short = apart(name);
      return names.every(
        (other) =>
          other.full === name.full ||
          ((!unclear.has(other) || shownPart(apart(other)) !== shownPart(short)) &&
            (readAlike(name, other) || !readAlike({ full: name.full, short }, other))),
      );
    });
    return form === undefined ? name.short : form(name);
  });
}

/** Who a hill record is kept for: a name, or the number of a player who has none of their own. */
export function competitorRecordHolder(c: Competitor, rivals: readonly Rival[], chosen?: Chosen): string | number {
  const own = setFor(c, chosen)?.name;
  return c.kind === "player" && own === undefined ? c.slot + 1 : competitorShortName(c, rivals, chosen);
}

/**
 * The country of a competitor: the one set for it or for its team, or else a computer jumper's own; none for a player
 * without a chosen one.
 */
export function competitorCountry(c: Place | undefined, rivals: readonly Rival[], chosen?: Chosen): CountryCode | null {
  if (c === undefined) return null;
  const own = setFor(c, chosen)?.country;
  if (own !== undefined) return own;
  return c.kind === "cpu" ? (rivals[c.slot]?.country ?? null) : null;
}

/** The country of the team in this place: the chosen one, or its own, which the player's team has none of. */
export function teamCountry(slot: number, teams?: Teams): CountryCode | null {
  const chosen = teams?.[slot]?.country;
  return chosen === undefined ? (TEAM_LEADS[slot]?.country ?? null) : chosen;
}

/**
 * The name of the team in this place: its own when edited, otherwise its country's or its number. Teams that take
 * part under the name of one country are told apart by their places.
 */
export function teamName(slot: number, teams?: Teams): string {
  const custom = teams?.[slot]?.name;
  if (custom !== undefined) return custom;
  const country = teamCountry(slot, teams);
  if (country === null) return T().teamName(slot + 1);
  const name = UI_TEXT.flags.countryName[country];
  const shared =
    teams?.[slot]?.on === true &&
    teams.some((t, other) => other !== slot && t.on && t.name === undefined && teamCountry(other, teams) === country);
  return shared ? `${name} ${slot + 1}` : name;
}

/** The colours of a team: its own when edited, otherwise the player's own or those of its leading jumper. */
export function teamOutfit(teams: Teams | undefined, slot: number, own: Outfit): Outfit {
  return teams?.[slot]?.outfit ?? TEAM_LEADS[slot]?.outfit ?? own;
}

/** The colours a jumper of an individual competition wears: the ones set for its place, or the place's own. */
export function jumperOutfit(c: Place, own: Outfit, chosen?: Chosen): Outfit {
  const set = setFor(c, chosen)?.outfit;
  if (set !== undefined) return set;
  if (c.kind === "cpu") return RIVALS[c.slot]?.outfit ?? DEFAULT_OUTFIT;
  return c.slot === 0 ? own : (PLAYER_OUTFITS[c.slot - 1] ?? DEFAULT_OUTFIT);
}

/**
 * The colours the competitor at `index` jumps in. A team wears one set, the player's team the player's own; on their
 * own, "Gracz 1" wears the player's own until given others.
 */
export function competitorOutfit(state: CompetitionState, index: number, own: Outfit, chosen?: Chosen): Outfit {
  const team = state.team?.teams.find((t) => t.members.includes(index));
  if (team) return teamOutfit(chosen === undefined || "cpus" in chosen ? undefined : chosen, team.slot, own);
  const c = state.competitors[index];
  return c === undefined ? own : jumperOutfit(c, own, chosen);
}
