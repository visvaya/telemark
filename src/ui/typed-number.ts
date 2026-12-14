/** A number field's text as the player left it: a positive number, or null for empty, zero, negative or no number. */
export function typedPositive(text: string): number | null {
  const value = Number(text);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** A number field's text as a count of things to act on: a whole number from 1, or null for anything else. */
export function typedCount(text: string): number | null {
  const count = Math.trunc(Number(text));
  return Number.isSafeInteger(count) && count >= 1 ? count : null;
}
