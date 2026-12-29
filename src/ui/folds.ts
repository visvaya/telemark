/** A set of folded items with one changed; the set given is left as it is. */
export function setFold<T>(folded: ReadonlySet<T>, item: T, fold: boolean): ReadonlySet<T> {
  const next = new Set(folded);
  if (fold) next.add(item);
  else next.delete(item);
  return next;
}

/** A record of folded sections with one toggled; the record given is left as it is. */
export function toggleFold<Folded extends Readonly<Record<string, boolean>>>(
  folded: Folded,
  key: keyof Folded,
): Folded {
  return { ...folded, [key]: folded[key] !== true };
}
