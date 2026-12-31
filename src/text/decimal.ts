import type { PointsRule } from "../sim/jump-logic";
import { UI_TEXT } from "./ui-text";

/** A number as the language shown writes it: a decimal comma or a decimal point. */
export function formatDecimal(value: number, digits: number): string {
  return value.toFixed(digits).replace(".", UI_TEXT.format.decimalSeparator);
}

/**
 * A distance as the player reads it: as measured, to the centimetre with the zero of the hundredths dropped
 * (100,37; 100,5; 100,0), or cut down to the half metre, as DSJ2 shows it.
 */
export function formatDistance(distanceM: number, halfMetres: boolean): string {
  if (halfMetres) return formatDecimal(Math.trunc(distanceM * 2) / 2, 1);
  const text = formatDecimal(distanceM, 2);
  return text.endsWith("0") ? text.slice(0, -1) : text;
}

/**
 * A distance where players are compared with each other, in a room and in a game of turns: both digits of the
 * hundredths, so that the values line up, or the half metre.
 */
export function formatExactDistance(distanceM: number, halfMetres: boolean): string {
  return halfMetres ? formatDistance(distanceM, true) : formatDecimal(distanceM, 2);
}

/** Points as the player reads them: to the hundredth where they are counted so, to the tenth as DSJ2 writes them. */
export function formatPoints(points: number, rule: PointsRule): string {
  return formatDecimal(points, rule === "centimetre" ? 2 : 1);
}
