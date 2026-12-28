import type { CompetitionSettings, CpuLevelSetting } from "../game/competition";
import { withDetail, type Details } from "../game/team-competition";
import { replaced } from "./setup-parts";

/** The place of a jumper in an individual competition: a player or a computer rival. */
export interface Place {
  readonly kind: "player" | "cpu";
  readonly slot: number;
}

/** What is set for this place: its name, country and colours of its own, where there are any. */
export function detailsOf(place: Place, settings: CompetitionSettings): Details {
  if (place.kind === "cpu") {
    const cpu = settings.cpus[place.slot];
    if (cpu === undefined) return {};
    return {
      ...(cpu.name === undefined ? {} : { name: cpu.name }),
      ...(cpu.country === undefined ? {} : { country: cpu.country }),
      ...(cpu.outfit === undefined ? {} : { outfit: cpu.outfit }),
    };
  }
  return settings.playerDetails[place.slot] ?? {};
}

/** The settings with one detail of this place changed; undefined takes the default back. */
export function withCompetitorDetail<K extends keyof Details>(
  place: Place,
  settings: CompetitionSettings,
  key: K,
  value: Details[K] | undefined,
): CompetitionSettings {
  if (place.kind === "cpu") {
    const cpu = settings.cpus[place.slot];
    if (cpu === undefined) return settings;
    const next = withDetail(detailsOf(place, settings), key, value);
    return {
      ...settings,
      cpus: replaced(settings.cpus, place.slot, { on: cpu.on, level: cpu.level, ...next }),
    };
  }
  const current = settings.playerDetails[place.slot] ?? {};
  return {
    ...settings,
    playerDetails: replaced(settings.playerDetails, place.slot, withDetail(current, key, value)),
  };
}

/** The settings with the level of a computer rival changed. */
export function withCpuLevel(place: Place, settings: CompetitionSettings, level: CpuLevelSetting) {
  if (place.kind !== "cpu") return settings;
  const cpu = settings.cpus[place.slot];
  if (cpu === undefined) return settings;
  return { ...settings, cpus: replaced(settings.cpus, place.slot, { ...cpu, level }) };
}
