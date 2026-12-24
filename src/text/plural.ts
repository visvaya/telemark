import type { LanguageId } from "./language";

/** The Polish plural form a count takes: "one" (1), "few" (2-4, 22-24, ..., but not 12-14) or "many" (the rest). */
export type PluralForm = "one" | "few" | "many";

export function pluralForm(count: number): PluralForm {
  if (count === 1) return "one";
  const units = count % 10;
  const tens = count % 100;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? "few" : "many";
}

/** The words of a counted phrase by the plural category of its language; "other" serves the ones left out. */
type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** Picks the form for a count by the rules the platform has for the language. */
export function pluralIn(language: LanguageId): (count: number, forms: PluralForms) => string {
  const rules = new Intl.PluralRules(language);
  return (count, forms) => forms[rules.select(count)] ?? forms.other;
}
