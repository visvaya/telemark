/** The sections of the settings screen, in the order their headings stand on a phone. */
const SETTINGS_SECTIONS = ["steering", "picture", "sound", "results", "replays", "game"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** The sections the player folded; all start open, and the game keeps them while it is open. */
export function setFold(
  folded: ReadonlySet<SettingsSection>,
  section: SettingsSection,
  fold: boolean,
): ReadonlySet<SettingsSection> {
  const next = new Set(folded);
  if (fold) next.add(section);
  else next.delete(section);
  return next;
}
