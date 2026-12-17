import { ORIGINAL_SOUND_ID, playedBytes, type OriginalSamples, type OriginalSoundId } from "../audio/original-sound";
import { readResource } from "./dsj-dat";

export type OriginalSoundsResult =
  | { readonly ok: true; readonly samples: OriginalSamples }
  /** The first sample that is not there, or that is cut short or too short to play. */
  | { readonly ok: false; readonly reason: "missing" | "damaged"; readonly id: OriginalSoundId };

/** The samples of the original's data file; each resource is one sample in the layout the game plays. */
export function readOriginalSounds(dat: Uint8Array): OriginalSoundsResult {
  const samples = new Map<OriginalSoundId, Uint8Array>();
  for (const id of Object.values(ORIGINAL_SOUND_ID)) {
    let resource: Uint8Array | null;
    try {
      resource = readResource(dat, id);
    } catch {
      return { ok: false, reason: "damaged", id };
    }
    if (resource === null) return { ok: false, reason: "missing", id };
    if (playedBytes(resource.length) <= 0) return { ok: false, reason: "damaged", id };
    samples.set(id, resource.slice());
  }
  return { ok: true, samples };
}
