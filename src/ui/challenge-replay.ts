import { CHALLENGE_REVISION } from "../challenge/challenge-rules";
import type { Replay } from "../challenge/protocol";
import type { HillChoice } from "../game/hill-choice";
import { cleanTeamName } from "../game/team-competition";
import { decodeInputs } from "../storage/input-codec";
import { recordingSource, type ReplaySource } from "./jump-replay";

export interface ChallengeReplay {
  hill: HillChoice;
  replay: ReplaySource;
}

/**
 * What plays a jump of the challenge the server keeps; null for one that would not play true: made by another
 * revision of the game, on a hill this one lacks, or with input that cannot be read.
 */
export function challengeReplay(stored: Replay, hills: readonly HillChoice[]): ChallengeReplay | null {
  const hill = hills.find((known) => known.id === stored.hillId);
  const inputs = decodeInputs(stored.inputs);
  if (stored.revision !== CHALLENGE_REVISION || hill === undefined || inputs === null) return null;
  const source = recordingSource({ seed: stored.seed, inputs, pointsRule: "centimetre", newRecord: false });
  const name = cleanTeamName(stored.name);
  // Opened from the screen of the challenge, it leads back there, as a replay opened from the list does.
  return { hill, replay: { ...source, origin: "original", ...(name === undefined ? {} : { jumperName: name }) } };
}
