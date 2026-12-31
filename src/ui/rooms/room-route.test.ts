import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createRoomLink } from "../../multiplayer/room-link";
import { RoomRoute } from "./room-route";

const KEY = "A".repeat(43);
/** Text as the reader sees it, without the soft hyphens that only mark where a word may break. */
const plain = (text: string): string => text.replaceAll("\u00ad", "");

const nothing = () => undefined;

function unreachableLink() {
  let clock = 0;
  const runs: (() => void)[] = [];
  const link = createRoomLink({
    openSocket: () => {
      throw new Error("no connection");
    },
    setTimer: (_afterMs, run) => {
      runs.push(run);
      return () => undefined;
    },
    nowMs: () => clock,
    random: () => 0,
    target: "ACDEFG",
    key: KEY,
    name: "Ala",
    revision: 1,
  });
  clock = 500;
  runs.at(-1)?.();
  return link;
}

describe("a room that cannot be reached", () => {
  it("says the code or the connection may be wrong, with another try and back", () => {
    const link = unreachableLink();
    expect(link.getState().unreachable).toBe(true);
    const html = renderToStaticMarkup(
      createElement(RoomRoute, {
        link,
        state: link.getState(),
        halfMetres: false,
        join: null,
        drawJump: () => createElement("div"),
        onLeaveRoom: nothing,
        onEndBack: nothing,
        updateNotice: null,
        setBackHandler: nothing,
      }),
    );
    expect(plain(html)).toContain("Brak połączenia z pokojem");
    expect(plain(html)).toContain("Kod pokoju może być błędny albo może nie być połączenia");
    expect(html).toContain("Spróbuj ponownie");
    expect(html).toContain("Wstecz");
    const trying = renderToStaticMarkup(
      createElement(RoomRoute, {
        link,
        state: { ...link.getState(), socket: "opening" },
        halfMetres: false,
        join: null,
        drawJump: () => createElement("div"),
        onLeaveRoom: nothing,
        onEndBack: nothing,
        updateNotice: null,
        setBackHandler: nothing,
      }),
    );
    expect(trying).toContain("Łączę z pokojem");
    expect(trying).not.toContain("Kod pokoju może być błędny");
    link.close();
  });
});
