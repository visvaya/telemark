import type { ChallengeSave } from "../../storage/challenge-save";
import { withKey } from "../../storage/challenge-save";
import { playerNameProblem } from "./names";

/** The name saved for the daily challenge, which rooms share, or an empty text. */
export const savedChallengeName = (challenge: ChallengeSave | null): string => challenge?.name ?? "";

/** A challenge save with the room player's name and key, keeping its days and pending jump. */
export const withRoomIdentity = (challenge: ChallengeSave | null, name: string, key: string): ChallengeSave => ({
  ...withKey(challenge, key),
  name,
});

export type RoomIdentity =
  | { readonly ok: true; readonly name: string; readonly key: string }
  | { readonly ok: false; readonly problem: "missing" | "bad" };

/** The identity a room connection says hello with: the challenge's key, or a fresh one, and the checked name. */
export function roomIdentity(challenge: ChallengeSave | null, typedName: string, newKey: () => string): RoomIdentity {
  const problem = playerNameProblem(typedName);
  if (problem !== null) return { ok: false, problem };
  const name = typedName.trim();
  const key = challenge?.key ?? newKey();
  return { ok: true, name, key };
}
