import type { BorlandRandom } from "../sim/borland-random";
import { CPU_LEVEL_COUNT, drawCpuForm, drawCpuTalents } from "../sim/cpu-pilot";
import type { Competitor, JumpScore } from "./competition";

/**
 * What individual and team competitions share. It imports nothing from their modules at run time, so both may use it.
 */

/** The level setting that draws a level for each competition (the original's "random"). */
const CPU_LEVEL_RANDOM = CPU_LEVEL_COUNT;
/** Level settings in the order the setup offers them: weakest, weak, average, good, super, random. */
export const CPU_LEVEL_SETTINGS = [0, 1, 2, 3, 4, CPU_LEVEL_RANDOM] as const;
export type CpuLevelSetting = (typeof CPU_LEVEL_SETTINGS)[number];

export const levelOf = (v: unknown): CpuLevelSetting | undefined => CPU_LEVEL_SETTINGS.find((level) => level === v);

/**
 * Computer jumpers drawn from `rng`: the talents of all of them first (as at the start of a cup in the original), then
 * their forms (as at the start of a competition).
 */
export function drawCpuJumpers(
  jumpers: readonly { slot: number; level: CpuLevelSetting }[],
  rng: BorlandRandom,
): Competitor[] {
  const talents = jumpers.map(({ slot, level }) => ({ slot, talents: drawCpuTalents(level, rng) }));
  return talents.map(({ slot, talents: t }) => ({ kind: "cpu", slot, record: { ...drawCpuForm(rng), ...t } }));
}

/** Fisher-Yates over 0..count-1 with the original's generator. */
export function shuffled(count: number, rng: BorlandRandom): number[] {
  const out = Array.from({ length: count }, (_v, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = rng.below(i + 1);
    const a = out[i] ?? 0;
    out[i] = out[j] ?? 0;
    out[j] = a;
  }
  return out;
}

/**
 * Points in whole hundredths, the finest either rule counts in, so sums of the simulation's single-precision points
 * compare as shown.
 */
export const hundredths = (points: number): number => Math.round(points * 100);

/**
 * The classification of entries given in the order that settles their ties: by the total of their jumps, the higher
 * first; entries on the same total share a place and keep the given order. Entries without a jump are left out.
 */
export function classify<T extends { scores: readonly (JumpScore | null)[] }>(
  entries: readonly T[],
): (T & { place: number; totalPoints: number })[] {
  const rows = entries
    .filter((entry) => entry.scores.some((s) => s !== null))
    .map((entry) => ({
      entry,
      total: entry.scores.reduce((sum, s) => sum + (s === null ? 0 : hundredths(s.points)), 0),
    }))
    .toSorted((a, b) => b.total - a.total);
  return rows.map(({ entry, total }) => ({
    ...entry,
    place: rows.findIndex((o) => o.total === total) + 1,
    totalPoints: total / 100,
  }));
}
