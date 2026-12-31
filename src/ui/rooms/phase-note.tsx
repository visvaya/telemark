import { useState } from "react";
import { ROOMS_TEXT } from "../../text/ui-text";

/**
 * The line that says the connection to the room is lost and is being restored, on every screen inside the room. It
 * stays on the page, so that its words are read when they come; that the connection is back is only said.
 */
export function ReconnectingNote({ reconnecting }: { reconnecting: boolean }) {
  const [lost, setLost] = useState(reconnecting);
  if (reconnecting && !lost) setLost(true);
  const words = reconnecting ? ROOMS_TEXT.room.reconnecting : lost ? ROOMS_TEXT.room.reconnected : "";
  return (
    <p className={reconnecting ? "note error" : "sr-only"} role="status">
      {words}
    </p>
  );
}
