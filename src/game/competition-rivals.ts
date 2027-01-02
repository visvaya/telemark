import type { CountryCode } from "../render/flags";
import type { Outfit } from "./outfit";

/** A computer jumper of the competition: a made-up name, a country and colours (indexes of OUTFIT_SWATCHES). */
export interface Rival {
  name: string;
  country: CountryCode;
  outfit: Outfit;
}

const rival = (name: string, country: CountryCode, outfit: Outfit): Rival => ({ name, country, outfit });
const finn = rival("Aatu Lehtovaara", "FI", { pants: 9, sleeves: 0, gloves: 0, helmet: 9, skis: 1 });
const norwegian = rival("Lars Hovden", "NO", { pants: 2, sleeves: 2, gloves: 0, helmet: 3, skis: 5 });
const slovene = rival("Matej Brezar", "SI", { pants: 3, sleeves: 0, gloves: 3, helmet: 0, skis: 2 });
const japanese = rival("Kenji Morioka", "JP", { pants: 4, sleeves: 4, gloves: 0, helmet: 4, skis: 1 });
const austrian = rival("Florian Hasenauer", "AT", { pants: 5, sleeves: 5, gloves: 0, helmet: 5, skis: 3 });
const pole = rival("Tomasz Wierzbicki", "PL", { pants: 6, sleeves: 6, gloves: 6, helmet: 0, skis: 4 });
const swiss = rival("Jonas Kellerhals", "CH", { pants: 7, sleeves: 7, gloves: 0, helmet: 7, skis: 6 });
const swede = rival("Mikael Sundqvist", "SE", { pants: 10, sleeves: 10, gloves: 1, helmet: 10, skis: 7 });

/** The eight computer jumpers, in the order of their places in the competition settings. */
export const RIVALS: readonly Rival[] = [finn, norwegian, slovene, japanese, austrian, pole, swiss, swede];

/**
 * The computer teams by team place, each told by its first jumper, whose country and colours the whole team takes. The
 * first team is the player's: it has no country and wears the player's colours.
 */
export const TEAM_LEADS: readonly (Rival | null)[] = [null, finn, norwegian, austrian];

const countryTeam = (lead: Rival, names: readonly string[]): Rival[] => [
  lead,
  ...names.map((name) => ({ ...lead, name })),
];

/**
 * The computer jumpers of a team competition, by slot: team place * 4 + member. The first team's first is a stand-in
 * for a player's place the computer takes.
 */
export const TEAM_RIVALS: readonly Rival[] = [
  swiss,
  pole,
  slovene,
  japanese,
  ...countryTeam(finn, ["Eero Nurmikallio", "Veikko Saarenheimo", "Otso Kivinummi"]),
  ...countryTeam(norwegian, ["Sindre Brattvoll", "Eirik Solheimsen", "Torgeir Myklebust"]),
  ...countryTeam(austrian, ["Jakob Pirchegger", "Simon Alpbacher", "Tobias Wiesenegger"]),
];

/**
 * Every different computer jumper of the two competitions, whom a room takes for its free places: those of the
 * individual one first, then the team mates. A room names one by the number here.
 */
export const ROOM_RIVALS: readonly Rival[] = [...RIVALS, ...TEAM_RIVALS.filter((one) => !RIVALS.includes(one))];

/** The colours of "Gracz 2" to "Gracz 8"; "Gracz 1" wears the outfit of the game's settings. */
export const PLAYER_OUTFITS: readonly Outfit[] = [
  { pants: 9, sleeves: 9, gloves: 0, helmet: 9, skis: 4 },
  { pants: 11, sleeves: 11, gloves: 0, helmet: 11, skis: 0 },
  { pants: 0, sleeves: 0, gloves: 8, helmet: 8, skis: 1 },
  { pants: 3, sleeves: 3, gloves: 0, helmet: 3, skis: 5 },
  { pants: 1, sleeves: 6, gloves: 6, helmet: 6, skis: 2 },
  { pants: 7, sleeves: 2, gloves: 2, helmet: 2, skis: 3 },
  { pants: 5, sleeves: 11, gloves: 11, helmet: 11, skis: 6 },
];
