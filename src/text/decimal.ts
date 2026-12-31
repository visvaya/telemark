import type { PointsRule } from "../sim/jump-logic";
import { UI_TEXT } from "./ui-text";

/** A number as the language shown writes it: a decimal comma or a decimal point. */
export function formatDecimal(value: number, digits: number): string {
  return value.toFixed(digits).replace(".", UI_TEXT.format.decimalSeparator);
}

/**
 * A distance as the player reads it: to the centimetre, always with both digits of the hundredths, so that distances
 * line up under each other (100,37; 100,50; 100,00), or cut down to the half metre, as DSJ2 shows it.
 */
export function formatDistance(distanceM: number, halfMetres: boolean): string {
  return halfMetres ? formatDecimal(Math.trunc(distanceM * 2) / 2, 1) : formatDecimal(distanceM, 2);
}

/** Points as the player reads them: to the hundredth where they are counted so, to the tenth as DSJ2 writes them. */
export function formatPoints(points: number, rule: PointsRule): string {
  return formatDecimal(points, rule === "centimetre" ? 2 : 1);
}
