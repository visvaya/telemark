import type { HillSpec } from "../hills/hill-spec";
import { OWN_HILL_SPECS } from "../hills/own-hills";
import type { HillProfile } from "../sim/hill-profile";
import { buildHillProfile } from "../sim/hill-setup";
import type { OriginalHill } from "../original/original-hills";
import type { CountryCode } from "../render/flags";
import { markOwnHillProfile } from "../render/hill-layer-tables";
import { DEFAULT_HILL_LOOK, type HillLook } from "../render/hill-look";
import { UI_LANGUAGE, UI_TEXT } from "../text/ui-text";

/** A hill the player can pick, from this project or from the player's original files. */
export interface HillChoice {
  id: string;
  name: string;
  kPointM: number;
  profile: HillProfile;
  /** How the hill looks besides its profile. */
  look: HillLook;
  source: "own" | "original";
  /** Country the hill stands in, for its flag; this project's own hills are Polish. */
  country: CountryCode | null;
}

/**
 * Ids of this project's hills whose profile was replaced under a new id, or that were replaced by other hills:
 * replays and records made on them belong to a hill the game no longer has.
 */
export const RETIRED_OWN_HILL_IDS: ReadonlySet<string> = new Set([
  "own-1",
  "own-2",
  "own-4",
  "own-5",
  "own-6",
  "own-7",
  "own-8",
  "own-9",
  "own-10",
  "own-11",
  "own-12",
  "own-13",
]);

/**
 * The name of a hill as the player sees it, in the language shown: a hill of this project by its id, a hill of the
 * original by its number; any other, and one the catalog no longer holds, as `name` has it.
 */
export function shownHillName({ id, name }: { id: string; name: string }): string {
  const number = originalHillNumber(id);
  if (number !== null) return fallbackHillName(number);
  const own: Readonly<Record<string, string>> = UI_TEXT.ownHills;
  return Object.hasOwn(own, id) ? (own[id] ?? name) : name;
}

/**
 * A hill of this project, built from its data.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function hillChoiceOf(spec: HillSpec): HillChoice {
  const profile = buildHillProfile(spec.profile.inrun, spec.profile.landing);
  // An own hill's scene reaches as far as its outrun needs; the original's hills keep the original's.
  markOwnHillProfile(profile);
  return {
    id: spec.id,
    // Read when shown, so that it follows the language.
    get name() {
      return shownHillName(spec);
    },
    kPointM: spec.kPointM,
    source: "own",
    country: "PL",
    look: spec.look,
    profile,
  };
}

/** Hills made for this project (not taken from the original game). */
export const OWN_HILLS: readonly HillChoice[] = OWN_HILL_SPECS.map(hillChoiceOf);

/**
 * Country of each hill of v2.10P by its number: 1-32 are named after countries (in this order in Dsj.dat),
 * 33-37 are Polish hills (Zakopane 1 and 2, Karpacz, Wisła, Szczyrk). By number, not by name, because
 * the names come from the player's file and differ between language versions.
 * @internal Exported for tests and tools; the game does not import it.
 */
// oxfmt-ignore
export const ORIGINAL_HILL_COUNTRY: readonly CountryCode[] = [
  "FI", "CH", "CZ", "BY", "AT", "US", "LV", "PL", "JP", "BE", "IS", "ENG", "DE", "EE", "NO", "AU",
  "IE", "UA", "HU", "SE", "IT", "DK", "SK", "CA", "LT", "KZ", "CN", "FR", "NL", "RU", "KR", "SI",
  "PL", "PL", "PL", "PL", "PL",
];

/**
 * Name of an original hill by its number: hills 1-32 are named after their country, 33-37 after a town. In Polish
 * these are the names the Polish v2.10P stores in Dsj.dat (checked against the file in the golden test), so the .dat
 * file is optional.
 * @internal Exported for tests and tools; the game does not import it.
 */
export function fallbackHillName(number: number): string {
  const country = ORIGINAL_HILL_COUNTRY[number - 1];
  if (number <= 32 && country !== undefined) return UI_TEXT.flags.countryName[country];
  return UI_TEXT.townHills[number - 33] ?? UI_TEXT.fallbackHill(number);
}

/** The id under which a hill of the original, by its number (1 to 37), is offered. */
export const originalHillId = (hillNumber: number): string => `original-${hillNumber}`;

/** The number of a hill of the original from its id; null for any other hill. */
export function originalHillNumber(id: string): number | null {
  const match = /^original-([1-9]\d?)$/.exec(id);
  return match ? Number(match[1]) : null;
}

export function originalHillChoices(hills: readonly Omit<OriginalHill, "definition">[]): HillChoice[] {
  return hills.map((h) => ({
    id: originalHillId(h.number),
    // The names in the player's Dsj.dat are Polish: only the Polish game shows them.
    get name() {
      return (UI_LANGUAGE === "pl" ? h.name : null) ?? fallbackHillName(h.number);
    },
    kPointM: h.kPointM,
    profile: h.profile,
    look: h.look ?? DEFAULT_HILL_LOOK,
    source: "original",
    country: ORIGINAL_HILL_COUNTRY[h.number - 1] ?? null,
  }));
}
