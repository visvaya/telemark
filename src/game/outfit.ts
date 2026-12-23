import { field } from "./field";

/**
 * The player's outfit as in the original's team colour editor (Dsj.dat texts "Spodnie", "Rękawy",
 * "Rękawice", "Kask", "Narty"): one of 12 colours per part, by index.
 */
export const OUTFIT_PARTS = ["pants", "sleeves", "gloves", "helmet", "skis"] as const;
export type OutfitPart = (typeof OUTFIT_PARTS)[number];
export type Outfit = Readonly<Record<OutfitPart, number>>;

/**
 * Number of colours in the original editor's palette (see OUTFIT_SWATCHES in render/palette).
 * @internal Exported for tests and tools; the game does not import it.
 */
export const OUTFIT_COLOR_COUNT = 12;

/** "Drużyna gracza 1" in the original: violet suit and sleeves, black gloves, blue helmet, brown skis. */
export const DEFAULT_OUTFIT: Outfit = { pants: 8, sleeves: 8, gloves: 0, helmet: 9, skis: 4 };

/**
 * Reads an outfit from stored data, keeping the fallback for any part that is missing or out of range; the fallback
 * is the default outfit unless a caller names another, as a team has its own default colours.
 */
export function parseOutfit(v: unknown, fallback: Outfit = DEFAULT_OUTFIT): Outfit {
  const read = (part: OutfitPart): number => {
    const value = field(v, part);
    return Number.isInteger(value) && typeof value === "number" && value >= 0 && value < OUTFIT_COLOR_COUNT
      ? value
      : fallback[part];
  };
  return {
    pants: read("pants"),
    sleeves: read("sleeves"),
    gloves: read("gloves"),
    helmet: read("helmet"),
    skis: read("skis"),
  };
}
