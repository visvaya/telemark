/** A text of the form "label: value", split for a row that shows its value at the right end. */
export function splitRowText(text: string): { label: string; value: string | null } {
  const match = /^(.*?)[\s\u00a0]*[:：]\s*(.+)$/u.exec(text);
  if (match === null) return { label: text, value: null };
  return { label: match[1] ?? text, value: match[2] ?? null };
}
