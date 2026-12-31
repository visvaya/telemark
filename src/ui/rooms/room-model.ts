import { OWN_HILLS, shownHillName } from "../../game/hill-choice";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomPlayerView, RoomPhase, RoomView } from "../../multiplayer/room-protocol";
import type { RoomAccess } from "../../multiplayer/room-rules";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { numberedName } from "./names";
const S = () => ROOMS_TEXT.state;
const A = () => ROOMS_TEXT.access;

/** The leader's tools for another player, in the order the player screen shows them. */
export type LeaderTool = "silence" | "unsilence" | "handOver" | "remove" | "ban";

/** The label of an own hill as rooms show it. */
export function hillLabelOf(hillId: string): string {
  const hill = OWN_HILLS.find((one) => one.id === hillId);
  return hill === undefined ? hillId : UI_TEXT.hillLabel(shownHillName(hill), hill.kPointM);
}

/** The own hills a room may use, as the leader chooses between them. */
export const ownHillChoices = (): readonly { readonly id: string; readonly label: string }[] =>
  OWN_HILLS.map((hill) => ({ id: hill.id, label: UI_TEXT.hillLabel(shownHillName(hill), hill.kPointM) }));

/** The player whose own row this is, or null when the view has none. */
export const ownPlayerOf = (view: RoomView): RoomPlayerView | null => view.players.find((player) => player.own) ?? null;

/** Whether this player leads the room. */
export function isLeader(view: RoomView): boolean {
  const own = ownPlayerOf(view);
  return own !== null && view.hostId !== null && own.id === view.hostId;
}

/** Whether a player is ready; the leader is ready whenever they are connected. */
const isReady = (player: RoomPlayerView): boolean => (player.host ? player.connected : player.ready);

/** A player's state while a round is under way, as every screen names it. */
export type PlayerActivity = "gate" | "flying" | "offline";

/** The word for a player on the gate, in flight or without a connection. */
export function playerActivityText(activity: PlayerActivity): string {
  if (activity === "gate") return S().gate;
  if (activity === "flying") return S().flying;
  return S().offline;
}

/** What a player's row says they are doing. A player without a connection is shown as such. */
export function playerStateText(player: RoomPlayerView, phase: RoomPhase): string {
  if (!player.connected) return playerActivityText("offline");
  if (phase === "round") {
    if (player.phase === "flying" || player.phase === "gate") return playerActivityText(player.phase);
  }
  return isReady(player) ? S().ready : S().waiting;
}

/** The name of a player in the room, with the number when names repeat; a screen divides it where it draws it. */
export const playerShownName = (player: RoomPlayerView): string => numberedName(player.name, player.number);

/** How many players are ready, and how many there are. The leader counts while connected. */
export function readyCount(view: RoomView): { readonly ready: number; readonly total: number } {
  return {
    ready: view.players.filter(isReady).length,
    total: view.players.length,
  };
}

/** The tools the leader gets for another player; none for a player who does not lead or for oneself. */
export function leaderToolsFor(view: RoomView, target: RoomPlayerView): readonly LeaderTool[] {
  if (!isLeader(view) || target.own) return [];
  return [
    target.silenced ? "unsilence" : "silence",
    ...(target.connected ? (["handOver"] as const) : []),
    "remove",
    "ban",
  ];
}

/** Whether leaving must ask first: the leader with others there, or a contest under way. */
export function leaveNeedsQuestion(view: RoomView): boolean {
  if (view.phase === "round" || view.phase === "between") return true;
  return isLeader(view) && view.players.some((player) => !player.own);
}

const ACCESS_NAMES: Readonly<Record<RoomAccess, () => string>> = {
  hidden: () => A().hidden,
  closed: () => A().closed,
  open: () => A().open,
};

const ACCESS_NOTES: Readonly<Record<RoomAccess, () => string>> = {
  hidden: () => A().hiddenNote,
  closed: () => A().closedNote,
  open: () => A().openNote,
};

/** The name of who may enter the room, as the choice and the room screen show it. */
export const accessName = (access: RoomAccess): string => ACCESS_NAMES[access]();

/** The line under an access choice that says what it means. */
export const accessNote = (access: RoomAccess): string => ACCESS_NOTES[access]();

/** The link sent to a player: the address of the game and the room's code in the fragment. */
export function roomShareUrl(address: string, code: string): string {
  const base = address.replace(/\/+$/u, "");
  return `${base}/#room=${encodeURIComponent(code)}`;
}

/** The refusal a screen shows: one that came after it opened, none while it is quiet, and never the end of the room. */
export function refusalOnScreen(
  refusal: RoomConnectionState["refusal"],
  earlier: RoomConnectionState["refusal"],
  quiet = false,
): RoomConnectionState["refusal"] {
  if (quiet || refusal === null || refusal === earlier) return null;
  return refusal.reason === "removed" || refusal.reason === "banned" ? null : refusal;
}

/** What the settings screen chose to enter the room as, beside the access the view has shown so far. */
export interface AccessChoiceState {
  readonly room: RoomAccess;
  readonly chosen: RoomAccess;
}

/** A newer access choice survives the answer to an older one: reset only when it equals the old or the new room value. */
export function settleAccessChoice(state: AccessChoiceState, room: RoomAccess): AccessChoiceState {
  if (state.room === room) return state;
  const chosen = state.chosen === state.room || state.chosen === room ? room : state.chosen;
  return { room, chosen };
}
