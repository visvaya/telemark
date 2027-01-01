import { OWN_HILLS, shownHillName } from "../../game/hill-choice";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomPlayerView, RoomPhase, RoomView } from "../../multiplayer/room-protocol";
import type { RoomAccess } from "../../multiplayer/room-rules";
import { hillIndexOf, isLastRoundOfHill, scheduleOf } from "../../multiplayer/room-schedule";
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

/** How many competitions the room's hills make: twice as many as the hills in a double series. */
export const competitionsOf = (view: RoomView): number => scheduleOf(view).length;

/** The hill of a competition of the schedule, with which of how many it is when there are several. */
function competitionHillTitle(schedule: readonly string[], index: number): string {
  const label = hillLabelOf(schedule[index] ?? "");
  if (schedule.length <= 1) return label;
  const title = UI_TEXT.screenBar.nextEvent(label, index + 1, schedule.length);
  // "2 of 3" goes to the next line as one piece, not with its last number left alone.
  const counter = UI_TEXT.screenBar.event(index + 1, schedule.length);
  return title.replace(counter, counter.replaceAll(" ", String.fromCodePoint(160)));
}

/** The hill of the shown round, as the screens after a jump name it. */
export const seriesHillTitleOf = (view: RoomView): string =>
  competitionHillTitle(scheduleOf(view), hillIndexOf(view.round));

/** The hill that comes after this break, or null when the break is between the rounds of one hill. */
export const nextHillTitleOf = (view: RoomView): string | null =>
  view.phase === "between" && isLastRoundOfHill(view.round)
    ? competitionHillTitle(scheduleOf(view), hillIndexOf(view.round) + 1)
    : null;

/** "3 of 5" for the hill of the shown round, or null in a room of one competition. */
export function competitionNumberOf(view: RoomView): string | null {
  const total = competitionsOf(view);
  return total > 1 ? UI_TEXT.screenBar.event(hillIndexOf(view.round) + 1, total) : null;
}

/** What the lobby says of the hills: the one hill, or how many competitions there are. */
export function lobbyHillsValue(view: RoomView): string {
  const total = competitionsOf(view);
  return total > 1 ? UI_TEXT.competition.eventCount(total) : hillLabelOf(view.hillId);
}

/** Whether leaving now takes the own jumps off the results: a contest goes on and the player takes part in it. */
export function leavingLosesJumps(view: RoomView): boolean {
  const own = ownPlayerOf(view);
  const running = view.phase === "round" || view.phase === "between";
  return running && own !== null && own.joinsFromRound <= view.round;
}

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

/** The access chosen on the settings screen, null while it follows the room, beside the access the view showed. */
export interface AccessChoiceState {
  readonly room: RoomAccess;
  readonly chosen: RoomAccess | null;
}

/** A newer access choice survives the answer to an older one: it is forgotten only once the room shows it. */
export function settleAccessChoice(state: AccessChoiceState, room: RoomAccess): AccessChoiceState {
  if (state.room === room) return state;
  return { room, chosen: state.chosen === room ? null : state.chosen };
}
