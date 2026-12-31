import { useEffect, useState } from "react";
import type { RoomLink } from "../../multiplayer/room-link";

/** The server's time, kept moving on a screen that counts down; read through the link so an off clock does not matter. */
export function useServerNow(link: Pick<RoomLink, "serverNowMs">, active: boolean): number {
  const [now, setNow] = useState(() => link.serverNowMs(Date.now()));
  useEffect(() => {
    if (!active) return undefined;
    const tick = () => setNow(link.serverNowMs(Date.now()));
    tick();
    const id = globalThis.setInterval(tick, 250);
    return () => globalThis.clearInterval(id);
  }, [link, active]);
  return now;
}
