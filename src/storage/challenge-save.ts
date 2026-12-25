import { dayStartMs } from "../challenge/challenge-day";
import { CHALLENGE } from "../challenge/challenge-rules";
import { isAttemptId, isPlayerKey } from "../challenge/protocol";
import { field } from "../game/field";
import { cleanTeamName } from "../game/team-competition";

/** The most days kept: as many as the server can still hold jumps of. */
const MAX_CHALLENGE_DAYS = CHALLENGE.RETENTION_DAYS + 1;

/** A finished jump the server has not confirmed. */
export interface PendingJump {
  day: string;
  attempt: string;
  name: string;
  inputs: string;
  revision: number;
}

/** What the device keeps of the daily challenge. */
export interface ChallengeSave {
  /** The only proof of who jumps; made at the first start of an attempt. */
  key: string;
  /** The player's name in the table; empty while none was written. */
  name: string;
  /** The days with an attempt, oldest first, so that their results can be deleted. */
  days: readonly string[];
  pending: PendingJump | null;
}

const isDay = (v: unknown): v is string => typeof v === "string" && dayStartMs(v) !== null;

function pendingOf(v: unknown): PendingJump | null {
  const [day, attempt, inputs, revision] = ["day", "attempt", "inputs", "revision"].map((key) => field(v, key));
  const name = cleanTeamName(field(v, "name"));
  if (!isDay(day) || !isAttemptId(attempt) || name === undefined) return null;
  return typeof inputs === "string" && typeof revision === "number" ? { day, attempt, name, inputs, revision } : null;
}

/** The stored part of the save; null when there is none or its key is damaged, without which nothing of it works. */
export function parseChallenge(v: unknown): ChallengeSave | null {
  const key = field(v, "key");
  if (!isPlayerKey(key)) return null;
  const days = field(v, "days");
  const kept = Array.isArray(days) ? [...new Set(days.filter(isDay))] : [];
  return {
    key,
    name: cleanTeamName(field(v, "name")) ?? "",
    days: kept.slice(-MAX_CHALLENGE_DAYS),
    pending: pendingOf(field(v, "pending")),
  };
}

/** The device's part with a key: the one it has, or `key`. */
export const withKey = (challenge: ChallengeSave | null, key: string): ChallengeSave =>
  challenge ?? { key, name: "", days: [], pending: null };

export const withAttemptDay = (challenge: ChallengeSave, day: string): ChallengeSave =>
  challenge.days.includes(day)
    ? challenge
    : { ...challenge, days: [...challenge.days, day].slice(-MAX_CHALLENGE_DAYS) };

export const withPendingJump = (challenge: ChallengeSave, pending: PendingJump): ChallengeSave => ({
  ...challenge,
  pending,
});

export const withoutPendingJump = (challenge: ChallengeSave, attempt: string): ChallengeSave =>
  challenge.pending?.attempt === attempt ? { ...challenge, pending: null } : challenge;

/** Once the player asks for their results to be deleted; the days go one by one, as the server confirms them. */
export const withChallengeForgotten = (challenge: ChallengeSave): ChallengeSave => ({
  ...challenge,
  name: "",
  pending: null,
});

export const withoutChallengeDay = (challenge: ChallengeSave, day: string): ChallengeSave => ({
  ...challenge,
  days: challenge.days.filter((kept) => kept !== day),
});
