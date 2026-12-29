import type { RoomNotice } from "./room-protocol";
import type { RoomEvent, RoomPlayer, RoomState } from "./room";

function removedKind(event: RoomEvent, player: RoomPlayer): RoomNotice["kind"] {
  if (event.type === "ban" && event.id === player.shortId) return "banned";
  if (event.type === "remove" && event.id === player.shortId) return "removed";
  return "left";
}

/** The system events an accepted change of the room gives: who came, left, was removed or banned, and who leads. */
export function noticesBetween(before: RoomState, after: RoomState, event: RoomEvent): RoomNotice[] {
  const notices: RoomNotice[] = [];
  const beforeIds = new Set(before.players.map((player) => player.id));
  const afterById = new Map(after.players.map((player) => [player.id, player]));
  for (const player of before.players) {
    if (afterById.has(player.id)) continue;
    notices.push({ kind: removedKind(event, player), id: player.shortId, name: player.name });
  }
  for (const player of after.players) {
    // A lost connection that comes back is no event: a phone put aside would fill the chat with them.
    if (!beforeIds.has(player.id)) notices.push({ kind: "joined", id: player.shortId, name: player.name });
  }
  if (before.hostId !== null && after.hostId !== null && before.hostId !== after.hostId) {
    const host = afterById.get(after.hostId);
    if (host !== undefined) notices.push({ kind: "host", id: host.shortId, name: host.name });
  }
  return notices;
}
