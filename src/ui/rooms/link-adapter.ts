import type { RoomLinkOptions, RoomSocket, SocketHandlers } from "../../multiplayer/room-link";
import type { ConnectionStart } from "../../multiplayer/room-connection";

/**
 * The WebSocket address of a path under the game's own address: secure on an https page.
 * @internal Exported for tests; openBrowserSocket uses it in this module.
 */
export function webSocketUrl(path: string, location: Pick<Location, "protocol" | "host">): string {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Opens a browser WebSocket at a path of the game's address, as the room link's socket port asks. */
function openBrowserSocket(path: string, handlers: SocketHandlers): RoomSocket {
  const socket = new WebSocket(webSocketUrl(path, globalThis.location));
  socket.addEventListener("open", () => handlers.onOpen());
  socket.addEventListener("message", (event) => handlers.onMessage(event.data));
  socket.addEventListener("close", (event) => handlers.onClose(event.code));
  socket.addEventListener("error", () => handlers.onError());
  return {
    send: (text) => {
      socket.send(text);
    },
    close: () => {
      try {
        socket.close();
      } catch {}
    },
  };
}

/** The browser's small runtime the room link is built from. */
export function browserLinkOptions(start: ConnectionStart): RoomLinkOptions {
  return {
    openSocket: openBrowserSocket,
    setTimer: (afterMs, run) => {
      const id = globalThis.setTimeout(run, afterMs);
      return () => globalThis.clearTimeout(id);
    },
    nowMs: () => Date.now(),
    random: () => Math.random(),
    ...start,
  };
}
