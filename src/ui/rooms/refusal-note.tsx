import { useState } from "react";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import { roomRefusalText } from "./failures";
import { refusalOnScreen } from "./room-model";

/** A refusal that came while this screen is open, said on that screen only. */
export function ScreenRefusal({
  refusal,
  quiet = false,
}: {
  refusal: RoomConnectionState["refusal"];
  /** Keeps the refusal silent here while another screen says it. */
  quiet?: boolean;
}) {
  const [earlier] = useState(refusal);
  const shown = refusalOnScreen(refusal, earlier, quiet);
  return (
    <div role="status" aria-live="polite">
      {shown !== null && <p className="note error">{roomRefusalText(shown.reason)}</p>}
    </div>
  );
}
