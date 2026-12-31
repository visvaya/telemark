import {
  COMPETITION_KINDS,
  DEFAULT_COMPETITION_SETTINGS,
  parseCompetitionSettings,
  type CompetitionKind,
  type CompetitionSettings,
} from "../game/competition";
import { parseSavedContest, type SavedContest } from "../game/contest-save";
import { DEFAULT_TURNS_SETUP, parseTurnsSetup, type TurnsSetup } from "../game/turns";
import { field } from "../game/field";
import { DEFAULT_OUTFIT, parseOutfit, type Outfit } from "../game/outfit";
import { DEFAULT_SENSITIVITY, parseSensitivity, type Sensitivity } from "../game/sensitivity";
import { LANGUAGE_IDS, type LanguageId } from "../text/language";
import { POINTS_RULES, type PointsRule } from "../sim/jump-logic";
import { parseChallenge, type ChallengeSave } from "./challenge-save";

/** Persistent data of the game, versioned so older saves can be migrated. */
const SAVE_SCHEMA_VERSION = 2;

export interface HillRecord {
  distanceM: number;
  points: number;
  /** ISO 8601 time of the jump. */
  dateIso: string;
  /**
   * Who jumped it: a name as the board writes it, or the number of a player who has none of their own, so that the
   * name is written in the language of the moment. Absent in records kept before it was stored.
   */
  holder?: string | number;
}

type LeanControl = "drag" | "tilt";
/** Where a finger that leans the jumper steers: on the two zones, or anywhere on the screen. */
export type TouchArea = "zones" | "screen";
/** Time of day of the hills: chosen at random per visit, or a fixed one. */
export type SceneryChoice = "varied" | "day" | "dusk" | "night";
/** The choices in the order the lists show them. */
export const SCENERY_CHOICES: readonly SceneryChoice[] = ["varied", "day", "dusk", "night"];
/** Weather on the hills: chosen at random per visit, or a fixed one. */
export type WeatherChoice = "varied" | "clear" | "snow" | "fog" | "snowFog";
export const WEATHER_CHOICES: readonly WeatherChoice[] = ["varied", "clear", "snow", "fog", "snowFog"];
/** The sounds of the jumps: the game's own, or the original's samples from the player's Dsj.dat. */
export type SoundSet = "own" | "original";
export const SOUND_SETS: readonly SoundSet[] = ["own", "original"];
/**
 * The top of both sound volumes. For the original's samples it is the scale of its sound setup: 40 is their recorded
 * level, 100 is x2.5. For the own sounds 100 is the level they are made at.
 */
export const VOLUME_MAX = 100;

/** The language of the game: a chosen one, or the one the browser asks for. */
export type LanguageChoice = LanguageId | "auto";
export const LANGUAGE_CHOICES: readonly LanguageChoice[] = ["auto", ...LANGUAGE_IDS];
/** The font of the signs the game's own fonts lack (kana, kanji): the game's pixel one, or the device's. */
export type SignFont = "pixel" | "system";
export const SIGN_FONTS: readonly SignFont[] = ["pixel", "system"];

export interface Settings {
  /**
   * How a touch screen leans the jumper: dragging the left pad or tilting the phone. Tilting by default; the game
   * falls back to the finger where the phone has no motion sensor or the player says no to it.
   */
  leanControl: LeanControl;
  /** Where a finger steers while it leans the jumper (added after version 2 too; the zones). */
  touchArea: TouchArea;
  vibration: boolean;
  /** Added after version 2 was introduced; older saves read it as the default. */
  scenery: SceneryChoice;
  /** Snowfall and fog (added after version 2 too; varied by default). */
  weather: WeatherChoice;
  /** The player's colours (added after version 2 too). */
  outfit: Outfit;
  /** Game sounds (added after version 2 too; on by default). */
  sound: boolean;
  /** How strongly the mouse, a dragged finger and the tilt lean the jumper (added after version 2 too). */
  sensitivity: Sensitivity;
  /** Whether the picture tells what to press and when on the hill (added after version 2 too; on). */
  hillHints: boolean;
  /** What is kept of the replays and what goes on its own (added after version 2 too). */
  replays: ReplaySettings;
  /** Whether the record of the hill runs beside each training jump as a ghost (added after version 2 too; on). */
  recordGhost: boolean;
  /** The last setup of a competition: hill, participants, watching (added after version 2 too). */
  competition: CompetitionSettings;
  /** The remembered setup of playing turns on one device: who is ticked and the hill, apart from the individual setup. */
  turns: TurnsSetup;
  /**
   * What releases that counted visits unless refused read (added after version 2 too; on). The answer is kept apart
   * (consent-store.ts) and written here as well, so that such a release, gone back to, honours a refusal.
   */
  countVisits: boolean;
  /** Whether the single-letter keys of the jump screen (R, P, S, Z, X) act (added after version 2 too; on). */
  letterShortcuts: boolean;
  /** Whether the jump view's bar and the competition board show distances in half metres, as DSJ2 does (added after version 2 too; off). */
  halfMetreDistances: boolean;
  /**
   * How training jumps and new competitions count points (added after version 2 too; to the centimetre). A
   * competition under way and a stored replay keep the rule they started with.
   */
  pointsRule: PointsRule;
  /**
   * Which sounds the game makes (added after version 2 too; own). The original's need its Dsj.dat; without it the
   * own play and the choice is kept.
   */
  soundSet: SoundSet;
  /** The volume of the original's sounds, 0 to VOLUME_MAX (added after version 2 too; the maximum). */
  originalVolume: number;
  /** The volume of the game's own sounds, on the same scale (added after version 2 too; the maximum). */
  ownVolume: number;
  /** Whether the original's sounds also tell the flashes of the green light and make falls louder (added after version 2 too; on). */
  originalImproved: boolean;
  /** The language of the texts (added after version 2 too; the browser's). */
  language: LanguageChoice;
  /** The font of a language's own signs on the screens (added after version 2 too; pixel). */
  signFont: SignFont;
}

/** The replays the game keeps besides the hill records, and the clean-up the player asked for. */
export interface ReplaySettings {
  /** How many of the last jumps are kept; 0 keeps none. */
  recentCount: number;
  /** Replays (not records) older than this many days go on their own; null keeps them. */
  maxAgeDays: number | null;
  /** The oldest replays (not records) go while all of them weigh more than this; null keeps them. */
  maxSizeKb: number | null;
  /** Whether a replay shows a slider under the picture, to go to a moment of it. */
  slider: boolean;
}

/** The numbers a player can choose for the replays, with their units in the names. */
export const REPLAY_SETTING_RANGES = {
  RECENT_COUNTS: [0, 5, 10, 20],
  MAX_AGE_DAYS_MIN: 1,
  MAX_AGE_DAYS_MAX: 3650,
  MAX_SIZE_KB_MIN: 100,
  MAX_SIZE_KB_MAX: 5000,
} as const;

const DEFAULT_REPLAY_SETTINGS: ReplaySettings = { recentCount: 5, maxAgeDays: null, maxSizeKb: null, slider: true };

export const DEFAULT_SETTINGS: Settings = {
  leanControl: "tilt",
  touchArea: "zones",
  vibration: true,
  scenery: "varied",
  weather: "varied",
  outfit: DEFAULT_OUTFIT,
  sound: true,
  sensitivity: DEFAULT_SENSITIVITY,
  hillHints: true,
  replays: DEFAULT_REPLAY_SETTINGS,
  recordGhost: true,
  competition: DEFAULT_COMPETITION_SETTINGS,
  turns: DEFAULT_TURNS_SETUP,
  countVisits: true,
  letterShortcuts: true,
  halfMetreDistances: false,
  pointsRule: "centimetre",
  soundSet: "own",
  originalVolume: VOLUME_MAX,
  ownVolume: VOLUME_MAX,
  originalImproved: true,
  language: "auto",
  signFont: "pixel",
};

export interface SaveData {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  /** Best jump per hill id (see HillChoice.id). */
  records: Record<string, HillRecord>;
  settings: Settings;
  /**
   * The competition under way of each kind, kept to go on with on the next visit; null when there is none (added
   * after version 2 was introduced; older saves read it as null, and so does one that is not consistent).
   */
  contests: Readonly<Record<CompetitionKind, SavedContest | null>>;
  /**
   * Stored competitions this game cannot read (a newer game's, or damaged), as they are stored: every write puts
   * them back, until a competition of this game takes their place. Absent when there is none; a kind listed here
   * has null in `contests`.
   */
  unreadContests?: Readonly<Partial<Record<CompetitionKind, unknown>>>;
  /** The daily challenge's part, stored under its own key; null until the first attempt, and when it is damaged. */
  challenge: ChallengeSave | null;
}

export function emptySave(): SaveData {
  const contests = { individual: null, team: null };
  const settings = { ...DEFAULT_SETTINGS };
  return { schemaVersion: SAVE_SCHEMA_VERSION, records: {}, settings, contests, challenge: null };
}

function asRecord(v: unknown): HillRecord | null {
  const distanceM = field(v, "distanceM");
  const points = field(v, "points");
  const dateIso = field(v, "dateIso");
  if (typeof distanceM !== "number" || !Number.isFinite(distanceM)) return null;
  if (typeof points !== "number" || !Number.isFinite(points)) return null;
  if (typeof dateIso !== "string") return null;
  const holder = parseHolder(field(v, "holder"));
  return { distanceM, points, dateIso, ...(holder === undefined ? {} : { holder }) };
}

/**
 * A player without a name of their own, as a record stores one (see `saveTexts`): the name versions up to 0.39
 * wrote, which they still read.
 */
const STORED_PLAYER_NAME = /^Gracz ([1-9]\d*)$/;

function parseHolder(v: unknown): string | number | undefined {
  if (typeof v === "number") return Number.isInteger(v) && v > 0 ? v : undefined;
  if (typeof v !== "string") return undefined;
  const player = STORED_PLAYER_NAME.exec(v)?.[1];
  return player === undefined ? v : Number(player);
}

/** The value of stored JSON; a text that is not JSON stands for itself, so it is kept as one that cannot be read. */
function storedValue(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return json;
  }
}

/**
 * The competitions from what the save holds and what the team competition's own key holds. Individual competitions
 * stay in the save, where released versions look for them; team ones have a key those versions leave alone. A team
 * competition in the save was written there by 0.38.0 or older and no write since has moved it, so it is the newer.
 */
function storedContests(inSave: unknown, teamJson: string | null): Pick<SaveData, "contests" | "unreadContests"> {
  const own = parseSavedContest(inSave);
  const released = own?.settings.kind === "team" ? own : null;
  const teamStored = released ?? (teamJson === null ? null : storedValue(teamJson));
  const apart = parseSavedContest(teamStored);
  const contests = {
    individual: released ? null : own,
    team: released ?? (apart?.settings.kind === "team" ? apart : null),
  };
  const unread: Partial<Record<CompetitionKind, unknown>> = {};
  if (own === null && inSave !== null) unread.individual = inSave;
  if (contests.team === null && teamStored !== null) unread.team = teamStored;
  return Object.keys(unread).length === 0 ? { contests } : { contests, unreadContests: unread };
}

function storedChallenge(json: string | null): ChallengeSave | null {
  return json === null ? null : parseChallenge(storedValue(json));
}

/**
 * Reads what is stored under the three keys: the save, the team competition and the daily challenge. A save that is
 * unreadable or from an unknown version yields an empty one, which counts no visits: the player may have said no.
 */
export function parseSave(
  json: string | null,
  teamJson: string | null = null,
  challengeJson: string | null = null,
): SaveData {
  const read = json === null ? null : readableSave(json, teamJson, challengeJson);
  if (read !== null) return read;
  const empty = json === null ? emptySave() : withSettings(emptySave(), { countVisits: false });
  return { ...empty, challenge: storedChallenge(challengeJson), ...storedContests(null, teamJson) };
}

/** Whether the text is a save written by a later version of the game, which this one must not write over. */
export function isLaterSave(json: string): boolean {
  const version = field(storedValue(json), "schemaVersion");
  return typeof version === "number" && version > SAVE_SCHEMA_VERSION;
}

/** Reads stored JSON; null when it is not a save of a version this game knows. */
export function readableSave(
  json: string,
  teamJson: string | null = null,
  challengeJson: string | null = null,
): SaveData | null {
  const raw = storedValue(json);
  const version = field(raw, "schemaVersion");
  // Version 1 had records only; version 2 adds settings.
  if (version !== 1 && version !== SAVE_SCHEMA_VERSION) return null;
  const records: Record<string, HillRecord> = {};
  const stored = field(raw, "records");
  if (typeof stored === "object" && stored !== null) {
    for (const [id, value] of Object.entries(stored)) {
      const rec = asRecord(value);
      if (rec) records[id] = rec;
    }
  }
  const settings = parseSettings(field(raw, "settings"));
  const contests = storedContests(field(raw, "contest") ?? null, teamJson);
  const challenge = storedChallenge(challengeJson);
  return { schemaVersion: SAVE_SCHEMA_VERSION, records, settings, challenge, ...contests };
}

/** The texts a save is stored as, under its three keys; a competition it could not read goes back where it was. */
export function saveTexts({ contests, unreadContests, challenge, ...save }: SaveData): {
  save: string;
  team: string;
  challenge: string;
} {
  const stored = (kind: CompetitionKind): unknown => unreadContests?.[kind] ?? contests[kind];
  // A number would be dropped by an older release still open in another tab, or one rolled back to.
  const records = Object.fromEntries(
    Object.entries(save.records).map(([hillId, record]) => [
      hillId,
      typeof record.holder === "number" ? { ...record, holder: `Gracz ${record.holder}` } : record,
    ]),
  );
  return {
    save: JSON.stringify({ ...save, records, contest: stored("individual") }),
    team: JSON.stringify(stored("team")),
    challenge: JSON.stringify(challenge),
  };
}

function parseSettings(v: unknown): Settings {
  const lean = field(v, "leanControl");
  const vibration = field(v, "vibration");
  const scenery = field(v, "scenery");
  const weather = field(v, "weather");
  const sound = field(v, "sound");
  const recordGhost = field(v, "recordGhost");
  const countVisits = field(v, "countVisits");
  const letterShortcuts = field(v, "letterShortcuts");
  const halfMetreDistances = field(v, "halfMetreDistances");
  const soundSet = field(v, "soundSet");
  const originalImproved = field(v, "originalImproved");
  const language = field(v, "language");
  const signFont = field(v, "signFont");
  // The name the setting had for a day, when it covered the flight only.
  const hillHints = field(v, "hillHints") ?? field(v, "flightHints");
  return {
    leanControl: lean === "tilt" || lean === "drag" ? lean : DEFAULT_SETTINGS.leanControl,
    touchArea: field(v, "touchArea") === "screen" ? "screen" : DEFAULT_SETTINGS.touchArea,
    vibration: typeof vibration === "boolean" ? vibration : DEFAULT_SETTINGS.vibration,
    scenery: SCENERY_CHOICES.find((s) => s === scenery) ?? DEFAULT_SETTINGS.scenery,
    weather: WEATHER_CHOICES.find((w) => w === weather) ?? DEFAULT_SETTINGS.weather,
    outfit: parseOutfit(field(v, "outfit")),
    sound: typeof sound === "boolean" ? sound : DEFAULT_SETTINGS.sound,
    sensitivity: parseSensitivity(field(v, "sensitivity")),
    hillHints: typeof hillHints === "boolean" ? hillHints : DEFAULT_SETTINGS.hillHints,
    replays: parseReplaySettings(field(v, "replays")),
    recordGhost: typeof recordGhost === "boolean" ? recordGhost : DEFAULT_SETTINGS.recordGhost,
    competition: parseCompetitionSettings(field(v, "competition")),
    turns: parseTurnsSetup(field(v, "turns")),
    countVisits: typeof countVisits === "boolean" ? countVisits : DEFAULT_SETTINGS.countVisits,
    letterShortcuts: typeof letterShortcuts === "boolean" ? letterShortcuts : DEFAULT_SETTINGS.letterShortcuts,
    halfMetreDistances:
      typeof halfMetreDistances === "boolean" ? halfMetreDistances : DEFAULT_SETTINGS.halfMetreDistances,
    pointsRule: POINTS_RULES.find((rule) => rule === field(v, "pointsRule")) ?? DEFAULT_SETTINGS.pointsRule,
    soundSet: SOUND_SETS.find((set) => set === soundSet) ?? DEFAULT_SETTINGS.soundSet,
    originalVolume: wholeWithin(field(v, "originalVolume"), 0, VOLUME_MAX) ?? DEFAULT_SETTINGS.originalVolume,
    ownVolume: wholeWithin(field(v, "ownVolume"), 0, VOLUME_MAX) ?? DEFAULT_SETTINGS.ownVolume,
    originalImproved: typeof originalImproved === "boolean" ? originalImproved : DEFAULT_SETTINGS.originalImproved,
    language: LANGUAGE_CHOICES.find((choice) => choice === language) ?? DEFAULT_SETTINGS.language,
    signFont: SIGN_FONTS.find((choice) => choice === signFont) ?? DEFAULT_SETTINGS.signFont,
  };
}

/** A whole number within the range, or null for anything else. */
function wholeWithin(v: unknown, min: number, max: number): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
}

function parseReplaySettings(v: unknown): ReplaySettings {
  const R = REPLAY_SETTING_RANGES;
  const recent = field(v, "recentCount");
  const slider = field(v, "slider");
  return {
    recentCount: R.RECENT_COUNTS.find((count) => count === recent) ?? DEFAULT_REPLAY_SETTINGS.recentCount,
    maxAgeDays: wholeWithin(field(v, "maxAgeDays"), R.MAX_AGE_DAYS_MIN, R.MAX_AGE_DAYS_MAX),
    maxSizeKb: wholeWithin(field(v, "maxSizeKb"), R.MAX_SIZE_KB_MIN, R.MAX_SIZE_KB_MAX),
    slider: typeof slider === "boolean" ? slider : DEFAULT_REPLAY_SETTINGS.slider,
  };
}

export function withSettings(save: SaveData, change: Partial<Settings>): SaveData {
  return { ...save, settings: { ...save.settings, ...change } };
}

/** The save after a change to what the device keeps of the daily challenge; the same save when nothing changed. */
export function withChallenge(
  save: SaveData,
  change: (challenge: ChallengeSave | null) => ChallengeSave | null,
): SaveData {
  const challenge = change(save.challenge);
  return challenge === save.challenge ? save : { ...save, challenge };
}

/** True when the jump beats the hill record: a clean jump with a distance beyond the stored one (falls never count). */
export function beatsRecord(jump: { distanceM: number; fell: boolean }, best: HillRecord | undefined): boolean {
  return !jump.fell && jump.distanceM > 0 && (best === undefined || jump.distanceM > best.distanceM);
}

/** Returns a new save with the jump stored if it beats the hill record. */
export function withJump(
  save: SaveData,
  hillId: string,
  jump: { distanceM: number; points: number; fell: boolean },
  now: Date,
  holder?: string | number,
): SaveData {
  if (!beatsRecord(jump, save.records[hillId])) return save;
  const record = { distanceM: jump.distanceM, points: jump.points, dateIso: now.toISOString() };
  return {
    ...save,
    records: { ...save.records, [hillId]: holder === undefined ? record : { ...record, holder } },
  };
}

/**
 * Which of two records of one hill stands when two windows hold different ones: the longer jump; between equal
 * ones, the newer (on the same date, the first). The merges of the save and of the replays follow this one rule.
 * Whether a new jump makes a record at all is beatsRecord's to say (strictly longer); this rule only picks between
 * records made in different windows.
 */
export function betterRecordOf(
  first: { distanceM: number; dateIso: string },
  second: { distanceM: number; dateIso: string },
): "first" | "second" {
  if (first.distanceM !== second.distanceM) return first.distanceM > second.distanceM ? "first" : "second";
  return first.dateIso >= second.dateIso ? "first" : "second";
}

/** The unread competitions of `from` that stay: those of the kinds `keeps` names. */
function unreadOf(from: SaveData, keeps: (kind: CompetitionKind) => boolean): Pick<SaveData, "unreadContests"> {
  const left = COMPETITION_KINDS.flatMap((kind) => {
    const unread = from.unreadContests?.[kind];
    return unread !== undefined && keeps(kind) ? [[kind, unread] as const] : [];
  });
  return left.length === 0 ? {} : { unreadContests: Object.fromEntries(left) };
}

/**
 * The save with the competition of this kind kept, or with none of it. A competition kept takes the place of an
 * unread one.
 */
export function withContest(save: SaveData, kind: CompetitionKind, contest: SavedContest | null): SaveData {
  if (save.contests[kind] === contest) return save;
  const { unreadContests: _unread, ...readable } = save;
  const unread = unreadOf(save, (other) => contest === null || other !== kind);
  return { ...readable, contests: { ...save.contests, [kind]: contest }, ...unread };
}

/**
 * A save read while the team competition's key could not be: the window's team competition stands in for it,
 * unless the save itself holds one.
 */
export function withTeamOf(read: SaveData, window: SaveData): SaveData {
  if (read.contests.team !== null) return read;
  const { unreadContests: _unread, ...rest } = read;
  const unread = window.unreadContests?.team;
  return {
    ...rest,
    contests: { ...read.contests, team: window.contests.team },
    ...unreadOf({ ...read, unreadContests: { ...read.unreadContests, team: unread } }, () => true),
  };
}

/**
 * The save to store when a window writes `mine` over `stored` (another window may have stored since): per hill the
 * record that stands (betterRecordOf), and the settings and the competitions of `mine`, as the last written. An
 * unreadable competition stays unless `mine` keeps one of its kind, and only as `disk`, the one of the two just read
 * from the storage, has it: what a window remembers may have been ended or changed by another one since.
 */
export function mergedSave(stored: SaveData, mine: SaveData, disk: SaveData = stored): SaveData {
  const records: Record<string, HillRecord> = { ...stored.records };
  for (const [hillId, record] of Object.entries(mine.records)) {
    const held = records[hillId];
    if (held === undefined || betterRecordOf(record, held) === "first") records[hillId] = record;
  }
  const { unreadContests: _remembered, ...own } = mine;
  // A window that has not heard of another one's key must not drop it, or the results under it.
  const challenge = own.challenge ?? stored.challenge;
  return { ...own, records, challenge, ...unreadOf(disk, (kind) => own.contests[kind] === null) };
}
