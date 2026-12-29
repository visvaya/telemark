/** The sections of the settings screen, in the order their headings stand on a phone. */
const SETTINGS_SECTIONS = ["steering", "picture", "sound", "results", "replays", "game"] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export { setFold } from "./folds";
