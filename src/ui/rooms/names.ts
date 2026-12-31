import { isNameAllowed } from "../../challenge/name-check";
import { cleanTeamName } from "../../game/team-competition";
import type { RoomPlayerView } from "../../multiplayer/room-protocol";
import { ROOM } from "../../multiplayer/room-rules";

/** Why a name cannot be used, or null when it can. */
export type NameProblem = "missing" | "bad";

/**
 * A player's name with its number when another player in the room has the same name. No name can hold the "#",
 * so a numbered name never reads as one that somebody typed.
 */
export const numberedName = (name: string, number: number): string => `${name}${numberSuffix(number)}`;

/** What follows a name that needs its number, and nothing for the first of that name. */
export const numberSuffix = (number: number): string => (number > 1 ? ` #${number}` : "");

/** The name of a player in the room, from the current view or the fallback the message carries. */
export function playerNameOf(players: readonly RoomPlayerView[], id: string, fallback: string): string {
  const player = players.find((one) => one.id === id);
  return player === undefined ? fallback : numberedName(player.name, player.number);
}

/** Why a name typed in a room field cannot stand, checked as the room checks it. */
export function playerNameProblem(text: string): NameProblem | null {
  const clean = cleanTeamName(text);
  if (clean === undefined) return "missing";
  return isNameAllowed(clean) ? null : "bad";
}

/** The optional room name: null for an empty one, or null with `ok` false when the room would refuse it. */
export function readRoomName(text: string): { ok: true; name: string | null } | { ok: false } {
  const clean = cleanTeamName(text);
  if (clean === undefined) return { ok: true, name: null };
  return isNameAllowed(clean) ? { ok: true, name: clean } : { ok: false };
}

/** At most the room's longest chat line, counted in code points so a surrogate pair is never cut. */
export const clampChatDraft = (text: string): string => Array.from(text).slice(0, ROOM.CHAT_MAX_CHARS).join("");
