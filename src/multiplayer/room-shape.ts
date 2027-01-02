import { levelOf } from "../game/competition-common";
import { ROOM_RIVALS } from "../game/competition-rivals";
import { ROOM_PHASES } from "./room-protocol";
import { ROOM } from "./room-rules";
import type { RoomState } from "./room";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const isScore = (v: unknown): v is Record<string, unknown> =>
  isObject(v) && isNumber(v["distanceM"]) && isNumber(v["points"]) && typeof v["fell"] === "boolean";

const isJump = (v: unknown): boolean => isScore(v) && isText(v["inputs"]);

const isPlaces = (v: unknown): boolean => Array.isArray(v) && v.every((place) => place === null || isNumber(place));

const isRecord = (v: unknown): boolean =>
  isObject(v) && ["form1", "form2", "talent1", "talent2", "level"].every((key) => isNumber(v[key]));

function isComputer(v: unknown): boolean {
  if (!isObject(v)) return false;
  const jumps = v["jumps"];
  return (
    isNumber(v["person"]) &&
    ROOM_RIVALS[v["person"]] !== undefined &&
    isRecord(v["record"]) &&
    Array.isArray(jumps) &&
    jumps.every((jump) => jump === null || isScore(jump)) &&
    isPlaces(v["hillPlaces"])
  );
}

function isPlayer(v: unknown): boolean {
  if (!isObject(v)) return false;
  const jumps = v["jumps"];
  return (
    isText(v["id"]) &&
    isText(v["shortId"]) &&
    isText(v["name"]) &&
    typeof v["connected"] === "boolean" &&
    (v["disconnectedAtMs"] === null || isNumber(v["disconnectedAtMs"])) &&
    (v["holdUntilMs"] === null || isNumber(v["holdUntilMs"])) &&
    typeof v["ready"] === "boolean" &&
    (v["readyAtMs"] === null || isNumber(v["readyAtMs"])) &&
    isNumber(v["joinedAtMs"]) &&
    isNumber(v["joinsFromRound"]) &&
    (v["network"] === null || isText(v["network"])) &&
    Array.isArray(jumps) &&
    jumps.every((jump) => jump === null || isJump(jump)) &&
    isPlaces(v["hillPlaces"])
  );
}

const isMeter = (v: unknown): boolean =>
  isObject(v) && isNumber(v["granted"]) && isNumber(v["spent"]) && isNumber(v["day"]);

const isBan = (v: unknown): boolean =>
  isObject(v) &&
  isText(v["id"]) &&
  isText(v["name"]) &&
  isText(v["player"]) &&
  (v["network"] === null || isText(v["network"])) &&
  isNumber(v["bannedAtMs"]);

const isClaim = (v: unknown): boolean => isObject(v) && isText(v["player"]) && isNumber(v["lostAtMs"]);

const isAccess = (v: unknown): boolean => v === "hidden" || v === "closed" || v === "open";

const isHeader = (v: Record<string, unknown>): boolean =>
  v["schemaVersion"] === ROOM.SCHEMA_VERSION &&
  isText(v["id"]) &&
  isText(v["code"]) &&
  isAccess(v["access"]) &&
  (v["name"] === null || isText(v["name"])) &&
  isNumber(v["places"]) &&
  v["places"] >= ROOM.MIN_PLACES &&
  v["places"] <= ROOM.MAX_PLAYERS &&
  typeof v["chatOn"] === "boolean" &&
  Array.isArray(v["silenced"]) &&
  v["silenced"].every(isText) &&
  isNumber(v["createdAtMs"]) &&
  ROOM_PHASES.some((phase) => phase === v["phase"]) &&
  typeof v["ended"] === "boolean" &&
  Array.isArray(v["hillIds"]) &&
  v["hillIds"].length > 0 &&
  v["hillIds"].every(isText) &&
  typeof v["doubleCup"] === "boolean" &&
  (v["computerLevel"] === null || levelOf(v["computerLevel"]) !== undefined) &&
  (v["hostId"] === null || isText(v["hostId"]));

const isLeadership = (v: Record<string, unknown>): boolean =>
  (v["leaderLostAtMs"] === null || isNumber(v["leaderLostAtMs"])) &&
  (v["leaderTakeoverAtMs"] === null || isNumber(v["leaderTakeoverAtMs"])) &&
  Array.isArray(v["reclaims"]) &&
  v["reclaims"].every(isClaim) &&
  isNumber(v["leaderActAtMs"]) &&
  (v["nextRoundAtMs"] === null || isNumber(v["nextRoundAtMs"]));

const isRound = (v: Record<string, unknown>): boolean =>
  isNumber(v["round"]) &&
  (v["roundStartedAtMs"] === null || isNumber(v["roundStartedAtMs"])) &&
  (v["roundSeed"] === null || isNumber(v["roundSeed"])) &&
  isNumber(v["lastActivityMs"]) &&
  isNumber(v["nextPlayerNumber"]) &&
  Array.isArray(v["players"]) &&
  v["players"].every(isPlayer) &&
  Array.isArray(v["computers"]) &&
  v["computers"].every(isComputer) &&
  Array.isArray(v["bans"]) &&
  v["bans"].every(isBan) &&
  Array.isArray(v["seen"]) &&
  v["seen"].every(isText);

const isTail = (v: Record<string, unknown>): boolean =>
  isMeter(v["meter"]) &&
  (v["alarmAtMs"] === null || isNumber(v["alarmAtMs"])) &&
  (v["lossCheckAtMs"] === null || isNumber(v["lossCheckAtMs"])) &&
  isNumber(v["deleteFailures"]) &&
  isText(v["networkKey"]) &&
  isNumber(v["listedRevision"]) &&
  isNumber(v["listedReportedRevision"]) &&
  (v["listedReportedAtMs"] === null || isNumber(v["listedReportedAtMs"])) &&
  (v["owner"] === null || isText(v["owner"])) &&
  Array.isArray(v["listChangesAtMs"]) &&
  v["listChangesAtMs"].every(isNumber);

/** Whether a parsed value has the shape of a stored room state of this schema version. */
export function isRoomStateShape(v: unknown): v is RoomState {
  return isObject(v) && isHeader(v) && isLeadership(v) && isRound(v) && isTail(v);
}
