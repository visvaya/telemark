import type { ConnectionPhase } from "../../multiplayer/room-connection";
import type { RoomView } from "../../multiplayer/room-protocol";
import { isLeader } from "./room-model";

/** The screens that stand over the room itself. */
export type RoomSubview =
  | { readonly kind: "room" }
  | { readonly kind: "settings" }
  | { readonly kind: "hills" }
  | { readonly kind: "player"; readonly id: string }
  | { readonly kind: "report"; readonly id: string }
  | { readonly kind: "question"; readonly tool: "handOver" | "remove" | "ban"; readonly id: string }
  | { readonly kind: "leave-question" }
  | { readonly kind: "rules" };

const playerIn = (view: RoomView, id: string): boolean => view.players.some((player) => player.id === id);

/**
 * The screen to stay on after a new view arrives: a leader's screen closes when the lead passes, the choice of
 * hills also when a round starts, and a screen about a player closes when that player leaves.
 */
export function settleSubview(previous: RoomView | null, view: RoomView, subview: RoomSubview): RoomSubview {
  const room: RoomSubview = { kind: "room" };
  if (subview.kind === "settings") return isLeader(view) ? subview : room;
  if (subview.kind === "hills") return isLeader(view) && view.phase === "lobby" ? subview : room;
  if (subview.kind === "room") return room;
  if (subview.kind === "leave-question" || subview.kind === "rules") return subview;
  if (!playerIn(view, subview.id)) return room;
  if (subview.kind === "question") return isLeader(view) ? subview : room;
  if (subview.kind === "report") return subview;
  if (previous !== null && isLeader(previous) && !isLeader(view)) return room;
  return subview;
}

/** What a link to a room does while the screens already hold a connection. */
export type RoomLinkAction = "stay" | "ask" | "leave";

/**
 * A link followed while a room connection is open: a link that names the room itself changes nothing, unless the
 * connection has ended; an ended room always leaves for the join screen with the link's code, without a question.
 * Otherwise the link leaves at once or asks first, as leaving the room would.
 */
export function roomLinkAction(
  phase: ConnectionPhase,
  target: string,
  code: string,
  leaveQuestion: boolean,
): RoomLinkAction {
  if (phase === "ended") return "leave";
  if (code === target) return "stay";
  return leaveQuestion ? "ask" : "leave";
}
